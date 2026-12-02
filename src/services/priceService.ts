import { isSupabaseConfigured, supabase } from '../lib/supabase.js';
import {
  buildGoogleBooksVolumesUrl,
  isGoogleBooksRateLimited,
  markGoogleBooksRateLimited,
} from '../lib/googleBooks';

export interface MangaPriceRecord {
  id: string;
  manga_id: string;
  series_id?: string | null;
  store_name: string;
  product_url: string;
  current_price: number;
  previous_price: number | null;
  currency: string;
  in_stock: boolean;
  last_updated: string;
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

async function flushSupabaseBatch(): Promise<void> {
  const keysToFetch = Array.from(pendingBatchKeys);
  const waiters = pendingBatchWaiters;
  pendingBatchKeys.clear();
  pendingBatchWaiters = [];
  batchFlushTimer = null;

  if (!isSupabaseConfigured || !supabase || keysToFetch.length === 0) {
    for (const resolve of waiters) resolve();
    return;
  }

  const flushTask = (async () => {
    const now = Date.now();
    try {
      for (let i = 0; i < keysToFetch.length; i += SUPABASE_BATCH_CHUNK_SIZE) {
        const chunk = keysToFetch.slice(i, i + SUPABASE_BATCH_CHUNK_SIZE);
        const { data, error } = await supabase
          .from('manga_prices')
          .select(
            'id, manga_id, store_name, product_url, current_price, previous_price, currency, in_stock, last_updated'
          )
          .in('manga_id', chunk)
          .order('current_price', { ascending: true });

        if (error) continue;

        const grouped = new Map<string, MangaPriceRecord[]>();
        for (const k of chunk) grouped.set(k, []);

        if (Array.isArray(data)) {
          for (const row of data) {
            const safeUrl = sanitizeHttpUrl(row.product_url);
            const currentPrice = Number(row.current_price);
            const prevRaw =
              row.previous_price !== null && row.previous_price !== undefined
                ? Number(row.previous_price)
                : null;
            if (!safeUrl || !Number.isFinite(currentPrice)) continue;

            const record: MangaPriceRecord = {
              id: String(row.id),
              manga_id: String(row.manga_id),
              store_name: String(row.store_name),
              product_url: safeUrl,
              current_price: currentPrice,
              previous_price: prevRaw !== null && Number.isFinite(prevRaw) ? prevRaw : null,
              currency: String(row.currency || 'USD').toUpperCase(),
              in_stock: Boolean(row.in_stock),
              last_updated: String(row.last_updated || new Date().toISOString()),
              is_google_fallback: false,
            };

            const list = grouped.get(record.manga_id) || [];
            list.push(record);
            grouped.set(record.manga_id, list);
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

function deriveSeriesIdFromRow(row: { series_id?: unknown; manga_id?: unknown }): string {
  if (typeof row.series_id === 'string' && row.series_id.trim()) {
    return row.series_id.trim();
  }
  const mid = String(row.manga_id || '').trim();
  if (/^catalog-\d+$/.test(mid)) return mid;
  const stripped = mid.replace(/-\d+$/, '');
  return stripped || mid;
}

function normalizePriceRow(row: Record<string, unknown>): MangaPriceRecord | null {
  const safeUrl = sanitizeHttpUrl(typeof row.product_url === 'string' ? row.product_url : null);
  const currentPrice = Number(row.current_price);
  const prevRaw =
    row.previous_price !== null && row.previous_price !== undefined
      ? Number(row.previous_price)
      : null;
  if (!safeUrl || !Number.isFinite(currentPrice)) return null;

  return {
    id: String(row.id),
    manga_id: String(row.manga_id),
    series_id: deriveSeriesIdFromRow(row),
    store_name: String(row.store_name),
    product_url: safeUrl,
    current_price: currentPrice,
    previous_price: prevRaw !== null && Number.isFinite(prevRaw) ? prevRaw : null,
    currency: String(row.currency || 'USD').toUpperCase(),
    in_stock: Boolean(row.in_stock),
    last_updated: String(row.last_updated || new Date().toISOString()),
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

  if (!isSupabaseConfigured || !supabase || missingIds.length === 0) {
    return result;
  }

  const batchSignature = [...missingIds].sort().join('|');
  let batchPromise = inFlightSeriesBatches.get(batchSignature);

  if (!batchPromise) {
    batchPromise = (async () => {
      try {
        let rows: Array<Record<string, unknown>> = [];

        const rpcRes = await supabase.rpc('get_manga_prices_by_series_ids', {
          p_series_ids: missingIds,
        });

        if (!rpcRes.error && Array.isArray(rpcRes.data)) {
          rows = rpcRes.data as Array<Record<string, unknown>>;
        } else {
          const safeFilters = missingIds
            .map((sid) => sid.replace(/[^a-zA-Z0-9_-]/g, ''))
            .filter(Boolean);

          if (safeFilters.length > 0) {
            const orClause = safeFilters
              .flatMap((sid) => [`manga_id.eq.${sid}`, `manga_id.like.${sid}-%`])
              .join(',');
            const fallbackRes = await supabase
              .from('manga_prices')
              .select(
                'id, manga_id, store_name, product_url, current_price, previous_price, currency, in_stock, last_updated'
              )
              .or(orClause)
              .order('current_price', { ascending: true });

            if (!fallbackRes.error && Array.isArray(fallbackRes.data)) {
              rows = fallbackRes.data as Array<Record<string, unknown>>;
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
    const bySuffix = seriesRows.filter(
      (row) => row.manga_id.endsWith(suffix) || (volumeNumber === 1 && /^catalog-\d+$/.test(row.manga_id))
    );
    if (bySuffix.length > 0) {
      return [...bySuffix].sort((a, b) => a.current_price - b.current_price);
    }
  }
  return [];
}

/**
 * Precarga en un solo lote Supabase los precios de múltiples mangas visibles simultáneamente.
 */
export async function prefetchMangaPricesBatch(
  keys: string[],
  signal?: AbortSignal
): Promise<void> {
  if (!isSupabaseConfigured || !supabase || keys.length === 0) return;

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
  signal?: AbortSignal;
}): Promise<LivePricesResult> {
  const {
    keys,
    seriesId = null,
    volumeNumber = null,
    isbn = null,
    fallbackQuery = null,
    signal,
  } = options;
  const cleanKeys = Array.from(
    new Set(
      [...keys, isbn ? isbn.replace(/[^0-9Xx]/g, '') : '']
        .map((k) => (k || '').trim())
        .filter(Boolean)
    )
  );

  if (isSupabaseConfigured && supabase && (cleanKeys.length > 0 || seriesId)) {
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
  store: string;
  buyUrl: string;
  shippingNote: string;
  isPrimary?: boolean;
}

/**
 * Genera enlaces directos de búsqueda/compra por tienda y región para un tomo específico.
 */
export function buildVolumePurchaseLinks(
  seriesTitle: string,
  volumeNumber: number | null,
  region: 'ES' | 'MX' | 'LATAM'
): VolumePurchaseLink[] {
  const cleanTitle = seriesTitle.replace(/\([^)]*\)/g, '').replace(/×/g, 'x').trim();
  const volTerm = volumeNumber !== null ? ` Vol ${volumeNumber}` : '';
  const queryEs = encodeURIComponent(`${cleanTitle}${volumeNumber !== null ? ` Tomo ${volumeNumber}` : ''} manga`);
  const queryVol = encodeURIComponent(`${cleanTitle}${volTerm} manga`);

  if (region === 'ES') {
    return [
      {
        store: 'Amazon ES',
        buyUrl: `https://www.amazon.es/s?k=${queryVol}&i=stripbooks`,
        shippingNote: 'Envío Prime o gratuito en pedidos elegibles',
        isPrimary: true,
      },
      {
        store: 'Casa del Libro',
        buyUrl: `https://www.casadellibro.com/busqueda-libros?busqueda=${queryEs}`,
        shippingNote: 'Envío nacional o recogida en librería',
      },
      {
        store: 'Norma Comics',
        buyUrl: `https://www.normacomics.com/catalogsearch/result/?q=${queryEs}`,
        shippingNote: 'Tienda especializada en manga en España',
      },
      {
        store: 'Fnac España',
        buyUrl: `https://www.fnac.es/SearchResult/ResultList.aspx?Search=${queryEs}`,
        shippingNote: 'Envío a domicilio o recogida en tienda',
      },
      {
        store: 'Panini España',
        buyUrl: `https://www.panini.es/shp_esp_es/catalogsearch/result/?q=${queryEs}`,
        shippingNote: 'Tienda oficial editorial Panini',
      },
    ];
  }

  if (region === 'MX') {
    return [
      {
        store: 'Amazon MX',
        buyUrl: `https://www.amazon.com.mx/s?k=${queryVol}&i=stripbooks`,
        shippingNote: 'Envío nacional en México con Prime',
        isPrimary: true,
      },
      {
        store: 'Panini México',
        buyUrl: `https://tiendapanini.com.mx/catalogsearch/result/?q=${queryEs}`,
        shippingNote: 'Editorial oficial Panini México',
      },
      {
        store: 'Buscalibre MX',
        buyUrl: `https://www.buscalibre.com.mx/libros/search?q=${queryEs}`,
        shippingNote: 'Envío asegurado en México',
      },
      {
        store: 'Mercado Libre MX',
        buyUrl: `https://listado.mercadolibre.com.mx/${encodeURIComponent(`${cleanTitle}${volumeNumber !== null ? ` tomo ${volumeNumber}` : ''} manga`)}`,
        shippingNote: 'Vendedores verificados y envío Full',
      },
    ];
  }

  return [
    {
      store: 'Buscalibre',
      buyUrl: `https://www.buscalibre.com/libros/search?q=${queryEs}`,
      shippingNote: 'Envío internacional con seguimiento a Latinoamérica',
      isPrimary: true,
    },
    {
      store: 'Amazon Global',
      buyUrl: `https://www.amazon.com/s?k=${queryVol}`,
      shippingNote: 'Importación internacional directa',
    },
    {
      store: 'Mercado Libre',
      buyUrl: `https://listado.mercadolibre.com.ar/${encodeURIComponent(`${cleanTitle}${volumeNumber !== null ? ` tomo ${volumeNumber}` : ''} manga`)}`,
      shippingNote: 'Disponibilidad regional en Latinoamérica',
    },
  ];
}

