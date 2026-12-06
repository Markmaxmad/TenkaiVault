#!/usr/bin/env node
/**
 * Tenkai Vault — Sincronización automática de Google Sheets -> Supabase (`manga_prices`).
 *
 * Variables de entorno requeridas (solo servidor / GitHub Actions):
 *   - GOOGLE_SHEET_CSV_URL : Enlace de Google Sheets (/pub?output=csv, /export?format=csv o /edit)
 *   - SUPABASE_URL         : URL del proyecto Supabase (o VITE_SUPABASE_URL)
 *   - SUPABASE_SERVICE_ROLE_KEY : Clave service_role de Supabase (NUNCA exponer en frontend)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const CSV_HEADERS = [
  'series_id',
  'volume',
  'store_id',
  'medium',
  'region',
  'price',
  'currency',
  'shipping_cost',
  'in_stock',
  'product_url',
];

const ALLOWED_MEDIA = new Set(['physical', 'digital']);
const ALLOWED_REGIONS = new Set(['ES', 'MX', 'LATAM']);
const ALLOWED_CURRENCIES = new Set(['EUR', 'MXN', 'USD', 'ARS', 'COP', 'CLP', 'PEN']);
const REGION_DEFAULT_CURRENCY = {
  ES: 'EUR',
  MX: 'MXN',
  LATAM: 'USD',
};

function slugifyTitle(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/×/g, 'x')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function sanitizeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function parseCsvText(rawText) {
  const cleanText = rawText.replace(/^\uFEFF/, '');
  const rows = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.trim() !== ''));
}

function normalizeGoogleSheetCsvUrls(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('GOOGLE_SHEET_CSV_URL está vacía.');
  }

  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('GOOGLE_SHEET_CSV_URL debe usar https:// o http://');
  }

  if (parsed.hostname.toLowerCase() === 'docs.google.com' && parsed.pathname.includes('/spreadsheets/')) {
    const pubMatch = parsed.pathname.match(/\/spreadsheets\/d\/e\/([a-zA-Z0-9_-]+)/);
    if (pubMatch) {
      const out = new URL(`https://docs.google.com/spreadsheets/d/e/${pubMatch[1]}/pub`);
      const gid = parsed.searchParams.get('gid');
      if (gid) out.searchParams.set('gid', gid);
      if (gid || parsed.searchParams.get('single') === 'true') {
        out.searchParams.set('single', 'true');
      }
      out.searchParams.set('output', 'csv');
      return [out.toString()];
    }

    const sheetMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (sheetMatch) {
      const sheetId = sheetMatch[1];
      const hashGidMatch = parsed.hash.match(/gid=(\d+)/);
      const gid = parsed.searchParams.get('gid') || hashGidMatch?.[1] || '';

      const exportUrl = new URL(`https://docs.google.com/spreadsheets/d/${sheetId}/export`);
      exportUrl.searchParams.set('format', 'csv');
      if (gid) exportUrl.searchParams.set('gid', gid);

      const gvizUrl = new URL(`https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq`);
      gvizUrl.searchParams.set('tqx', 'out:csv');
      if (gid) gvizUrl.searchParams.set('gid', gid);

      return [exportUrl.toString(), gvizUrl.toString()];
    }
  }

  return [parsed.toString()];
}

async function fetchCsvFromSheet(rawUrl) {
  const candidates = normalizeGoogleSheetCsvUrls(rawUrl);
  let lastError = 'No se pudo descargar el CSV.';

  for (const url of candidates) {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'text/csv,text/plain;q=0.9,*/*;q=0.8' },
      redirect: 'follow',
    });

    if (!res.ok) {
      lastError = `HTTP ${res.status} al descargar Google Sheet.`;
      continue;
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const text = await res.text();
    const head = text.trimStart().slice(0, 120).toLowerCase();

    if (contentType.includes('text/html') || head.startsWith('<!doctype') || head.startsWith('<html')) {
      lastError =
        'Google devolvió HTML en vez de CSV. Verifica que la hoja esté publicada en la web (CSV) o compartida como "Cualquier persona con el enlace".';
      continue;
    }

    return text;
  }

  throw new Error(lastError);
}

async function loadCatalogSeriesLookup() {
  const mangasModuleUrl = pathToFileURL(path.join(ROOT_DIR, 'src/data/mangas.js')).href;
  const { MANGAS, SERIES_ALIASES } = await import(mangasModuleUrl);

  const byExactId = new Map();
  const bySlugOrTitle = new Map();

  for (const item of MANGAS || []) {
    if (!item?.seriesId || !item?.seriesTitle) continue;
    const entry = { seriesId: item.seriesId, seriesTitle: item.seriesTitle };
    byExactId.set(entry.seriesId.toLowerCase(), entry);

    const slug = slugifyTitle(entry.seriesTitle);
    if (slug && !bySlugOrTitle.has(slug)) bySlugOrTitle.set(slug, entry);
    bySlugOrTitle.set(entry.seriesTitle.trim().toLowerCase(), entry);
  }

  for (const [seriesId, aliases] of Object.entries(SERIES_ALIASES || {})) {
    const entry = byExactId.get(seriesId.toLowerCase());
    if (!entry || !Array.isArray(aliases)) continue;
    for (const alias of aliases) {
      const slug = slugifyTitle(alias);
      if (slug && !bySlugOrTitle.has(slug)) bySlugOrTitle.set(slug, entry);
      const lowerAlias = String(alias || '').trim().toLowerCase();
      if (lowerAlias && !bySlugOrTitle.has(lowerAlias)) bySlugOrTitle.set(lowerAlias, entry);
    }
  }

  const catalogTs = fs.readFileSync(path.join(ROOT_DIR, 'src/data/mangaCatalog.ts'), 'utf8');
  const catalogSection = catalogTs.split('CATALOG_SERIES_PACKS')[0] || catalogTs;
  const entryRegex = /id:\s*(\d+),\s*\n\s*title:\s*(['"])((?:\\.|(?!\2).)+)\2/g;
  let match;
  while ((match = entryRegex.exec(catalogSection)) !== null) {
    const numId = match[1];
    const title = match[3].replace(/\\'/g, "'").replace(/\\"/g, '"');
    const slug = slugifyTitle(title);
    const catalogKey = `catalog-${numId}`;

    const existing = bySlugOrTitle.get(slug) || bySlugOrTitle.get(title.trim().toLowerCase());
    if (existing) {
      byExactId.set(catalogKey, existing);
    } else {
      const entry = { seriesId: catalogKey, seriesTitle: title };
      byExactId.set(catalogKey, entry);
      if (slug && !bySlugOrTitle.has(slug)) bySlugOrTitle.set(slug, entry);
      bySlugOrTitle.set(title.trim().toLowerCase(), entry);
    }
  }

  return (rawValue) => {
    const trimmed = String(rawValue || '').trim();
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();
    return (
      byExactId.get(lower) ||
      bySlugOrTitle.get(lower) ||
      bySlugOrTitle.get(slugifyTitle(trimmed)) ||
      null
    );
  };
}

function loadStoreResolver() {
  const storesTs = fs.readFileSync(path.join(ROOT_DIR, 'src/data/stores.ts'), 'utf8');
  const startIdx = storesTs.indexOf('export const STORES_REGISTRY');
  const endIdx = storesTs.indexOf('\n];', startIdx);
  const registrySection =
    startIdx !== -1 && endIdx !== -1 ? storesTs.slice(startIdx, endIdx) : storesTs;

  const blocks = registrySection.split(/\n\s*\{\s*\n/).slice(1);
  const stores = [];
  const byId = new Map();
  const byName = new Map();

  for (const block of blocks) {
    const idMatch = block.match(/id:\s*'([^']+)'/);
    const nameMatch = block.match(/name:\s*'([^']+)'/);
    const mediumMatch = block.match(/medium:\s*'(physical|digital)'/);
    if (!idMatch || !nameMatch || !mediumMatch) continue;

    const store = {
      id: idMatch[1],
      name: nameMatch[1],
      medium: mediumMatch[1],
    };
    stores.push(store);
    byId.set(store.id.toLowerCase(), store);
    byName.set(store.name.trim().toLowerCase(), store);

    const aliasesMatch = block.match(/aliases:\s*\[([^\]]+)\]/);
    if (aliasesMatch) {
      const aliasRe = /'([^']+)'|"([^"]+)"/g;
      let am;
      while ((am = aliasRe.exec(aliasesMatch[1])) !== null) {
        const alias = (am[1] || am[2] || '').trim().toLowerCase();
        if (alias && !byName.has(alias)) {
          byName.set(alias, store);
        }
      }
    }
  }

  return (rawStore) => {
    const clean = String(rawStore || '').trim().toLowerCase();
    return byId.get(clean) || byName.get(clean) || null;
  };
}

async function main() {
  const sheetUrl = process.env.GOOGLE_SHEET_CSV_URL || '';
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (!sheetUrl || !supabaseUrl || !serviceRoleKey) {
    console.error(
      'Faltan variables requeridas: GOOGLE_SHEET_CSV_URL, SUPABASE_URL (o VITE_SUPABASE_URL) y SUPABASE_SERVICE_ROLE_KEY.'
    );
    process.exit(1);
  }

  const [resolveSeries, resolveStore, csvText] = await Promise.all([
    loadCatalogSeriesLookup(),
    Promise.resolve(loadStoreResolver()),
    fetchCsvFromSheet(sheetUrl),
  ]);

  const parsedRows = parseCsvText(csvText);
  if (parsedRows.length < 2) {
    console.log('La hoja de Google Sheets solo contiene cabecera (0 filas para sincronizar).');
    return;
  }

  const header = parsedRows[0].map((c) => c.trim().toLowerCase());
  const headerValid =
    header.length === CSV_HEADERS.length && CSV_HEADERS.every((col, idx) => header[idx] === col);

  if (!headerValid) {
    console.error(`Cabecera CSV inválida. Debe ser exactamente: ${CSV_HEADERS.join(',')}`);
    process.exit(1);
  }

  const errors = [];
  const payloads = [];
  const seenComposite = new Map();
  const nowIso = new Date().toISOString();

  for (let i = 1; i < parsedRows.length; i += 1) {
    const lineNum = i + 1;
    const rawCells = parsedRows[i];
    if (rawCells.length > CSV_HEADERS.length) {
      errors.push(`Fila ${lineNum}: demasiadas columnas (${rawCells.length}).`);
      continue;
    }

    const padded = [...rawCells];
    while (padded.length < CSV_HEADERS.length) padded.push('');

    const [
      rawSeriesId,
      rawVolume,
      rawStoreId,
      rawMedium,
      rawRegion,
      rawPrice,
      rawCurrency,
      rawShipping,
      rawInStock,
      rawProductUrl,
    ] = padded.map((c) => c.trim());

    const seriesMatch = resolveSeries(rawSeriesId);
    if (!rawSeriesId || !seriesMatch) {
      errors.push(`Fila ${lineNum}: series_id "${rawSeriesId}" no existe en el catálogo.`);
    }

    let volumeVal = null;
    if (rawVolume !== '' && rawVolume.toLowerCase() !== 'null') {
      const volNum = Number(rawVolume);
      if (!Number.isInteger(volNum) || volNum < 0 || volNum > 500) {
        errors.push(`Fila ${lineNum}: volume "${rawVolume}" inválido.`);
      } else {
        volumeVal = volNum;
      }
    }

    const region = rawRegion.toUpperCase();
    if (!ALLOWED_REGIONS.has(region)) {
      errors.push(`Fila ${lineNum}: region "${rawRegion}" inválida.`);
    }

    const storeMatch = resolveStore(rawStoreId);
    if (!storeMatch) {
      errors.push(`Fila ${lineNum}: store_id "${rawStoreId}" no registrado.`);
    }

    let medium = rawMedium.toLowerCase();
    if (medium === '' && storeMatch) {
      medium = storeMatch.medium;
    } else if (!ALLOWED_MEDIA.has(medium)) {
      errors.push(`Fila ${lineNum}: medium "${rawMedium}" inválido.`);
    }

    const priceNum = Number(rawPrice.replace(/[€$\s]/g, '').replace(',', '.'));
    if (rawPrice === '' || !Number.isFinite(priceNum) || priceNum <= 0) {
      errors.push(`Fila ${lineNum}: price "${rawPrice}" inválido.`);
    }

    let currency = rawCurrency.toUpperCase();
    if (currency === '' && ALLOWED_REGIONS.has(region)) {
      currency = REGION_DEFAULT_CURRENCY[region];
    } else if (!ALLOWED_CURRENCIES.has(currency)) {
      errors.push(`Fila ${lineNum}: currency "${rawCurrency}" inválida.`);
    }

    let shippingCost = null;
    if (rawShipping !== '' && rawShipping.toLowerCase() !== 'null') {
      const shipNum = Number(rawShipping.replace(/[€$\s]/g, '').replace(',', '.'));
      if (!Number.isFinite(shipNum) || shipNum < 0) {
        errors.push(`Fila ${lineNum}: shipping_cost "${rawShipping}" inválido.`);
      } else {
        shippingCost = Number(shipNum.toFixed(2));
      }
    }

    let inStock = null;
    if (rawInStock !== '' && rawInStock.toLowerCase() !== 'null') {
      const lower = rawInStock.toLowerCase();
      if (lower === 'true' || lower === 'si' || lower === 'sí' || lower === '1') inStock = true;
      else if (lower === 'false' || lower === 'no' || lower === '0') inStock = false;
      else errors.push(`Fila ${lineNum}: in_stock "${rawInStock}" inválido.`);
    }

    let productUrl = null;
    if (rawProductUrl !== '') {
      productUrl = sanitizeHttpUrl(rawProductUrl);
      if (!productUrl) {
        errors.push(`Fila ${lineNum}: product_url "${rawProductUrl}" no es http/https válida.`);
      }
    }

    if (seriesMatch && storeMatch && ALLOWED_REGIONS.has(region) && ALLOWED_MEDIA.has(medium)) {
      const key = `${seriesMatch.seriesId}::${volumeVal ?? 'null'}::${storeMatch.id}::${medium}::${region}`;
      if (seenComposite.has(key)) {
        errors.push(`Fila ${lineNum}: duplicada con la fila ${seenComposite.get(key)}.`);
      } else {
        seenComposite.set(key, lineNum);
      }
    }

    if (errors.length === 0 && seriesMatch && storeMatch) {
      payloads.push({
        series_id: seriesMatch.seriesId,
        series_title: seriesMatch.seriesTitle,
        volume: volumeVal,
        store_id: storeMatch.id,
        medium,
        region,
        price: Number(priceNum.toFixed(2)),
        currency,
        shipping_cost: shippingCost,
        in_stock: inStock,
        product_url: productUrl,
        verified_at: nowIso,
      });
    }
  }

  if (errors.length > 0) {
    console.error('Sincronización abortada por errores en Google Sheets:');
    for (const err of errors) console.error(` - ${err}`);
    process.exit(1);
  }

  let upserted = 0;
  for (let i = 0; i < payloads.length; i += 100) {
    const chunk = payloads.slice(i, i + 100);
    const endpoint = `${supabaseUrl}/rest/v1/manga_prices?on_conflict=series_id,volume,store_id,medium,region`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(chunk),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error(`Error de Supabase al guardar lote (${res.status}): ${errText}`);
      process.exit(1);
    }
    upserted += chunk.length;
  }

  console.log(`Sincronización completada: ${upserted} ofertas actualizadas en manga_prices.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
