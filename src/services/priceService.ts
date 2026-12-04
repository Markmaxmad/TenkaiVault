import { getSupabaseClient, isSupabaseConfigured, supabaseConfig } from '../lib/supabase.js';
import { buildStoreSearchUrl, getStoresForRegion } from '../data/stores';
import {
  buildGoogleBooksVolumesUrl,
  isGoogleBooksRateLimited,
  markGoogleBooksRateLimited,
} from '../lib/googleBooks';

export interface MangaPriceRecord {
  id: string;
  manga_id: string;
  manga_slug?: string | null;
  volume_number?: number | null;
  series_id?: string | null;
  store_name: string;
  product_url: string;
  buy_url?: string;
  current_price: number;
  previous_price: number | null;
  currency: string;
  in_stock: boolean | null;
  last_updated: string;
  updated_at?: string;
  is_google_fallback?: boolean;
}

export interface LivePricesResult {
  prices: MangaPriceRecord[];
  source: 'supabase' | 'google-books-fallback' | 'none';
}

const GOOGLE_PRICE_CACHE_PREFIX = 'tenkai_gb_price_v2:';
const GOOGLE_PRICE_TTL_MS = 60 * 60 * 1000; // 60 minutos
const GOOGLE_PRICE_MISS_TTL_MS = 15 * 60 * 1000; // 15 minutos para resultados vacíos
const SUPABASE_PRICE_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos en memoria por clave
const MAX_GOOGLE_PRICE_CONCURRENCY = 2;
const SUPABASE_BATCH_WINDOW_MS = 25;
const SUPABASE_BATCH_CHUNK_SIZE = 100;

let activePriceRequests = 0;
const priceQueue: Array<() => void> = [];
const inFlightGooglePrices = new Map<string, Promise<MangaPriceRecord[]>>();

interface CachedSupabaseBucket {
  rows: MangaPriceRecord[];
  fetchedAt: number;
}

const supabasePricesByKey = new Map<string, CachedSupabaseBucket>();
const supabasePricesBySeriesId = new Map<string, CachedSupabaseBucket>();
const pendingBatchKeys = new Set<string>();
let pendingBatchWaiters: Array<() => void> = [];
let batchFlushTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
const inFlightSeriesBatches = new Map<string, Promise<Record<string, MangaPriceRecord[]>>>();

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

function runInPriceQueue<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const exec = () => {
      activePriceRequests += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activePriceRequests = Math.max(0, activePriceRequests - 1);
          const next = priceQueue.shift();
          if (next) next();
        });
    };

    if (activePriceRequests < MAX_GOOGLE_PRICE_CONCURRENCY) {
      exec();
    } else {
      priceQueue.push(exec);
    }
  });
}

export function sanitizeHttpUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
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
  if (!isoTimestamp) return 'Actualizado recientemente';
  const ts = Date.parse(isoTimestamp);
  if (!Number.isFinite(ts)) return 'Actualizado recientemente';

  const diffMs = Math.max(0, Date.now() - ts);
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

  if (diffHours < 1) return 'Actualizado hace menos de 1 hora';
  if (diffHours === 1) return 'Actualizado hace 1 hora';
  if (diffHours < 24) return `Actualizado hace ${diffHours} horas`;

  const diffDays = Math.floor(diffHours / 24);
  return diffDays === 1 ? 'Actualizado hace 1 día' : `Actualizado hace ${diffDays} días`;
}

export function formatCurrencyPrice(amount: number, currency = 'USD'): string {
  const safeCurrency = (currency || 'USD').toUpperCase();
  try {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: safeCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${safeCurrency}`;
  }
}

function isSupabaseBucketFresh(key: string): boolean {
  const bucket = supabasePricesByKey.get(key);
  return Boolean(bucket && Date.now() - bucket.fetchedAt < SUPABASE_PRICE_CACHE_TTL_MS);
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

async function flushSupabaseBatch(): Promise<void> {
  const keysToFetch = Array.from(pendingBatchKeys);
  const waiters = pendingBatchWaiters;
  pendingBatchKeys.clear();
  pendingBatchWaiters = [];
  batchFlushTimer = null;

  if (!isSupabaseConfigured || !supabaseConfig.url || keysToFetch.length === 0) {
    for (const resolve of waiters) resolve();
    return;
  }

  const flushTask = (async () => {
    const now = Date.now();
    try {
      for (let i = 0; i < keysToFetch.length; i += SUPABASE_BATCH_CHUNK_SIZE) {
        const chunk = keysToFetch.slice(i, i + SUPABASE_BATCH_CHUNK_SIZE);
        const params = new URLSearchParams({
          select: '*',
          manga_id: `in.${encodePostgrestInList(chunk)}`,
          order: 'current_price.asc',
        });
        let res = await fetch(`${supabaseConfig.url}/rest/v1/manga_prices?${params.toString()}`, {
          headers: getSupabaseRestHeaders(),
        });

        if (res.status === 400) {
          const slugParams = new URLSearchParams({
            select: '*',
            manga_slug: `in.${encodePostgrestInList(chunk)}`,
            order: 'current_price.asc',
          });
          res = await fetch(`${supabaseConfig.url}/rest/v1/manga_prices?${slugParams.toString()}`, {
            headers: getSupabaseRestHeaders(),
          });
        }
        if (!res.ok) continue;

        const data = (await res.json()) as Array<Record<string, unknown>>;

        const grouped = new Map<string, MangaPriceRecord[]>();
        for (const k of chunk) grouped.set(k, []);

        if (Array.isArray(data)) {
          for (const rawRow of data) {
            const record = normalizePriceRow(rawRow);
            if (!record) continue;

            const bucketKey = grouped.has(record.manga_id)
              ? record.manga_id
              : record.manga_slug && grouped.has(record.manga_slug)
                ? record.manga_slug
                : record.manga_id;
            const list = grouped.get(bucketKey) || [];
            list.push(record);
            grouped.set(bucketKey, list);
          }
        }

        for (const [k, rows] of grouped.entries()) {
          rows.sort((a, b) => a.current_price - b.current_price);
          supabasePricesByKey.set(k, { rows, fetchedAt: now });
        }
      }
    } catch {
      // Fallback limpio a Google Books si la tabla aún no existe o hay fallo de red
    } finally {
      for (const resolve of waiters) resolve();
    }
  })();

  await flushTask;
}

function isSeriesBucketFresh(seriesId: string): boolean {
  const bucket = supabasePricesBySeriesId.get(seriesId);
  return Boolean(bucket && Date.now() - bucket.fetchedAt < SUPABASE_PRICE_CACHE_TTL_MS);
}

function deriveSeriesIdFromRow(row: {
  manga_slug?: unknown;
  series_id?: unknown;
  manga_id?: unknown;
}): string {
  if (typeof row.manga_slug === 'string' && row.manga_slug.trim()) {
    return row.manga_slug.trim();
  }
  if (typeof row.series_id === 'string' && row.series_id.trim()) {
    return row.series_id.trim();
  }
  const mid = String(row.manga_id || '').trim();
  if (/^catalog-\d+$/.test(mid)) return mid;
  const stripped = mid.replace(/-\d+$/, '');
  return stripped || mid;
}

function parseRowVolumeNumber(row: Record<string, unknown>): number | null {
  if (typeof row.volume_number === 'number' && Number.isFinite(row.volume_number)) {
    return Math.max(0, Math.floor(row.volume_number));
  }
  const parsed = Number(row.volume_number);
  if (row.volume_number !== null && row.volume_number !== undefined && Number.isFinite(parsed)) {
    return Math.max(0, Math.floor(parsed));
  }
  const mid = typeof row.manga_id === 'string' ? row.manga_id.trim() : '';
  const match = mid.match(/-(\d+)$/);
  return match ? Number(match[1]) : null;
}

function normalizePriceRow(row: Record<string, unknown>): MangaPriceRecord | null {
  const rawUrl =
    typeof row.buy_url === 'string' && row.buy_url.trim()
      ? row.buy_url
      : typeof row.product_url === 'string'
        ? row.product_url
        : null;
  const safeUrl = sanitizeHttpUrl(rawUrl);
  const currentPrice = Number(row.current_price);
  const prevRaw =
    row.previous_price !== null && row.previous_price !== undefined
      ? Number(row.previous_price)
      : null;
  if (!safeUrl || !Number.isFinite(currentPrice)) return null;

  const derivedSlug = deriveSeriesIdFromRow(row);
  const volNum = parseRowVolumeNumber(row);
  const fallbackMangaId =
    typeof row.manga_id === 'string' && row.manga_id.trim()
      ? row.manga_id.trim()
      : volNum !== null
        ? `${derivedSlug}-${volNum}`
        : derivedSlug;
  const timestamp = String(row.updated_at || row.last_updated || new Date().toISOString());

  return {
    id: String(row.id),
    manga_id: fallbackMangaId,
    manga_slug: derivedSlug || null,
    volume_number: volNum,
    series_id: derivedSlug,
    store_name: String(row.store_name),
    product_url: safeUrl,
    buy_url: safeUrl,
    current_price: currentPrice,
    previous_price: prevRaw !== null && Number.isFinite(prevRaw) ? prevRaw : null,
    currency: String(row.currency || 'USD').toUpperCase(),
    in_stock: typeof row.in_stock === 'boolean' ? row.in_stock : null,
    last_updated: timestamp,
    updated_at: timestamp,
    is_google_fallback: false,
  };
}

function indexBatchRows(
  requestedSeriesIds: string[],
  rawRows: Array<Record<string, unknown>>
): Record<string, MangaPriceRecord[]> {
  const now = Date.now();
  const bySeries = new Map<string, Map<string, MangaPriceRecord>>();
  const byMangaId = new Map<string, Map<string, MangaPriceRecord>>();

  for (const sid of requestedSeriesIds) {
    bySeries.set(sid, new Map());
  }

  for (const raw of rawRows) {
    const record = normalizePriceRow(raw);
    if (!record) continue;

    if (!byMangaId.has(record.manga_id)) {
      byMangaId.set(record.manga_id, new Map());
    }
    byMangaId.get(record.manga_id)!.set(record.id, record);

    const rowSeriesId = record.series_id || '';
    for (const sid of requestedSeriesIds) {
      if (
        rowSeriesId === sid ||
        record.manga_id === sid ||
        record.manga_id.startsWith(`${sid}-`)
      ) {
        bySeries.get(sid)?.set(record.id, record);
      }
    }
  }

  const output: Record<string, MangaPriceRecord[]> = {};
  for (const sid of requestedSeriesIds) {
    const rows = Array.from(bySeries.get(sid)?.values() || []).sort(
      (a, b) => a.current_price - b.current_price
    );
    supabasePricesBySeriesId.set(sid, { rows, fetchedAt: now });
    output[sid] = rows;
  }

  for (const [mid, map] of byMangaId.entries()) {
    const rows = Array.from(map.values()).sort((a, b) => a.current_price - b.current_price);
    supabasePricesByKey.set(mid, { rows, fetchedAt: now });
  }

  return output;
}

/**
 * Consulta precios en lote en Supabase por `series_id` en una única llamada RPC
 * (`get_manga_prices_by_series_ids`), con respaldo automático en una única consulta `.or()`
 * si la función RPC aún no fue creada en el proyecto de Supabase.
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
      result[sid] = [];
      missingIds.push(sid);
    }
  }

  if (!isSupabaseConfigured || !supabaseConfig.url || missingIds.length === 0) {
    return result;
  }

  const batchSignature = [...missingIds].sort().join('|');
  let batchPromise = inFlightSeriesBatches.get(batchSignature);

  if (!batchPromise) {
    batchPromise = (async () => {
      try {
        let rows: Array<Record<string, unknown>> = [];

        const rpcRes = await fetch(
          `${supabaseConfig.url}/rest/v1/rpc/get_manga_prices_by_series_ids`,
          {
            method: 'POST',
            headers: getSupabaseRestHeaders(),
            body: JSON.stringify({ p_series_ids: missingIds }),
          }
        );

        if (rpcRes.ok) {
          const rpcData = await rpcRes.json().catch(() => null);
          if (Array.isArray(rpcData)) {
            rows = rpcData as Array<Record<string, unknown>>;
          }
        } else {
          const slugParams = new URLSearchParams({
            select: '*',
            manga_slug: `in.${encodePostgrestInList(missingIds)}`,
            order: 'current_price.asc',
          });
          const slugRes = await fetch(
            `${supabaseConfig.url}/rest/v1/manga_prices?${slugParams.toString()}`,
            { headers: getSupabaseRestHeaders() }
          );
          if (slugRes.ok) {
            const slugData = await slugRes.json().catch(() => null);
            if (Array.isArray(slugData)) {
              rows = slugData as Array<Record<string, unknown>>;
            }
          } else {
            const safeFilters = missingIds
              .map((sid) => sid.replace(/[^a-zA-Z0-9_-]/g, ''))
              .filter(Boolean);

            if (safeFilters.length > 0) {
              const orClause = safeFilters
                .flatMap((sid) => [`manga_id.eq.${sid}`, `manga_id.like.${sid}-%`])
                .join(',');
              const params = new URLSearchParams({
                select: '*',
                or: `(${orClause})`,
                order: 'current_price.asc',
              });
              const fallbackRes = await fetch(
                `${supabaseConfig.url}/rest/v1/manga_prices?${params.toString()}`,
                { headers: getSupabaseRestHeaders() }
              );
              if (fallbackRes.ok) {
                const fbData = await fallbackRes.json().catch(() => null);
                if (Array.isArray(fbData)) {
                  rows = fbData as Array<Record<string, unknown>>;
                }
              }
            }
          }
        }

        return indexBatchRows(missingIds, rows);
      } catch {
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
    result[sid] = fetched[sid] || [];
  }
  return result;
}

/**
 * Filtra localmente precios de un lote por `series_id` para un tomo o clave específica.
 */
export function resolveVolumePricesFromSeriesRows(
  seriesRows: MangaPriceRecord[],
  keys: string[],
  volumeNumber?: number | null
): MangaPriceRecord[] {
  if (!seriesRows || seriesRows.length === 0) return [];
  const keySet = new Set(keys.map((k) => (k || '').trim()).filter(Boolean));
  const exact = seriesRows.filter((row) => keySet.has(row.manga_id));
  if (exact.length > 0) {
    return [...exact].sort((a, b) => a.current_price - b.current_price);
  }
  if (typeof volumeNumber === 'number' && volumeNumber >= 0) {
    const suffix = `-${volumeNumber}`;
    const byVolumeOrSuffix = seriesRows.filter(
      (row) =>
        row.volume_number === volumeNumber ||
        row.manga_id.endsWith(suffix) ||
        (volumeNumber === 1 && /^catalog-\d+$/.test(row.manga_id))
    );
    if (byVolumeOrSuffix.length > 0) {
      return [...byVolumeOrSuffix].sort((a, b) => a.current_price - b.current_price);
    }
  }
  return [];
}

/**
 * Consulta directa de `manga_prices` usando el cliente oficial de Supabase
 * filtrando por `manga_slug` (o identificadores equivalentes) y ordenando por `current_price` ascendente.
 */
export async function fetchStorePricesByMangaSlug(options: {
  mangaSlug: string;
  volumeNumber?: number | null;
  fallbackSlugs?: string[];
  signal?: AbortSignal;
}): Promise<MangaPriceRecord[]> {
  const { mangaSlug, volumeNumber = null, fallbackSlugs = [], signal } = options;
  if (!isSupabaseConfigured) return [];

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const candidates = Array.from(
    new Set([mangaSlug, ...fallbackSlugs].map((s) => (s || '').trim()).filter(Boolean))
  );
  if (candidates.length === 0) return [];

  const supabase = await getSupabaseClient();
  if (!supabase || signal?.aborted) return [];

  let rawRows: Array<Record<string, unknown>> = [];

  // 1. Consulta principal sobre `manga_slug` ordenada por `current_price` ascendente
  const slugQuery = supabase
    .from('manga_prices')
    .select('*')
    .in('manga_slug', candidates)
    .order('current_price', { ascending: true });

  const slugRes = await slugQuery;
  if (!slugRes.error && Array.isArray(slugRes.data)) {
    rawRows = slugRes.data as Array<Record<string, unknown>>;
  }

  // 2. Respaldo compatible si la tabla existente usa `series_id` o `manga_id`
  if (rawRows.length === 0) {
    const idCandidates = Array.from(
      new Set([
        ...candidates,
        ...(volumeNumber !== null ? candidates.map((c) => `${c}-${volumeNumber}`) : []),
      ])
    );
    const idRes = await supabase
      .from('manga_prices')
      .select('*')
      .in('manga_id', idCandidates)
      .order('current_price', { ascending: true });

    if (!idRes.error && Array.isArray(idRes.data)) {
      rawRows = idRes.data as Array<Record<string, unknown>>;
    }
  }

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const normalized = rawRows
    .map(normalizePriceRow)
    .filter((r): r is MangaPriceRecord => r !== null)
    .sort((a, b) => a.current_price - b.current_price);

  if (volumeNumber === null || normalized.length === 0) {
    return normalized;
  }

  const matchingVol = normalized.filter(
    (r) =>
      r.volume_number === volumeNumber ||
      r.manga_id.endsWith(`-${volumeNumber}`)
  );
  return matchingVol;
}

const PRICE_STALE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 horas
const ON_DEMAND_SYNC_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutos por sesión/clave
const ON_DEMAND_TIMEOUT_MS = 12_000;

const onDemandSyncInFlight = new Map<string, Promise<boolean>>();
const onDemandSyncLastAttemptAt = new Map<string, number>();

export function isPriceRecordsStale(
  rows: MangaPriceRecord[],
  maxAgeHours = 24
): boolean {
  if (!Array.isArray(rows) || rows.length === 0) return true;

  let newestTs = 0;
  for (const row of rows) {
    const rawTs = row.updated_at || row.last_updated;
    const parsed = rawTs ? Date.parse(rawTs) : NaN;
    if (Number.isFinite(parsed) && parsed > newestTs) {
      newestTs = parsed;
    }
  }

  if (newestTs <= 0) return true;
  const maxAgeMs = maxAgeHours === 24 ? PRICE_STALE_MAX_AGE_MS : maxAgeHours * 60 * 60 * 1000;
  return Date.now() - newestTs > maxAgeMs;
}

export function shouldAttemptOnDemandPriceSync(
  slug: string,
  volumeNumber: number | null | undefined = 1
): boolean {
  if (!isSupabaseConfigured) return false;
  const cleanSlug = (slug || '').trim().toLowerCase();
  if (!cleanSlug) return false;
  const vol = typeof volumeNumber === 'number' && volumeNumber >= 0 ? volumeNumber : 1;
  const key = `${cleanSlug}::${vol}`;
  const lastAttempt = onDemandSyncLastAttemptAt.get(key);
  if (lastAttempt && Date.now() - lastAttempt < ON_DEMAND_SYNC_COOLDOWN_MS) {
    return false;
  }
  return true;
}

/**
 * Llama automáticamente a la Edge Function `update-manga-prices` en modo individual
 * cuando un manga no tiene precios en Supabase o su `updated_at` supera las 24 horas.
 * Maneja errores y timeouts de forma silenciosa para no congelar la interfaz.
 */
export async function triggerOnDemandPriceUpdate(options: {
  slug: string;
  title: string;
  volumeNumber?: number | null;
  region?: 'ES' | 'MX' | 'LATAM';
  fallbackSlugs?: string[];
  signal?: AbortSignal;
}): Promise<boolean> {
  if (!isSupabaseConfigured) return false;

  const cleanSlug = getSeriesTitleSlug(options.slug || options.title);
  const cleanTitle = (options.title || '').replace(/\s*\([^)]*\)/g, '').trim() || options.title;
  const vol =
    typeof options.volumeNumber === 'number' && Number.isFinite(options.volumeNumber) && options.volumeNumber >= 0
      ? Math.floor(options.volumeNumber)
      : 1;

  if (!cleanSlug || !cleanTitle || options.signal?.aborted) return false;

  const dedupeKey = `${cleanSlug}::${vol}`;
  const lastAttempt = onDemandSyncLastAttemptAt.get(dedupeKey);
  if (lastAttempt && Date.now() - lastAttempt < ON_DEMAND_SYNC_COOLDOWN_MS) {
    return false;
  }

  const existingPromise = onDemandSyncInFlight.get(dedupeKey);
  if (existingPromise) {
    return existingPromise;
  }

  const syncTask = (async (): Promise<boolean> => {
    onDemandSyncLastAttemptAt.set(dedupeKey, Date.now());
    try {
      const supabase = await getSupabaseClient();
      if (!supabase || options.signal?.aborted) return false;

      let timeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;
      const invokePromise = supabase.functions
        .invoke('update-manga-prices', {
          body: {
            slug: cleanSlug,
            title: cleanTitle,
            volume_number: vol,
            ...(options.region ? { region: options.region } : {}),
          },
        })
        .catch(() => ({ data: null, error: new Error('invoke_failed') }));

      const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) => {
        timeoutId = globalThis.setTimeout(() => {
          resolve({ data: null, error: new Error('timeout') });
        }, ON_DEMAND_TIMEOUT_MS);
      });

      const result = await Promise.race([invokePromise, timeoutPromise]);
      if (timeoutId !== null) {
        globalThis.clearTimeout(timeoutId);
      }

      if (options.signal?.aborted || result.error) {
        return false;
      }

      const payload = result.data as { ok?: boolean; upsertedOffers?: number } | null;
      const updated = Boolean(payload?.ok);
      if (updated) {
        supabasePricesByKey.delete(cleanSlug);
        supabasePricesByKey.delete(`${cleanSlug}-${vol}`);
        supabasePricesBySeriesId.delete(cleanSlug);
        for (const fb of options.fallbackSlugs || []) {
          if (!fb) continue;
          supabasePricesByKey.delete(fb);
          supabasePricesBySeriesId.delete(fb);
        }
      }
      return updated && (payload?.upsertedOffers ?? 0) > 0;
    } catch {
      return false;
    }
  })().finally(() => {
    onDemandSyncInFlight.delete(dedupeKey);
  });

  onDemandSyncInFlight.set(dedupeKey, syncTask);
  return syncTask;
}

/**
 * Precarga en un solo lote Supabase los precios de múltiples mangas visibles simultáneamente.
 */
export async function prefetchMangaPricesBatch(
  keys: string[],
  signal?: AbortSignal
): Promise<void> {
  if (!isSupabaseConfigured || keys.length === 0) return;

  const missingKeys = Array.from(
    new Set(keys.map((k) => (k || '').trim()).filter((k) => k && !isSupabaseBucketFresh(k)))
  );
  if (missingKeys.length === 0) return;

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  for (const key of missingKeys) {
    pendingBatchKeys.add(key);
  }

  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const onAbort = () => {
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    pendingBatchWaiters.push(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    });

    if (!batchFlushTimer) {
      batchFlushTimer = globalThis.setTimeout(() => {
        void flushSupabaseBatch();
      }, SUPABASE_BATCH_WINDOW_MS);
    }
  });
}

function readGooglePriceCache(cacheKey: string): MangaPriceRecord[] | null {
  try {
    const raw = localStorage.getItem(`${GOOGLE_PRICE_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { timestamp?: number; prices?: MangaPriceRecord[] };
    if (!parsed?.timestamp || !Array.isArray(parsed.prices)) return null;
    const ttl = parsed.prices.length > 0 ? GOOGLE_PRICE_TTL_MS : GOOGLE_PRICE_MISS_TTL_MS;
    if (Date.now() - parsed.timestamp < ttl) {
      return parsed.prices;
    }
  } catch {
    // Ignorar errores de almacenamiento
  }
  return null;
}

function writeGooglePriceCache(cacheKey: string, prices: MangaPriceRecord[]): void {
  try {
    localStorage.setItem(
      `${GOOGLE_PRICE_CACHE_PREFIX}${cacheKey}`,
      JSON.stringify({ timestamp: Date.now(), prices })
    );
  } catch {
    // Ignorar errores de cuota
  }
}

async function fetchGoogleBooksPriceFallback(
  mangaKey: string,
  isbn?: string | null,
  fallbackQuery?: string | null,
  signal?: AbortSignal
): Promise<MangaPriceRecord[]> {
  const cleanIsbn = isbn ? isbn.replace(/[^0-9Xx]/g, '') : '';
  const query = cleanIsbn ? `isbn:${cleanIsbn}` : (fallbackQuery || '').trim();
  if (!query) return [];

  const cacheKey = cleanIsbn || query.toLowerCase();
  const cached = readGooglePriceCache(cacheKey);
  if (cached) return cached;

  if (isGoogleBooksRateLimited()) return [];

  const existing = inFlightGooglePrices.get(cacheKey);
  if (existing) return existing;

  const promise = runInPriceQueue(async () => {
    if (isGoogleBooksRateLimited()) return [];

    try {
      const url = buildGoogleBooksVolumesUrl({
        q: query,
        maxResults: '5',
      });
      const res = await fetch(url, { signal });
      if (res.status === 429 || res.status === 403) {
        markGoogleBooksRateLimited();
        return [];
      }
      if (!res.ok) return [];

      const json = (await res.json()) as { items?: Array<any> };
      const items = json?.items || [];
      const results: MangaPriceRecord[] = [];

      for (const item of items) {
        const saleInfo = item?.saleInfo;
        const priceObj = saleInfo?.retailPrice || saleInfo?.listPrice;
        const buyLink = sanitizeHttpUrl(saleInfo?.buyLink || item?.volumeInfo?.infoLink);

        if (
          priceObj &&
          typeof priceObj.amount === 'number' &&
          priceObj.amount > 0 &&
          buyLink
        ) {
          results.push({
            id: `gb-${item.id || mangaKey}`,
            manga_id: mangaKey,
            store_name: 'Google Play Books',
            product_url: buyLink,
            current_price: Number(priceObj.amount.toFixed(2)),
            previous_price: null,
            currency: String(priceObj.currencyCode || 'USD').toUpperCase(),
            in_stock:
              saleInfo?.saleability === 'FOR_SALE' || saleInfo?.saleability === 'FREE',
            last_updated: new Date().toISOString(),
            is_google_fallback: true,
          });
          break;
        }
      }

      writeGooglePriceCache(cacheKey, results);
      return results;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      return [];
    }
  }).finally(() => {
    inFlightGooglePrices.delete(cacheKey);
  });

  inFlightGooglePrices.set(cacheKey, promise);
  return promise;
}

/**
 * Consulta precios reales de `manga_prices` en Supabase agrupando múltiples tarjetas
 * visibles en un único lote `.in('manga_id', ...)`. Si no hay registros en Supabase,
 * hace fallback automático a Google Books API.
 */
export async function fetchLiveMangaPrices(options: {
  keys: string[];
  seriesId?: string | null;
  volumeNumber?: number | null;
  isbn?: string | null;
  fallbackQuery?: string | null;
  skipGoogleFallback?: boolean;
  signal?: AbortSignal;
}): Promise<LivePricesResult> {
  const {
    keys,
    seriesId = null,
    volumeNumber = null,
    isbn = null,
    fallbackQuery = null,
    skipGoogleFallback = false,
    signal,
  } = options;
  const cleanKeys = Array.from(
    new Set(
      [...keys, isbn ? isbn.replace(/[^0-9Xx]/g, '') : '']
        .map((k) => (k || '').trim())
        .filter(Boolean)
    )
  );

  if (isSupabaseConfigured && (cleanKeys.length > 0 || seriesId)) {
    if (seriesId && isSeriesBucketFresh(seriesId)) {
      const seriesRows = supabasePricesBySeriesId.get(seriesId)?.rows || [];
      const matched = resolveVolumePricesFromSeriesRows(seriesRows, cleanKeys, volumeNumber);
      if (matched.length > 0) {
        return { prices: matched, source: 'supabase' };
      }
    } else if (seriesId) {
      const batch = await fetchMangaPricesBySeriesIds([seriesId], signal);
      const matched = resolveVolumePricesFromSeriesRows(batch[seriesId] || [], cleanKeys, volumeNumber);
      if (matched.length > 0) {
        return { prices: matched, source: 'supabase' };
      }
    } else {
      await prefetchMangaPricesBatch(cleanKeys, signal);

      const byRowId = new Map<string, MangaPriceRecord>();
      for (const key of cleanKeys) {
        const bucket = supabasePricesByKey.get(key);
        if (bucket?.rows?.length) {
          for (const row of bucket.rows) {
            byRowId.set(row.id, row);
          }
        }
      }

      if (byRowId.size > 0) {
        const merged = Array.from(byRowId.values()).sort(
          (a, b) => a.current_price - b.current_price
        );
        return { prices: merged, source: 'supabase' };
      }
    }
  }

  if (skipGoogleFallback) {
    return { prices: [], source: 'none' };
  }

  const googleFallback = await fetchGoogleBooksPriceFallback(
    cleanKeys[0] || 'manga',
    isbn,
    fallbackQuery,
    signal
  );

  if (googleFallback.length > 0) {
    return { prices: googleFallback, source: 'google-books-fallback' };
  }

  return { prices: [], source: 'none' };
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

