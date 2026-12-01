import { isSupabaseConfigured, supabase } from '../lib/supabase.js';

export interface MangaPriceRecord {
  id: string;
  manga_id: string;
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

const GOOGLE_PRICE_CACHE_PREFIX = 'tenkai_gb_price_v1:';
const GOOGLE_PRICE_TTL_MS = 60 * 60 * 1000; // 60 minutos
const MAX_GOOGLE_PRICE_CONCURRENCY = 2;

let activePriceRequests = 0;
const priceQueue: Array<() => void> = [];
const inFlightGooglePrices = new Map<string, Promise<MangaPriceRecord[]>>();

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

function readGooglePriceCache(cacheKey: string): MangaPriceRecord[] | null {
  try {
    const raw = localStorage.getItem(`${GOOGLE_PRICE_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { timestamp?: number; prices?: MangaPriceRecord[] };
    if (
      parsed?.timestamp &&
      Date.now() - parsed.timestamp < GOOGLE_PRICE_TTL_MS &&
      Array.isArray(parsed.prices)
    ) {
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

  const existing = inFlightGooglePrices.get(cacheKey);
  if (existing) return existing;

  const promise = runInPriceQueue(async () => {
    try {
      const params = new URLSearchParams({
        q: query,
        maxResults: '5',
      });
      const apiKey =
        typeof import.meta !== 'undefined' &&
        (import.meta as unknown as { env?: Record<string, string | undefined> }).env
          ?.VITE_GOOGLE_BOOKS_API_KEY;
      if (apiKey) params.set('key', apiKey);

      const url = `https://www.googleapis.com/books/v1/volumes?${params.toString()}`;
      const res = await fetch(url, { signal });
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

      if (results.length > 0) {
        writeGooglePriceCache(cacheKey, results);
      }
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
 * Consulta precios reales de `manga_prices` en Supabase ordenados de menor a mayor precio.
 * Si no hay precios registrados todavía para ese tomo, hace fallback automático a Google Books API.
 */
export async function fetchLiveMangaPrices(options: {
  keys: string[];
  isbn?: string | null;
  fallbackQuery?: string | null;
  signal?: AbortSignal;
}): Promise<LivePricesResult> {
  const { keys, isbn = null, fallbackQuery = null, signal } = options;
  const cleanKeys = Array.from(
    new Set(
      [...keys, isbn ? isbn.replace(/[^0-9Xx]/g, '') : '']
        .map((k) => (k || '').trim())
        .filter(Boolean)
    )
  );

  if (isSupabaseConfigured && supabase && cleanKeys.length > 0) {
    try {
      const { data, error } = await supabase
        .from('manga_prices')
        .select(
          'id, manga_id, store_name, product_url, current_price, previous_price, currency, in_stock, last_updated'
        )
        .in('manga_id', cleanKeys)
        .order('current_price', { ascending: true });

      if (!error && Array.isArray(data) && data.length > 0) {
        const sanitized = data
          .map((row): MangaPriceRecord | null => {
            const safeUrl = sanitizeHttpUrl(row.product_url);
            const currentPrice = Number(row.current_price);
            const prevRaw =
              row.previous_price !== null && row.previous_price !== undefined
                ? Number(row.previous_price)
                : null;
            if (!safeUrl || !Number.isFinite(currentPrice)) return null;

            return {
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
          })
          .filter((r): r is MangaPriceRecord => Boolean(r))
          .sort((a, b) => a.current_price - b.current_price);

        if (sanitized.length > 0) {
          return { prices: sanitized, source: 'supabase' };
        }
      }
    } catch {
      // Fallback limpio a Google Books si la tabla aún no existe o hay fallo de red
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

