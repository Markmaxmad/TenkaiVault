import { getSupabaseClient, isSupabaseConfigured, supabaseConfig } from '../lib/supabase.js';
import {
  buildStoreSearchUrl,
  findStoreDefinition,
  getStoresForRegion,
  StoreMedium,
} from '../data/stores';
import verifiedLiveDataset from '../data/verifiedLivePrices.json';
import { RegionCode } from '../types/manga';

export type PriceMedium = 'physical' | 'digital';
export type PriceRegion = RegionCode;
export type PriceCurrency = 'EUR' | 'MXN' | 'USD' | 'ARS' | 'COP' | 'CLP' | 'PEN';

export const ALLOWED_PRICE_MEDIA: readonly PriceMedium[] = ['physical', 'digital'];
export const ALLOWED_PRICE_REGIONS: readonly PriceRegion[] = ['ES', 'MX', 'LATAM'];
export const ALLOWED_PRICE_CURRENCIES: readonly PriceCurrency[] = [
  'EUR',
  'MXN',
  'USD',
  'ARS',
  'COP',
  'CLP',
  'PEN',
];

export interface MangaPriceRecord {
  id: string;
  series_id: string;
  series_title: string | null;
  volume: number | null;
  store_id: string;
  medium: PriceMedium;
  region: PriceRegion;
  price: number;
  currency: string;
  shipping_cost: number | null;
  in_stock: boolean | null;
  product_url?: string;
  verified_at: string;
  updated_by: string | null;
  previous_price: number | null;
  // Campos de compatibilidad para vistas existentes
  manga_id: string;
  manga_slug?: string | null;
  volume_number?: number | null;
  store_name: string;
  buy_url?: string | null;
  current_price: number;
  last_updated: string;
  updated_at?: string;
  is_google_fallback?: boolean;
}

export interface AdminPriceUpsertInput {
  series_id: string;
  series_title: string;
  volume: number | null;
  store_id: string;
  medium: PriceMedium;
  region: PriceRegion;
  price: number;
  currency: PriceCurrency;
  shipping_cost: number | null;
  in_stock: boolean | null;
  product_url: string | null;
  verified_at?: string;
}

export interface LivePricesResult {
  prices: MangaPriceRecord[];
  source: 'supabase' | 'ecommerce-isbn' | 'google-search' | 'none';
}

export interface GroundedPriceSource {
  title: string;
  url: string;
}

export interface GroundedPriceLookupResult {
  ok: boolean;
  prices: MangaPriceRecord[];
  sources: GroundedPriceSource[];
  summary: string | null;
  checkedAt: string;
  cached: boolean;
  staleFallback?: boolean;
  warning?: string | null;
  error?: string;
}

const SUPABASE_PRICE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos en memoria por serie
const GROUNDED_PRICE_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas persistentes en navegador
const GROUNDED_STORAGE_PREFIX = 'tenkai_grounded_prices_v1:';
const MAX_LOCAL_GROUNDED_ENTRIES = 60;

interface CachedSupabaseBucket {
  rows: MangaPriceRecord[];
  fetchedAt: number;
}

const supabasePricesBySeriesId = new Map<string, CachedSupabaseBucket>();
const inFlightSeriesBatches = new Map<string, Promise<Record<string, MangaPriceRecord[]>>>();

interface CompactVerifiedDatasetOffer {
  s: string;
  cid: number;
  v: number | null;
  st: string;
  m: 'p' | 'd';
  r: PriceRegion;
  p: number;
  pp: number | null;
  c: string;
  ok: boolean;
  u: string;
  at: string;
}

let cachedVerifiedRecordsByKey: Map<string, MangaPriceRecord[]> | null = null;

function getVerifiedLiveIndex(): Map<string, MangaPriceRecord[]> {
  if (cachedVerifiedRecordsByKey) return cachedVerifiedRecordsByKey;

  const index = new Map<string, MangaPriceRecord[]>();
  const rawOffers = Array.isArray((verifiedLiveDataset as { offers?: unknown[] })?.offers)
    ? ((verifiedLiveDataset as { offers: CompactVerifiedDatasetOffer[] }).offers)
    : [];

  const pushKey = (key: string, record: MangaPriceRecord) => {
    if (!key) return;
    const list = index.get(key);
    if (list) {
      list.push(record);
    } else {
      index.set(key, [record]);
    }
  };

  for (const offer of rawOffers) {
    if (!offer || typeof offer.p !== 'number' || !Number.isFinite(offer.p) || offer.p <= 0) {
      continue;
    }
    const medium: PriceMedium = offer.m === 'd' ? 'digital' : 'physical';
    const region: PriceRegion =
      offer.r === 'ES' || offer.r === 'MX' || offer.r === 'LATAM' ? offer.r : 'LATAM';
    const matchedStore = findStoreDefinition(offer.st, region);
    const storeName = matchedStore?.name || offer.st;
    const safeUrl = sanitizeHttpUrl(offer.u);
    const verifiedAt = offer.at || new Date().toISOString();

    const record: MangaPriceRecord = {
      id: `verified-${offer.s}-${offer.v ?? 'all'}-${offer.st}-${medium}-${region}`,
      series_id: offer.s,
      series_title: null,
      volume: offer.v ?? null,
      store_id: offer.st,
      medium,
      region,
      price: offer.p,
      currency: (offer.c || 'USD').toUpperCase(),
      shipping_cost: null,
      in_stock: typeof offer.ok === 'boolean' ? offer.ok : null,
      product_url: safeUrl || undefined,
      verified_at: verifiedAt,
      updated_by: `live-store-sync:${offer.st}`,
      previous_price: typeof offer.pp === 'number' && offer.pp > offer.p ? offer.pp : null,
      manga_id: offer.v !== null ? `${offer.s}-${offer.v}` : offer.s,
      manga_slug: offer.s,
      volume_number: offer.v ?? null,
      store_name: storeName,
      buy_url: safeUrl,
      current_price: offer.p,
      last_updated: verifiedAt,
      updated_at: verifiedAt,
      is_google_fallback: false,
    };

    pushKey(offer.s, record);
    if (typeof offer.cid === 'number' && offer.cid > 0) {
      pushKey(`catalog-${offer.cid}`, record);
      pushKey(String(offer.cid), record);
    }
  }

  for (const [k, rows] of index.entries()) {
    index.set(k, sortRecordsByTotalAsc(rows));
  }

  cachedVerifiedRecordsByKey = index;
  return index;
}

function mergeWithVerifiedCatalogPrices(
  seriesId: string,
  primaryRows: MangaPriceRecord[]
): MangaPriceRecord[] {
  const verifiedRows = getVerifiedLiveIndex().get(seriesId) || [];
  if (verifiedRows.length === 0) return primaryRows;
  if (primaryRows.length === 0) return verifiedRows;

  const seenKeys = new Set(
    primaryRows.map(
      (r) => `${r.store_id.toLowerCase()}::${r.volume ?? 'null'}::${r.medium}::${r.region}`
    )
  );
  const merged = [...primaryRows];
  for (const vRow of verifiedRows) {
    const sig = `${vRow.store_id.toLowerCase()}::${vRow.volume ?? 'null'}::${vRow.medium}::${vRow.region}`;
    if (!seenKeys.has(sig)) {
      seenKeys.add(sig);
      merged.push(vRow);
    }
  }
  return sortRecordsByTotalAsc(merged);
}

export function getSeriesTitleSlug(seriesTitle: string): string {
  return (seriesTitle || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/×/g, 'x')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function sanitizeHttpUrl(rawUrl: string | null | undefined): string | null {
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

export function calculatePriceDrop(
  currentPrice: number,
  previousPrice: number | null | undefined
): { hasDrop: boolean; discountPct: number } {
  if (
    previousPrice === null ||
    previousPrice === undefined ||
    !Number.isFinite(previousPrice) ||
    !Number.isFinite(currentPrice) ||
    previousPrice <= 0 ||
    currentPrice <= 0 ||
    currentPrice >= previousPrice
  ) {
    return { hasDrop: false, discountPct: 0 };
  }

  const pct = Math.round(((previousPrice - currentPrice) / previousPrice) * 100);
  return {
    hasDrop: pct > 0,
    discountPct: pct,
  };
}

export function formatRelativeHours(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return 'Verificado recientemente';
  const ts = Date.parse(isoTimestamp);
  if (!Number.isFinite(ts)) return 'Verificado recientemente';

  const diffMs = Math.max(0, Date.now() - ts);
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Verificado hace 0 días';
  if (diffDays === 1) return 'Verificado hace 1 día';
  return `Verificado hace ${diffDays} días`;
}

export function formatCurrencyPrice(amount: number, currency = 'EUR'): string {
  const safeCurrency = (currency || 'EUR').toUpperCase();
  try {
    const formatted = new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: safeCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
    return formatted.toUpperCase().includes(safeCurrency)
      ? formatted
      : `${formatted} ${safeCurrency}`;
  } catch {
    return `${amount.toFixed(2)} ${safeCurrency}`;
  }
}

export function invalidateSeriesPricesCache(seriesId?: string): void {
  if (seriesId) {
    supabasePricesBySeriesId.delete(seriesId);
  } else {
    supabasePricesBySeriesId.clear();
  }
}

function getSupabaseRestHeaders(): Record<string, string> {
  return {
    apikey: supabaseConfig.anonKey,
    Authorization: `Bearer ${supabaseConfig.anonKey}`,
    'Content-Type': 'application/json',
  };
}

function encodePostgrestInList(values: string[]): string {
  const escaped = values.map((v) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`);
  return `(${escaped.join(',')})`;
}

function isSeriesBucketFresh(seriesId: string): boolean {
  const bucket = supabasePricesBySeriesId.get(seriesId);
  return Boolean(bucket && Date.now() - bucket.fetchedAt < SUPABASE_PRICE_CACHE_TTL_MS);
}

function deriveSeriesIdFromRow(row: Record<string, unknown>): string {
  if (typeof row.series_id === 'string' && row.series_id.trim()) {
    return row.series_id.trim();
  }
  if (typeof row.manga_slug === 'string' && row.manga_slug.trim()) {
    return row.manga_slug.trim();
  }
  const mid = String(row.manga_id || '').trim();
  if (/^catalog-\d+$/.test(mid)) return mid;
  const stripped = mid.replace(/-\d+$/, '');
  return stripped || mid;
}

function parseRowVolume(row: Record<string, unknown>): number | null {
  if (row.volume === null) return null;
  if (typeof row.volume === 'number' && Number.isFinite(row.volume)) {
    return Math.max(0, Math.floor(row.volume));
  }
  if (typeof row.volume === 'string' && row.volume.trim() !== '') {
    const parsedVol = Number(row.volume);
    if (Number.isFinite(parsedVol)) return Math.max(0, Math.floor(parsedVol));
  }

  // Respaldo solo si no existe la columna nueva `volume`
  if (!('volume' in row)) {
    if (typeof row.volume_number === 'number' && Number.isFinite(row.volume_number)) {
      return Math.max(0, Math.floor(row.volume_number));
    }
    const mid = typeof row.manga_id === 'string' ? row.manga_id.trim() : '';
    const match = mid.match(/-(\d+)$/);
    return match ? Number(match[1]) : null;
  }

  return null;
}

function inferRegionFromCurrencyOrStore(currency: string, storeId: string): PriceRegion {
  if (currency === 'EUR' || storeId.endsWith('-es') || storeId === 'casa-del-libro' || storeId === 'norma-comics') {
    return 'ES';
  }
  if (currency === 'MXN' || storeId.endsWith('-mx') || storeId === 'mercado-libre') {
    return 'MX';
  }
  return 'LATAM';
}

function normalizePriceRow(row: Record<string, unknown>): MangaPriceRecord | null {
  const rawPrice = row.price ?? row.current_price;
  const priceNum = Number(rawPrice);
  if (!Number.isFinite(priceNum) || priceNum < 0) return null;

  const prevRaw =
    row.previous_price !== null && row.previous_price !== undefined && row.previous_price !== ''
      ? Number(row.previous_price)
      : null;

  const shippingRaw =
    row.shipping_cost !== null && row.shipping_cost !== undefined && row.shipping_cost !== ''
      ? Number(row.shipping_cost)
      : null;

  const rawUrl =
    typeof row.product_url === 'string' && row.product_url.trim()
      ? row.product_url
      : typeof row.buy_url === 'string' && row.buy_url.trim()
        ? row.buy_url
        : null;
  const safeUrl = sanitizeHttpUrl(rawUrl);

  const seriesId = deriveSeriesIdFromRow(row);
  if (!seriesId) return null;

  const volNum = parseRowVolume(row);
  const currency = String(row.currency || 'EUR').trim().toUpperCase();

  const rawStoreId = typeof row.store_id === 'string' ? row.store_id.trim() : '';
  const rawStoreName = typeof row.store_name === 'string' ? row.store_name.trim() : '';
  const regionCandidate =
    row.region === 'ES' || row.region === 'MX' || row.region === 'LATAM'
      ? row.region
      : inferRegionFromCurrencyOrStore(currency, rawStoreId);

  const matchedStore = findStoreDefinition(rawStoreId || rawStoreName, regionCandidate);
  const storeId = rawStoreId || matchedStore?.id || 'amazon-es';
  const storeName = matchedStore?.name || rawStoreName || storeId;

  const medium: PriceMedium =
    row.medium === 'digital' || row.medium === 'physical'
      ? row.medium
      : matchedStore?.medium === 'digital'
        ? 'digital'
        : 'physical';

  const verifiedAt = String(
    row.verified_at || row.updated_at || row.last_updated || new Date().toISOString()
  );

  const fallbackMangaId =
    typeof row.manga_id === 'string' && row.manga_id.trim()
      ? row.manga_id.trim()
      : volNum !== null
        ? `${seriesId}-${volNum}`
        : seriesId;

  return {
    id: String(row.id || `${seriesId}-${volNum ?? 'all'}-${storeId}-${medium}-${regionCandidate}`),
    series_id: seriesId,
    series_title: typeof row.series_title === 'string' ? row.series_title : null,
    volume: volNum,
    store_id: storeId,
    medium,
    region: regionCandidate,
    price: priceNum,
    currency,
    shipping_cost:
      shippingRaw !== null && Number.isFinite(shippingRaw) && shippingRaw >= 0
        ? shippingRaw
        : null,
    in_stock: typeof row.in_stock === 'boolean' ? row.in_stock : null,
    product_url: safeUrl || undefined,
    verified_at: verifiedAt,
    updated_by: typeof row.updated_by === 'string' ? row.updated_by : null,
    previous_price:
      prevRaw !== null && Number.isFinite(prevRaw) && prevRaw >= 0 ? prevRaw : null,
    // Alias de compatibilidad
    manga_id: fallbackMangaId,
    manga_slug: seriesId,
    volume_number: volNum,
    store_name: storeName,
    buy_url: safeUrl,
    current_price: priceNum,
    last_updated: verifiedAt,
    updated_at: verifiedAt,
    is_google_fallback: Boolean(row.is_google_fallback),
  };
}

function sortRecordsByTotalAsc(rows: MangaPriceRecord[]): MangaPriceRecord[] {
  return [...rows].sort((a, b) => {
    const totalA = a.price + (a.shipping_cost ?? 0);
    const totalB = b.price + (b.shipping_cost ?? 0);
    return totalA - totalB;
  });
}

function indexBatchRows(
  requestedSeriesIds: string[],
  rawRows: Array<Record<string, unknown>>
): Record<string, MangaPriceRecord[]> {
  const now = Date.now();
  const bySeries = new Map<string, Map<string, MangaPriceRecord>>();

  for (const sid of requestedSeriesIds) {
    bySeries.set(sid, new Map());
  }

  for (const raw of rawRows) {
    const record = normalizePriceRow(raw);
    if (!record) continue;

    for (const sid of requestedSeriesIds) {
      if (
        record.series_id === sid ||
        record.manga_slug === sid ||
        record.manga_id === sid ||
        record.manga_id.startsWith(`${sid}-`)
      ) {
        bySeries.get(sid)?.set(record.id, record);
      }
    }
  }

  const output: Record<string, MangaPriceRecord[]> = {};
  for (const sid of requestedSeriesIds) {
    const rows = sortRecordsByTotalAsc(Array.from(bySeries.get(sid)?.values() || []));
    supabasePricesBySeriesId.set(sid, { rows, fetchedAt: now });
    output[sid] = rows;
  }

  return output;
}

/**
 * Lee los precios reales de `manga_prices` en Supabase por `series_id` en una única
 * consulta de red y los guarda en caché en memoria. Si Supabase no está configurado o
 * falla, devuelve silencio limpio sin errores visibles ni datos inventados.
 */
export async function fetchMangaPricesBySeriesIds(
  seriesIds: string[],
  signal?: AbortSignal
): Promise<Record<string, MangaPriceRecord[]>> {
  const cleanIds = Array.from(
    new Set(seriesIds.map((id) => (id || '').trim()).filter(Boolean))
  );

  const result: Record<string, MangaPriceRecord[]> = {};
  if (cleanIds.length === 0) return result;

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const missingIds: string[] = [];
  for (const sid of cleanIds) {
    if (isSeriesBucketFresh(sid)) {
      result[sid] = supabasePricesBySeriesId.get(sid)?.rows || [];
    } else {
      result[sid] = mergeWithVerifiedCatalogPrices(sid, []);
      missingIds.push(sid);
    }
  }

  if (!isSupabaseConfigured || !supabaseConfig.url || missingIds.length === 0) {
    for (const sid of missingIds) {
      const merged = mergeWithVerifiedCatalogPrices(sid, []);
      supabasePricesBySeriesId.set(sid, { rows: merged, fetchedAt: Date.now() });
      result[sid] = merged;
    }
    return result;
  }

  const batchSignature = [...missingIds].sort().join('|');
  let batchPromise = inFlightSeriesBatches.get(batchSignature);

  if (!batchPromise) {
    batchPromise = (async () => {
      try {
        const params = new URLSearchParams({
          select: '*',
          series_id: `in.${encodePostgrestInList(missingIds)}`,
        });

        const res = await fetch(`${supabaseConfig.url}/rest/v1/manga_prices?${params.toString()}`, {
          headers: getSupabaseRestHeaders(),
        });

        if (!res.ok) {
          return indexBatchRows(missingIds, []);
        }

        const data = (await res.json().catch(() => null)) as Array<Record<string, unknown>> | null;
        return indexBatchRows(missingIds, Array.isArray(data) ? data : []);
      } catch {
        // Silencio limpio en página pública si hay error de red o tabla no configurada
        const empty: Record<string, MangaPriceRecord[]> = {};
        for (const sid of missingIds) empty[sid] = [];
        return empty;
      }
    })().finally(() => {
      inFlightSeriesBatches.delete(batchSignature);
    });

    inFlightSeriesBatches.set(batchSignature, batchPromise);
  }

  const fetched = await new Promise<Record<string, MangaPriceRecord[]>>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal?.addEventListener('abort', onAbort, { once: true });

    batchPromise!.then(
      (data) => {
        signal?.removeEventListener('abort', onAbort);
        resolve(data);
      },
      (err) => {
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });

  for (const sid of missingIds) {
    const merged = mergeWithVerifiedCatalogPrices(sid, fetched[sid] || []);
    supabasePricesBySeriesId.set(sid, { rows: merged, fetchedAt: Date.now() });
    result[sid] = merged;
  }
  return result;
}

/**
 * Filtra localmente precios cacheados de una serie para un tomo concreto (o `null` para serie/pack).
 */
export function resolveVolumePricesFromSeriesRows(
  seriesRows: MangaPriceRecord[],
  _keys: string[],
  volumeNumber?: number | null
): MangaPriceRecord[] {
  if (!seriesRows || seriesRows.length === 0) return [];

  if (volumeNumber === null) {
    return sortRecordsByTotalAsc(seriesRows.filter((row) => row.volume === null));
  }

  if (typeof volumeNumber === 'number' && volumeNumber >= 0) {
    return sortRecordsByTotalAsc(seriesRows.filter((row) => row.volume === volumeNumber));
  }

  return [];
}

/**
 * Precarga precios en lote desde `manga_prices` a partir de claves de serie/catálogo.
 */
export async function prefetchMangaPricesBatch(
  keys: string[],
  signal?: AbortSignal
): Promise<void> {
  if (!isSupabaseConfigured || keys.length === 0) return;
  const seriesIds = Array.from(
    new Set(
      keys
        .map((k) => (k || '').trim())
        .filter((k) => Boolean(k) && (k.startsWith('catalog-') || !/^\d+$/.test(k)))
    )
  );
  if (seriesIds.length === 0) return;
  await fetchMangaPricesBySeriesIds(seriesIds, signal);
}

/**
 * Obtiene precios reales guardados en Supabase para una serie/tomo sin inventar ni rellenar
 * datos de ejemplo cuando no existen registros.
 */
export async function fetchLiveMangaPrices(options: {
  keys: string[];
  seriesId?: string | null;
  volumeNumber?: number | null;
  region?: PriceRegion;
  isbn?: string | null;
  fallbackQuery?: string | null;
  skipGoogleFallback?: boolean;
  signal?: AbortSignal;
}): Promise<LivePricesResult> {
  const { keys, seriesId = null, volumeNumber, region, signal } = options;
  const candidateSeriesIds = Array.from(
    new Set(
      [seriesId, ...keys]
        .map((k) => (k || '').trim())
        .filter((k) => Boolean(k) && (k.startsWith('catalog-') || !/^\d+$/.test(k)))
    )
  );

  if (candidateSeriesIds.length === 0) {
    return { prices: [], source: 'none' };
  }

  const batch = await fetchMangaPricesBySeriesIds(candidateSeriesIds, signal);
  const deduped = new Map<string, MangaPriceRecord>();
  for (const sid of candidateSeriesIds) {
    for (const row of batch[sid] || []) {
      deduped.set(row.id, row);
    }
  }
  const rows = sortRecordsByTotalAsc(Array.from(deduped.values()));
  const volumeMatched =
    volumeNumber === undefined
      ? sortRecordsByTotalAsc(rows.filter((row) => row.volume === 1 || row.volume === null))
      : resolveVolumePricesFromSeriesRows(rows, keys, volumeNumber);

  const regionalMatched = region
    ? volumeMatched.filter((row) => row.region === region)
    : volumeMatched;

  if (regionalMatched.length > 0) {
    return { prices: regionalMatched, source: isSupabaseConfigured ? 'supabase' : 'ecommerce-isbn' };
  }

  return { prices: [], source: 'none' };
}

const ON_DEMAND_EDGE_COOLDOWN_MS = 15 * 60 * 1000;
const ON_DEMAND_EDGE_PREFIX = 'tenkai_edge_sync_cooldown_v1:';
const inFlightOnDemandEdgeSyncs = new Map<
  string,
  Promise<{ refreshed: boolean; upsertedOffers: number }>
>();
const memoryOnDemandEdgeTimestamps = new Map<string, number>();

/**
 * Capa 3 de la Estrategia Híbrida: sincroniza bajo demanda en la caché compartida
 * de Supabase (`update-manga-prices`) cuando un usuario abre un tomo sin filas live.
 * Falla en silencio limpio si la función o SerpApi aún no están desplegados.
 */
export async function requestOnDemandSupabasePriceSync(options: {
  seriesId: string;
  seriesTitle: string;
  volume: number | null;
  region: PriceRegion;
}): Promise<{ refreshed: boolean; upsertedOffers: number }> {
  if (!isSupabaseConfigured || !options.seriesId.trim() || !options.seriesTitle.trim()) {
    return { refreshed: false, upsertedOffers: 0 };
  }

  const cleanSeriesId = options.seriesId.trim();
  const key = `${cleanSeriesId}::${options.volume ?? 'pack'}::${options.region}`;
  const now = Date.now();

  const memTs = memoryOnDemandEdgeTimestamps.get(key) ?? 0;
  if (memTs > 0 && now - memTs < ON_DEMAND_EDGE_COOLDOWN_MS) {
    return { refreshed: false, upsertedOffers: 0 };
  }

  try {
    const rawSessionTs = sessionStorage.getItem(`${ON_DEMAND_EDGE_PREFIX}${key}`);
    if (rawSessionTs && now - Number(rawSessionTs) < ON_DEMAND_EDGE_COOLDOWN_MS) {
      memoryOnDemandEdgeTimestamps.set(key, Number(rawSessionTs));
      return { refreshed: false, upsertedOffers: 0 };
    }
  } catch {
    // Ignorar si sessionStorage no está disponible
  }

  const existing = inFlightOnDemandEdgeSyncs.get(key);
  if (existing) return existing;

  const task = (async (): Promise<{ refreshed: boolean; upsertedOffers: number }> => {
    memoryOnDemandEdgeTimestamps.set(key, now);
    try {
      sessionStorage.setItem(`${ON_DEMAND_EDGE_PREFIX}${key}`, String(now));
    } catch {
      // Ignorar si sessionStorage está restringido
    }

    try {
      const supabase = await getSupabaseClient();
      if (!supabase) return { refreshed: false, upsertedOffers: 0 };

      const { data, error } = await supabase.functions.invoke('update-manga-prices', {
        body: {
          series_id: cleanSeriesId,
          title: options.seriesTitle.trim(),
          volume: options.volume,
          region: options.region,
          force: false,
        },
      });

      if (error || !data || data.ok === false) {
        return { refreshed: false, upsertedOffers: 0 };
      }

      const upsertedOffers = Number(data.upsertedOffers || 0);
      if (upsertedOffers > 0) {
        invalidateSeriesPricesCache(cleanSeriesId);
        return { refreshed: true, upsertedOffers };
      }
      return { refreshed: false, upsertedOffers: 0 };
    } catch {
      return { refreshed: false, upsertedOffers: 0 };
    }
  })().finally(() => {
    inFlightOnDemandEdgeSyncs.delete(key);
  });

  inFlightOnDemandEdgeSyncs.set(key, task);
  return task;
}

export interface VolumePurchaseLink {
  storeId: string;
  store: string;
  buyUrl: string;
  isAffiliate: boolean;
  shippingNote: string;
  isPrimary?: boolean;
}

/**
 * Genera enlaces directos de búsqueda/compra por tienda y región usando el registro centralizado.
 */
export function buildVolumePurchaseLinks(
  seriesTitle: string,
  volumeNumber: number | null,
  region: 'ES' | 'MX' | 'LATAM',
  isbn?: string | null
): VolumePurchaseLink[] {
  const regionalStores = getStoresForRegion(region, 'physical');
  return regionalStores.map((storeDef, idx) => {
    const resolved = buildStoreSearchUrl({
      storeIdOrName: storeDef.id,
      title: seriesTitle,
      volumeNumber,
      isbn,
      region,
    });
    return {
      storeId: storeDef.id,
      store: storeDef.name,
      buyUrl: resolved.url,
      isAffiliate: resolved.isAffiliate,
      shippingNote: storeDef.shippingHint || 'Consultar envío en tienda',
      isPrimary: idx === 0,
    };
  });
}

const groundedPriceMemoryCache = new Map<
  string,
  { result: GroundedPriceLookupResult; fetchedAt: number }
>();
const inFlightGroundedLookups = new Map<string, Promise<GroundedPriceLookupResult>>();

function parseStoredGroundedBucket(
  raw: string | null,
  allowExpired = false
): { result: GroundedPriceLookupResult; fetchedAt: number } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as {
      result?: GroundedPriceLookupResult;
      fetchedAt?: number;
    };
    if (
      parsed?.result?.ok &&
      Array.isArray(parsed.result.prices) &&
      parsed.result.prices.length > 0 &&
      typeof parsed.fetchedAt === 'number'
    ) {
      const isFresh = Date.now() - parsed.fetchedAt < GROUNDED_PRICE_CACHE_TTL_MS;
      if (isFresh || allowExpired) {
        return {
          result: { ...parsed.result, cached: true },
          fetchedAt: parsed.fetchedAt,
        };
      }
    }
  } catch {
    // Ignorar JSON corrupto en almacenamiento
  }
  return null;
}

function readGroundedPersistentCache(
  cacheKeys: string[],
  allowExpired = false
): GroundedPriceLookupResult | null {
  for (const key of cacheKeys) {
    const mem = groundedPriceMemoryCache.get(key);
    if (
      mem &&
      mem.result.prices.length > 0 &&
      (allowExpired || Date.now() - mem.fetchedAt < GROUNDED_PRICE_CACHE_TTL_MS)
    ) {
      return { ...mem.result, cached: true };
    }
  }

  for (const key of cacheKeys) {
    const storageKey = `${GROUNDED_STORAGE_PREFIX}${key}`;
    try {
      const fromLocal = parseStoredGroundedBucket(localStorage.getItem(storageKey), allowExpired);
      if (fromLocal) {
        groundedPriceMemoryCache.set(key, fromLocal);
        return fromLocal.result;
      }
    } catch {
      // Ignorar errores de acceso a localStorage
    }
    try {
      const fromSession = parseStoredGroundedBucket(
        sessionStorage.getItem(storageKey),
        allowExpired
      );
      if (fromSession) {
        groundedPriceMemoryCache.set(key, fromSession);
        return fromSession.result;
      }
    } catch {
      // Ignorar errores de sessionStorage
    }
  }

  return null;
}

function pruneOldGroundedStorageEntries(): void {
  try {
    const entries: Array<{ key: string; fetchedAt: number }> = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(GROUNDED_STORAGE_PREFIX)) continue;
      const bucket = parseStoredGroundedBucket(localStorage.getItem(k), true);
      if (!bucket) {
        localStorage.removeItem(k);
        continue;
      }
      entries.push({ key: k, fetchedAt: bucket.fetchedAt });
    }
    if (entries.length >= MAX_LOCAL_GROUNDED_ENTRIES) {
      entries.sort((a, b) => a.fetchedAt - b.fetchedAt);
      const excess = entries.length - MAX_LOCAL_GROUNDED_ENTRIES + 1;
      for (let i = 0; i < excess; i += 1) {
        localStorage.removeItem(entries[i].key);
      }
    }
  } catch {
    // Ignorar errores de limpieza
  }
}

function writeGroundedPersistentCache(
  cacheKeys: string[],
  result: GroundedPriceLookupResult
): void {
  if (!result.ok || result.prices.length === 0) return;
  const now = Date.now();
  const payload = JSON.stringify({ result, fetchedAt: now });

  for (const key of cacheKeys) {
    groundedPriceMemoryCache.set(key, { result, fetchedAt: now });
  }

  try {
    pruneOldGroundedStorageEntries();
    localStorage.setItem(`${GROUNDED_STORAGE_PREFIX}${cacheKeys[0]}`, payload);
  } catch {
    try {
      pruneOldGroundedStorageEntries();
      sessionStorage.setItem(`${GROUNDED_STORAGE_PREFIX}${cacheKeys[0]}`, payload);
    } catch {
      // Ignorar si el navegador bloquea o llena almacenamiento
    }
  }
}

/**
 * Consulta precios reales guardados en caché/base de datos o mediante Google Search Grounding
 * (`gemini-4-hydrogen`) en `/api/manga-prices` para cualquier manga y tomo del catálogo.
 */
export async function fetchGroundedMangaPrices(options: {
  seriesId: string;
  seriesTitle: string;
  volume: number | null;
  editionName?: string | null;
  editorial?: string | null;
  isbn?: string | null;
  region: PriceRegion;
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<GroundedPriceLookupResult> {
  const {
    seriesId,
    seriesTitle,
    volume,
    editionName = null,
    editorial = null,
    isbn = null,
    region,
    forceRefresh = false,
    signal,
  } = options;

  const cleanTitle = (seriesTitle || '').trim();
  const titleSlug = getSeriesTitleSlug(cleanTitle);
  const cleanSeriesId = (seriesId || titleSlug || 'manga').trim();
  if (!cleanTitle) {
    return {
      ok: false,
      prices: [],
      sources: [],
      summary: null,
      checkedAt: new Date().toISOString(),
      cached: false,
      error: 'Título requerido para consultar precios.',
    };
  }

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const scope = volume ?? editionName ?? 'serie';
  const primaryKey = `${cleanSeriesId}::${scope}::${region}`;
  const aliasKeys =
    titleSlug && titleSlug !== cleanSeriesId
      ? [primaryKey, `title:${titleSlug}::${scope}::${region}`]
      : [primaryKey];

  if (!forceRefresh) {
    const cached = readGroundedPersistentCache(aliasKeys, false);
    if (cached) {
      return cached;
    }
  }

  const staleLocalFallback = readGroundedPersistentCache(aliasKeys, true);

  let sharedPromise = !forceRefresh ? inFlightGroundedLookups.get(primaryKey) : undefined;
  if (!sharedPromise) {
    sharedPromise = (async (): Promise<GroundedPriceLookupResult> => {
      try {
        const res = await fetch('/api/manga-prices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            seriesId: cleanSeriesId,
            seriesTitle: cleanTitle,
            volume,
            editionName,
            editorial,
            isbn,
            region,
            forceRefresh,
          }),
        });

        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          if (staleLocalFallback) {
            return {
              ...staleLocalFallback,
              staleFallback: true,
              warning: 'Mostrando los últimos precios guardados localmente.',
            };
          }
          return {
            ok: false,
            prices: [],
            sources: [],
            summary: null,
            checkedAt: new Date().toISOString(),
            cached: false,
            error: 'El servicio de precios de Google Search no está disponible en modo estático.',
          };
        }

        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          prices?: Array<Record<string, unknown>>;
          sources?: Array<{ title?: string; url?: string }>;
          summary?: string | null;
          checkedAt?: string;
          cached?: boolean;
          staleFallback?: boolean;
          warning?: string;
          error?: string;
        } | null;

        if (!res.ok || !data || data.ok === false) {
          if (staleLocalFallback) {
            return {
              ...staleLocalFallback,
              staleFallback: true,
              warning: null,
            };
          }
          if (res.status === 429 || (data?.error && /l[ií]mite|cuota|Google Search/i.test(data.error))) {
            return {
              ok: true,
              prices: [],
              sources: [],
              summary: null,
              checkedAt: data?.checkedAt || new Date().toISOString(),
              cached: false,
            };
          }
          return {
            ok: false,
            prices: [],
            sources: [],
            summary: null,
            checkedAt: data?.checkedAt || new Date().toISOString(),
            cached: false,
            error: data?.error || 'No se pudieron consultar precios en este momento.',
          };
        }

        const normalizedPrices = (Array.isArray(data.prices) ? data.prices : [])
          .map((row) => normalizePriceRow(row))
          .filter((r): r is MangaPriceRecord => r !== null && r.price > 0);

        const sources: GroundedPriceSource[] = (Array.isArray(data.sources) ? data.sources : [])
          .map((s) => {
            const safe = sanitizeHttpUrl(s?.url);
            if (!safe) return null;
            return {
              title: typeof s?.title === 'string' && s.title.trim() ? s.title.trim() : new URL(safe).hostname,
              url: safe,
            };
          })
          .filter((s): s is GroundedPriceSource => s !== null);

        const result: GroundedPriceLookupResult = {
          ok: true,
          prices: sortRecordsByTotalAsc(normalizedPrices),
          sources,
          summary: typeof data.summary === 'string' ? data.summary : null,
          checkedAt: data.checkedAt || new Date().toISOString(),
          cached: Boolean(data.cached),
          staleFallback: Boolean(data.staleFallback),
          warning: typeof data.warning === 'string' ? data.warning : null,
        };

        if (result.prices.length > 0) {
          writeGroundedPersistentCache(aliasKeys, result);
          if (!result.cached) {
            invalidateSeriesPricesCache(cleanSeriesId);
            if (titleSlug) invalidateSeriesPricesCache(titleSlug);
          }
        }

        return result;
      } catch {
        if (staleLocalFallback) {
          return {
            ...staleLocalFallback,
            staleFallback: true,
            warning: 'Mostrando los últimos precios guardados localmente.',
          };
        }
        return {
          ok: false,
          prices: [],
          sources: [],
          summary: null,
          checkedAt: new Date().toISOString(),
          cached: false,
          error: 'No se pudo conectar con el servidor para consultar precios en Google Search.',
        };
      }
    })().finally(() => {
      inFlightGroundedLookups.delete(primaryKey);
    });

    if (!forceRefresh) {
      inFlightGroundedLookups.set(primaryKey, sharedPromise);
    }
  }

  return await new Promise<GroundedPriceLookupResult>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal?.addEventListener('abort', onAbort, { once: true });

    sharedPromise!.then(
      (res) => {
        signal?.removeEventListener('abort', onAbort);
        resolve(res);
      },
      (err) => {
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

export interface EcommerceStoreStatus {
  storeId: string;
  storeName: string;
  status: 'ok' | 'not_found' | 'credentials_required' | 'not_applicable' | 'error';
  source: 'mercadolibre-api' | 'buscalibre-scraper' | 'amazon-paapi5';
  message?: string;
}

export interface EcommercePriceLookupResult {
  ok: boolean;
  isbn13: string | null;
  isbnSource: string;
  prices: MangaPriceRecord[];
  storeStatuses: EcommerceStoreStatus[];
  checkedAt: string;
  cached: boolean;
  error?: string;
}

const ECOMMERCE_CLIENT_CACHE_PREFIX = 'tenkai_ecommerce_isbn_v1:';
const ECOMMERCE_CLIENT_TTL_MS = 24 * 60 * 60 * 1000;
const ecommerceMemoryCache = new Map<
  string,
  { result: EcommercePriceLookupResult; fetchedAt: number }
>();
const inFlightEcommerceLookups = new Map<string, Promise<EcommercePriceLookupResult>>();

/**
 * Consulta precios reales y enlaces directos al producto por ISBN-13 en
 * Mercado Libre API, Buscalibre (scraping) y Amazon PA-API 5.0 con caché de 24 horas.
 */
export async function fetchEcommerceIsbnPrices(options: {
  isbn?: string | null;
  seriesId: string;
  seriesTitle: string;
  volume: number | null;
  editorial?: string | null;
  region: PriceRegion;
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<EcommercePriceLookupResult> {
  const {
    isbn = null,
    seriesId,
    seriesTitle,
    volume,
    editorial = null,
    region,
    forceRefresh = false,
    signal,
  } = options;

  const cleanTitle = (seriesTitle || '').trim();
  const titleSlug = getSeriesTitleSlug(cleanTitle);
  const cleanSeriesId = (seriesId || titleSlug || 'manga').trim();
  const cleanIsbn = isbn ? isbn.replace(/[^0-9Xx]/g, '') : '';

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const scope = volume ?? 'serie';
  const cacheKey = `${cleanIsbn || cleanSeriesId}::${scope}::${region}`;
  const aliasKeys = Array.from(
    new Set(
      [
        cacheKey,
        cleanIsbn ? `${cleanIsbn}::${scope}::${region}` : '',
        `${cleanSeriesId}::${scope}::${region}`,
        titleSlug ? `${titleSlug}::${scope}::${region}` : '',
      ].filter(Boolean)
    )
  );

  if (!forceRefresh) {
    for (const key of aliasKeys) {
      const mem = ecommerceMemoryCache.get(key);
      if (mem && Date.now() - mem.fetchedAt < ECOMMERCE_CLIENT_TTL_MS) {
        return { ...mem.result, cached: true };
      }

      try {
        const raw = localStorage.getItem(`${ECOMMERCE_CLIENT_CACHE_PREFIX}${key}`);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            result?: EcommercePriceLookupResult;
            fetchedAt?: number;
          };
          if (
            parsed?.result?.ok &&
            Array.isArray(parsed.result.prices) &&
            parsed.result.prices.length > 0 &&
            typeof parsed.fetchedAt === 'number' &&
            Date.now() - parsed.fetchedAt < ECOMMERCE_CLIENT_TTL_MS
          ) {
            const cachedRes = { ...parsed.result, cached: true };
            ecommerceMemoryCache.set(key, { result: cachedRes, fetchedAt: parsed.fetchedAt });
            return cachedRes;
          }
        }
      } catch {
        // Ignorar errores de acceso a localStorage
      }
    }
  }

  let sharedPromise = !forceRefresh ? inFlightEcommerceLookups.get(cacheKey) : undefined;
  if (!sharedPromise) {
    sharedPromise = (async (): Promise<EcommercePriceLookupResult> => {
      try {
        const res = await fetch('/api/ecommerce-prices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            isbn: cleanIsbn || undefined,
            seriesId: cleanSeriesId,
            seriesTitle: cleanTitle,
            volume,
            editorial,
            region,
            forceRefresh,
          }),
        });

        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          return {
            ok: false,
            isbn13: null,
            isbnSource: 'none',
            prices: [],
            storeStatuses: [],
            checkedAt: new Date().toISOString(),
            cached: false,
          };
        }

        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          isbn13?: string | null;
          isbnSource?: string;
          prices?: Array<Record<string, unknown>>;
          storeStatuses?: EcommerceStoreStatus[];
          checkedAt?: string;
          cached?: boolean;
          error?: string;
        } | null;

        if (!res.ok || !data || data.ok === false) {
          return {
            ok: false,
            isbn13: data?.isbn13 ?? null,
            isbnSource: data?.isbnSource || 'none',
            prices: [],
            storeStatuses: Array.isArray(data?.storeStatuses) ? data.storeStatuses : [],
            checkedAt: data?.checkedAt || new Date().toISOString(),
            cached: false,
            error: data?.error,
          };
        }

        const normalizedPrices = (Array.isArray(data.prices) ? data.prices : [])
          .map((row) => normalizePriceRow({ ...row, is_google_fallback: false }))
          .filter((r): r is MangaPriceRecord => r !== null && r.price > 0);

        const result: EcommercePriceLookupResult = {
          ok: true,
          isbn13: typeof data.isbn13 === 'string' ? data.isbn13 : null,
          isbnSource: data.isbnSource || 'none',
          prices: sortRecordsByTotalAsc(normalizedPrices),
          storeStatuses: Array.isArray(data.storeStatuses) ? data.storeStatuses : [],
          checkedAt: data.checkedAt || new Date().toISOString(),
          cached: Boolean(data.cached),
        };

        const storeKeys = Array.from(
          new Set(
            [
              ...aliasKeys,
              result.isbn13 ? `${result.isbn13}::${scope}::${region}` : '',
            ].filter(Boolean)
          )
        );
        const now = Date.now();
        for (const k of storeKeys) {
          ecommerceMemoryCache.set(k, { result, fetchedAt: now });
        }

        if (result.prices.length > 0) {
          try {
            localStorage.setItem(
              `${ECOMMERCE_CLIENT_CACHE_PREFIX}${storeKeys[0]}`,
              JSON.stringify({ result, fetchedAt: now })
            );
          } catch {
            // Ignorar si localStorage está lleno
          }
        }

        return result;
      } catch {
        return {
          ok: false,
          isbn13: null,
          isbnSource: 'none',
          prices: [],
          storeStatuses: [],
          checkedAt: new Date().toISOString(),
          cached: false,
        };
      }
    })().finally(() => {
      inFlightEcommerceLookups.delete(cacheKey);
    });

    if (!forceRefresh) {
      inFlightEcommerceLookups.set(cacheKey, sharedPromise);
    }
  }

  return await new Promise<EcommercePriceLookupResult>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal?.addEventListener('abort', onAbort, { once: true });

    sharedPromise!.then(
      (res) => {
        signal?.removeEventListener('abort', onAbort);
        resolve(res);
      },
      (err) => {
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

// ============================================================================
// FUNCIONES EXCLUSIVAS DEL PANEL DE ADMINISTRACIÓN (#/admin)
// ============================================================================

export async function checkIsCurrentUserAdmin(userId: string | null | undefined): Promise<boolean> {
  if (!isSupabaseConfigured || !userId) return false;
  try {
    const supabase = await getSupabaseClient();
    if (!supabase) return false;
    const { data, error } = await supabase
      .from('admins')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data) return false;
    return data.user_id === userId;
  } catch {
    return false;
  }
}

export async function fetchAdminPricesForSeries(seriesId: string): Promise<MangaPriceRecord[]> {
  const cleanId = (seriesId || '').trim();
  if (!isSupabaseConfigured || !cleanId) return [];

  const supabase = await getSupabaseClient();
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('manga_prices')
    .select('*')
    .eq('series_id', cleanId)
    .order('volume', { ascending: true, nullsFirst: true })
    .order('price', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (Array.isArray(data) ? data : [])
    .map((row) => normalizePriceRow(row as Record<string, unknown>))
    .filter((r): r is MangaPriceRecord => r !== null);
}

export async function upsertAdminMangaPrices(
  inputs: AdminPriceUpsertInput[]
): Promise<MangaPriceRecord[]> {
  if (!isSupabaseConfigured || inputs.length === 0) return [];
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase no está configurado en el entorno.');
  }

  const payloads = inputs.map((item) => {
    const storeDef = findStoreDefinition(item.store_id, item.region);
    const medium: PriceMedium =
      item.medium === 'digital' || item.medium === 'physical'
        ? item.medium
        : (storeDef?.medium as StoreMedium) === 'digital'
          ? 'digital'
          : 'physical';
    const safeUrl = sanitizeHttpUrl(item.product_url);
    return {
      series_id: item.series_id.trim(),
      series_title: item.series_title.trim(),
      volume: item.volume === null ? null : Math.max(0, Math.floor(item.volume)),
      store_id: item.store_id.trim(),
      medium,
      region: item.region,
      price: Number(item.price.toFixed(2)),
      currency: item.currency,
      shipping_cost:
        item.shipping_cost !== null && Number.isFinite(item.shipping_cost)
          ? Number(item.shipping_cost.toFixed(2))
          : null,
      in_stock: typeof item.in_stock === 'boolean' ? item.in_stock : null,
      product_url: safeUrl,
      verified_at: item.verified_at || new Date().toISOString(),
    };
  });

  const savedRecords: MangaPriceRecord[] = [];
  for (let i = 0; i < payloads.length; i += 100) {
    const chunk = payloads.slice(i, i + 100);
    const { data, error } = await supabase
      .from('manga_prices')
      .upsert(chunk, { onConflict: 'series_id,volume,store_id,medium,region' })
      .select('*');

    if (error) {
      throw new Error(error.message);
    }

    for (const row of Array.isArray(data) ? data : []) {
      const normalized = normalizePriceRow(row as Record<string, unknown>);
      if (normalized) savedRecords.push(normalized);
    }
  }

  for (const item of payloads) {
    invalidateSeriesPricesCache(item.series_id);
  }

  return savedRecords;
}

export async function markAdminOfferVerifiedToday(
  id: string,
  seriesId: string
): Promise<MangaPriceRecord> {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase no está configurado en el entorno.');
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('manga_prices')
    .update({ verified_at: nowIso })
    .eq('id', id)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'No se pudo actualizar la fecha de verificación.');
  }

  invalidateSeriesPricesCache(seriesId);
  const normalized = normalizePriceRow(data as Record<string, unknown>);
  if (!normalized) {
    throw new Error('La fila actualizada devolvió datos inválidos.');
  }
  return normalized;
}

export async function deleteAdminMangaPrice(id: string, seriesId: string): Promise<void> {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase no está configurado en el entorno.');
  }

  const { error } = await supabase.from('manga_prices').delete().eq('id', id);
  if (error) {
    throw new Error(error.message);
  }

  invalidateSeriesPricesCache(seriesId);
}

export interface AdminSerpApiSyncResult {
  ok: boolean;
  mode: 'individual' | 'batch_all';
  provider: 'serpapi-google-shopping' | 'google-books-fallback' | 'none';
  hasPriceApiKey: boolean;
  skipped: boolean;
  reason?: string;
  processedMangas: number;
  upsertedOffers: number;
  warnings: string[];
  timestamp: string;
}

export async function triggerAdminSerpApiPriceSync(options: {
  seriesId: string;
  seriesTitle: string;
  volume: number | null;
  region: PriceRegion;
  force?: boolean;
}): Promise<AdminSerpApiSyncResult> {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase no está configurado en el entorno.');
  }

  const { data, error } = await supabase.functions.invoke('update-manga-prices', {
    body: {
      series_id: options.seriesId.trim(),
      title: options.seriesTitle.trim(),
      volume: options.volume,
      region: options.region,
      force: options.force ?? true,
    },
  });

  if (error) {
    const msg = error.message || 'No se pudo ejecutar la Edge Function update-manga-prices.';
    if (/failed to send|fetch|404|not found/i.test(msg)) {
      throw new Error(
        'La Edge Function "update-manga-prices" aún no está desplegada en tu proyecto de Supabase.'
      );
    }
    throw new Error(msg);
  }

  const payload = (data || {}) as Partial<AdminSerpApiSyncResult> & { error?: string };
  if (!payload.ok) {
    throw new Error(payload.error || 'La actualización automática devolvió un error.');
  }

  invalidateSeriesPricesCache(options.seriesId.trim());

  return {
    ok: true,
    mode: payload.mode === 'batch_all' ? 'batch_all' : 'individual',
    provider: payload.provider || 'none',
    hasPriceApiKey: Boolean(payload.hasPriceApiKey),
    skipped: Boolean(payload.skipped),
    reason: payload.reason,
    processedMangas: Number(payload.processedMangas || 0),
    upsertedOffers: Number(payload.upsertedOffers || 0),
    warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
    timestamp: payload.timestamp || new Date().toISOString(),
  };
}

/**
 * Inserta filas base en `manga_prices` SOLO para combinaciones (serie, tomo, tienda, formato, región)
 * que aún no existan en Supabase, preservando íntegros los precios verificados o editados manualmente.
 */
export async function upsertMissingAdminMangaPrices(
  inputs: AdminPriceUpsertInput[]
): Promise<{ insertedCount: number; skippedCount: number }> {
  if (!isSupabaseConfigured || inputs.length === 0) {
    return { insertedCount: 0, skippedCount: 0 };
  }

  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase no está configurado en el entorno.');
  }

  const uniqueSeriesIds = Array.from(new Set(inputs.map((i) => i.series_id.trim()).filter(Boolean)));
  const existingKeys = new Set<string>();

  for (let i = 0; i < uniqueSeriesIds.length; i += 25) {
    const chunkIds = uniqueSeriesIds.slice(i, i + 25);
    const { data, error } = await supabase
      .from('manga_prices')
      .select('series_id, volume, store_id, medium, region')
      .in('series_id', chunkIds);

    if (error) {
      throw new Error(error.message);
    }

    for (const row of Array.isArray(data) ? data : []) {
      const rec = row as Record<string, unknown>;
      const sid = typeof rec.series_id === 'string' ? rec.series_id.trim() : '';
      const vol = rec.volume === null || rec.volume === undefined ? 'null' : String(rec.volume);
      const storeId = typeof rec.store_id === 'string' ? rec.store_id.trim() : '';
      const medium = typeof rec.medium === 'string' ? rec.medium.trim() : 'physical';
      const region = typeof rec.region === 'string' ? rec.region.trim() : '';
      if (sid && storeId && region) {
        existingKeys.add(`${sid}::${vol}::${storeId}::${medium}::${region}`);
      }
    }
  }

  const missingInputs = inputs.filter((item) => {
    const vol = item.volume === null ? 'null' : String(Math.max(0, Math.floor(item.volume)));
    const key = `${item.series_id.trim()}::${vol}::${item.store_id.trim()}::${item.medium}::${item.region}`;
    return !existingKeys.has(key);
  });

  if (missingInputs.length === 0) {
    return { insertedCount: 0, skippedCount: inputs.length };
  }

  const saved = await upsertAdminMangaPrices(missingInputs);
  return {
    insertedCount: saved.length,
    skippedCount: inputs.length - missingInputs.length,
  };
}

/**
 * Ejecuta un lote rotativo de SerpApi (`batch_all`) sobre las 97 series del catálogo
 * priorizando primero las series sin precios o con verificación más antigua (`stale_first`).
 */
export async function triggerAdminBatchHybridPriceSync(options?: {
  regions?: PriceRegion[];
  limit?: number;
  force?: boolean;
}): Promise<AdminSerpApiSyncResult> {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase no está configurado en el entorno.');
  }

  const { data, error } = await supabase.functions.invoke('update-manga-prices', {
    body: {
      mode: 'batch_all',
      regions: options?.regions && options.regions.length > 0 ? options.regions : ['ES', 'LATAM'],
      limit: options?.limit ?? 20,
      force: Boolean(options?.force),
      stale_first: true,
    },
  });

  if (error) {
    const msg = error.message || 'No se pudo ejecutar el lote híbrido en update-manga-prices.';
    if (/failed to send|fetch|404|not found/i.test(msg)) {
      throw new Error(
        'La Edge Function "update-manga-prices" aún no está desplegada en tu proyecto de Supabase.'
      );
    }
    throw new Error(msg);
  }

  const payload = (data || {}) as Partial<AdminSerpApiSyncResult> & { error?: string };
  if (!payload.ok) {
    throw new Error(payload.error || 'La rotación automática en batch devolvió un error.');
  }

  if (Number(payload.upsertedOffers || 0) > 0) {
    invalidateSeriesPricesCache();
  }

  return {
    ok: true,
    mode: 'batch_all',
    provider: payload.provider || 'none',
    hasPriceApiKey: Boolean(payload.hasPriceApiKey),
    skipped: Boolean(payload.skipped),
    reason: payload.reason,
    processedMangas: Number(payload.processedMangas || 0),
    upsertedOffers: Number(payload.upsertedOffers || 0),
    warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
    timestamp: payload.timestamp || new Date().toISOString(),
  };
}

