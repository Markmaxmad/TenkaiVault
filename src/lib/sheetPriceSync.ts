import { MANGA_CATALOG } from '../data/mangaCatalog';
import { findStoreDefinition, STORES_REGISTRY } from '../data/stores';
import { SeriesGroup } from './mangaSearch';
import {
  AdminPriceUpsertInput,
  ALLOWED_PRICE_CURRENCIES,
  ALLOWED_PRICE_MEDIA,
  ALLOWED_PRICE_REGIONS,
  getSeriesTitleSlug,
  PriceCurrency,
  PriceMedium,
  PriceRegion,
  sanitizeHttpUrl,
} from '../services/priceService';

export const CSV_HEADERS = [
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
] as const;

const REGION_DEFAULT_CURRENCY: Record<PriceRegion, PriceCurrency> = {
  ES: 'EUR',
  MX: 'MXN',
  LATAM: 'USD',
};

export function parseCsvText(rawText: string): string[][] {
  const cleanText = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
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

export function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Convierte cualquier URL válida de Google Sheets (enlace normal /edit, enlace
 * publicado en la web /pub o CSV directo) en una lista ordenada de URLs CSV
 * seguras (solo HTTPS/HTTP, sin redirecciones peligrosas).
 */
export function normalizeGoogleSheetCsvUrls(rawUrl: string): string[] {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Pega primero el enlace de tu hoja de Google Sheets.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('El enlace no es una URL válida. Debe empezar por https://');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Solo se permiten enlaces https:// o http://');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (hostname === 'docs.google.com' && parsed.pathname.includes('/spreadsheets/')) {
    // 1. Enlace "Publicar en la web" (/spreadsheets/d/e/<PUB_ID>/pub...)
    const pubMatch = parsed.pathname.match(/\/spreadsheets\/d\/e\/([a-zA-Z0-9_-]+)/);
    if (pubMatch) {
      const pubBase = `https://docs.google.com/spreadsheets/d/e/${pubMatch[1]}/pub`;
      const out = new URL(pubBase);
      const gid = parsed.searchParams.get('gid');
      if (gid) out.searchParams.set('gid', gid);
      if (gid || parsed.searchParams.get('single') === 'true') {
        out.searchParams.set('single', 'true');
      }
      out.searchParams.set('output', 'csv');
      return [out.toString()];
    }

    // 2. Enlace estándar (/spreadsheets/d/<SHEET_ID>/edit#gid=0)
    const sheetMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (sheetMatch) {
      const sheetId = sheetMatch[1];
      const hashGidMatch = parsed.hash.match(/gid=(\d+)/);
      const gid = parsed.searchParams.get('gid') || hashGidMatch?.[1] || '';

      const gvizUrl = new URL(`https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq`);
      gvizUrl.searchParams.set('tqx', 'out:csv');
      if (gid) gvizUrl.searchParams.set('gid', gid);

      const exportUrl = new URL(`https://docs.google.com/spreadsheets/d/${sheetId}/export`);
      exportUrl.searchParams.set('format', 'csv');
      if (gid) exportUrl.searchParams.set('gid', gid);

      return [gvizUrl.toString(), exportUrl.toString()];
    }
  }

  return [parsed.toString()];
}

export async function fetchGoogleSheetCsvText(
  rawUrl: string
): Promise<{ csvText: string; resolvedUrl: string }> {
  const candidates = normalizeGoogleSheetCsvUrls(rawUrl);
  let lastErrorMessage = 'No se pudo descargar el CSV desde Google Sheets.';

  for (const candidateUrl of candidates) {
    try {
      const response = await fetch(candidateUrl, {
        method: 'GET',
        headers: { Accept: 'text/csv,text/plain;q=0.9,*/*;q=0.8' },
      });

      if (!response.ok) {
        lastErrorMessage =
          response.status === 401 || response.status === 403 || response.status === 404
            ? 'La hoja no es pública o el enlace es incorrecto. En Google Sheets usa "Archivo → Compartir → Publicar en la web (CSV)" o "Compartir → Cualquier persona con el enlace (Lector)".'
            : `Google Sheets devolvió HTTP ${response.status}.`;
        continue;
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const text = await response.text();
      const trimmedHead = text.trimStart().slice(0, 120).toLowerCase();

      if (
        contentType.includes('text/html') ||
        trimmedHead.startsWith('<!doctype') ||
        trimmedHead.startsWith('<html')
      ) {
        lastErrorMessage =
          'Google devolvió una página de inicio de sesión en lugar del CSV. Publica la hoja en la web como CSV o habilita "Cualquier persona con el enlace (Lector)".';
        continue;
      }

      return { csvText: text, resolvedUrl: candidateUrl };
    } catch {
      lastErrorMessage =
        'El navegador bloqueó la descarga directa. En Google Sheets usa "Archivo → Compartir → Publicar en la web → Valores separados por comas (.csv)" y pega ese enlace /pub?output=csv.';
    }
  }

  throw new Error(lastErrorMessage);
}

function buildSeriesLookup(allSeries: SeriesGroup[]): (rawValue: string) => SeriesGroup | null {
  const byExactId = new Map<string, SeriesGroup>();
  const bySlugOrTitle = new Map<string, SeriesGroup>();
  const byCatalogId = new Map<string, SeriesGroup>();

  for (const s of allSeries) {
    byExactId.set(s.seriesId.toLowerCase(), s);
    const titleSlug = getSeriesTitleSlug(s.seriesTitle);
    if (titleSlug) bySlugOrTitle.set(titleSlug, s);
    bySlugOrTitle.set(s.seriesTitle.trim().toLowerCase(), s);
    for (const alias of s.aliases || []) {
      const aliasSlug = getSeriesTitleSlug(alias);
      if (aliasSlug && !bySlugOrTitle.has(aliasSlug)) {
        bySlugOrTitle.set(aliasSlug, s);
      }
    }
  }

  for (const cat of MANGA_CATALOG) {
    const catKey = `catalog-${cat.id}`;
    const direct = byExactId.get(catKey);
    if (direct) {
      byCatalogId.set(catKey, direct);
      continue;
    }
    const slugMatch = bySlugOrTitle.get(getSeriesTitleSlug(cat.title));
    if (slugMatch) {
      byCatalogId.set(catKey, slugMatch);
    }
  }

  return (rawValue: string): SeriesGroup | null => {
    const trimmed = rawValue.trim();
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();
    return (
      byExactId.get(lower) ||
      byCatalogId.get(lower) ||
      bySlugOrTitle.get(lower) ||
      bySlugOrTitle.get(getSeriesTitleSlug(trimmed)) ||
      null
    );
  };
}

export function validateAndBuildPricePayloads(
  parsedRows: string[][],
  allSeries: SeriesGroup[]
): { payloads: AdminPriceUpsertInput[]; errors: string[] } {
  if (parsedRows.length < 2) {
    return {
      payloads: [],
      errors: ['La hoja está vacía o solo contiene la fila de cabecera.'],
    };
  }

  const headerRow = parsedRows[0].map((h) => h.trim().toLowerCase());
  const expectedHeader = [...CSV_HEADERS];
  const headerValid =
    headerRow.length === expectedHeader.length &&
    expectedHeader.every((col, idx) => headerRow[idx] === col);

  if (!headerValid) {
    return {
      payloads: [],
      errors: [`Cabecera CSV inválida. Debe ser exactamente: ${CSV_HEADERS.join(',')}`],
    };
  }

  const resolveSeries = buildSeriesLookup(allSeries);
  const knownStoreIds = new Set(STORES_REGISTRY.map((s) => s.id));
  const errors: string[] = [];
  const validatedPayloads: AdminPriceUpsertInput[] = [];
  const seenComposite = new Map<string, number>();

  for (let i = 1; i < parsedRows.length; i += 1) {
    const lineNum = i + 1;
    const rawCells = parsedRows[i];
    if (rawCells.length > CSV_HEADERS.length) {
      errors.push(
        `Fila ${lineNum}: se esperaban ${CSV_HEADERS.length} columnas y se encontraron ${rawCells.length}.`
      );
      continue;
    }

    // Google Sheets gviz/tq puede omitir celdas vacías al final de la fila; completamos hasta 10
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

    const rowErrors: string[] = [];

    const matchedSeries = resolveSeries(rawSeriesId);
    if (!rawSeriesId || !matchedSeries) {
      rowErrors.push(
        `Fila ${lineNum}: series_id "${rawSeriesId}" no coincide con ninguna serie del catálogo.`
      );
    }

    let volumeVal: number | null = null;
    if (rawVolume !== '' && rawVolume.toLowerCase() !== 'null') {
      const volNum = Number(rawVolume);
      if (!Number.isInteger(volNum) || volNum < 0 || volNum > 500) {
        rowErrors.push(
          `Fila ${lineNum}: volume "${rawVolume}" debe ser un entero >= 0 o estar vacío.`
        );
      } else {
        volumeVal = volNum;
      }
    }

    const normRegion = rawRegion.toUpperCase() as PriceRegion;
    if (!ALLOWED_PRICE_REGIONS.includes(normRegion)) {
      rowErrors.push(`Fila ${lineNum}: region "${rawRegion}" debe ser ES, MX o LATAM.`);
    }

    const storeMatch =
      (knownStoreIds.has(rawStoreId) ? STORES_REGISTRY.find((s) => s.id === rawStoreId) : null) ||
      findStoreDefinition(rawStoreId, ALLOWED_PRICE_REGIONS.includes(normRegion) ? normRegion : undefined);
    const resolvedStoreId = storeMatch?.id || rawStoreId;

    if (!resolvedStoreId || !knownStoreIds.has(resolvedStoreId)) {
      rowErrors.push(
        `Fila ${lineNum}: store_id "${rawStoreId}" no es una tienda válida (ej. amazon-es, casa-del-libro, norma-comics, mercado-libre, amazon-mx, kindle).`
      );
    }

    let resolvedMedium = rawMedium.toLowerCase() as PriceMedium;
    if (rawMedium === '') {
      resolvedMedium = storeMatch?.medium === 'digital' ? 'digital' : 'physical';
    } else if (!ALLOWED_PRICE_MEDIA.includes(resolvedMedium)) {
      rowErrors.push(
        `Fila ${lineNum}: medium "${rawMedium}" debe ser "physical", "digital" o quedar vacío.`
      );
    }

    const normalizedPriceText = rawPrice.replace(/[€$\s]/g, '').replace(',', '.');
    const priceNum = Number(normalizedPriceText);
    if (rawPrice === '' || !Number.isFinite(priceNum) || priceNum <= 0) {
      rowErrors.push(`Fila ${lineNum}: price "${rawPrice}" debe ser un número mayor que 0.`);
    }

    let normCurrency = rawCurrency.toUpperCase() as PriceCurrency;
    if (rawCurrency === '' && ALLOWED_PRICE_REGIONS.includes(normRegion)) {
      normCurrency = REGION_DEFAULT_CURRENCY[normRegion];
    } else if (!ALLOWED_PRICE_CURRENCIES.includes(normCurrency)) {
      rowErrors.push(
        `Fila ${lineNum}: currency "${rawCurrency}" debe ser EUR, MXN, USD, ARS, COP, CLP o PEN.`
      );
    }

    let shippingVal: number | null = null;
    if (rawShipping !== '' && rawShipping.toLowerCase() !== 'null') {
      const shipNum = Number(rawShipping.replace(/[€$\s]/g, '').replace(',', '.'));
      if (!Number.isFinite(shipNum) || shipNum < 0) {
        rowErrors.push(
          `Fila ${lineNum}: shipping_cost "${rawShipping}" debe ser >= 0 o estar vacío.`
        );
      } else {
        shippingVal = shipNum;
      }
    }

    let inStockVal: boolean | null = null;
    if (rawInStock !== '' && rawInStock.toLowerCase() !== 'null') {
      const lowerStock = rawInStock.toLowerCase();
      if (lowerStock === 'true' || lowerStock === 'si' || lowerStock === 'sí' || lowerStock === '1') {
        inStockVal = true;
      } else if (lowerStock === 'false' || lowerStock === 'no' || lowerStock === '0') {
        inStockVal = false;
      } else {
        rowErrors.push(
          `Fila ${lineNum}: in_stock "${rawInStock}" debe ser true, false o estar vacío.`
        );
      }
    }

    let urlVal: string | null = null;
    if (rawProductUrl !== '') {
      urlVal = sanitizeHttpUrl(rawProductUrl);
      if (!urlVal) {
        rowErrors.push(
          `Fila ${lineNum}: product_url "${rawProductUrl}" no es una URL http/https válida.`
        );
      }
    }

    const resolvedSeriesKey = matchedSeries?.seriesId || rawSeriesId;
    const compositeKey = `${resolvedSeriesKey}::${volumeVal ?? 'null'}::${resolvedStoreId}::${resolvedMedium}::${normRegion}`;
    const prevLine = seenComposite.get(compositeKey);
    if (prevLine) {
      rowErrors.push(
        `Fila ${lineNum}: oferta duplicada en la hoja (misma combinación que fila ${prevLine}).`
      );
    } else {
      seenComposite.set(compositeKey, lineNum);
    }

    if (rowErrors.length > 0) {
      errors.push(...rowErrors);
      continue;
    }

    if (matchedSeries && errors.length === 0) {
      validatedPayloads.push({
        series_id: matchedSeries.seriesId,
        series_title: matchedSeries.seriesTitle,
        volume: volumeVal,
        store_id: resolvedStoreId,
        medium: resolvedMedium,
        region: normRegion,
        price: priceNum,
        currency: normCurrency,
        shipping_cost: shippingVal,
        in_stock: inStockVal,
        product_url: urlVal,
      });
    }
  }

  return {
    payloads: errors.length === 0 ? validatedPayloads : [],
    errors,
  };
}

export function buildGoogleSheetsTemplateCsv(): string {
  return `${CSV_HEADERS.join(',')}\n`;
}
