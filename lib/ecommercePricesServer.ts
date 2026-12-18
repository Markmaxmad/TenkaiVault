import crypto from 'crypto';
import fs from 'fs';
import fsPromises from 'fs/promises';
import path from 'path';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { resolveMangaIsbn13 } from './isbnResolverServer.ts';

export type EcommerceRegionCode = 'ES' | 'MX' | 'LATAM';

export interface EcommercePriceRecord {
  id: string;
  series_id: string;
  series_title: string;
  volume: number | null;
  isbn13: string;
  store_id: string;
  store_name: string;
  medium: 'physical';
  region: EcommerceRegionCode;
  price: number;
  currency: string;
  shipping_cost: number | null;
  in_stock: boolean | null;
  product_url: string;
  verified_at: string;
  updated_by: string;
  previous_price: number | null;
  is_google_fallback: false;
}

export interface StoreFetchStatus {
  storeId: string;
  storeName: string;
  status: 'ok' | 'not_found' | 'credentials_required' | 'not_applicable' | 'error';
  source: 'mercadolibre-api' | 'buscalibre-scraper' | 'amazon-paapi5' | 'amazon-creators-api';
  message?: string;
}

export interface EcommerceIsbnPricesResponse {
  ok: boolean;
  isbn13: string | null;
  isbnSource: string;
  seriesId: string;
  seriesTitle: string;
  volume: number | null;
  region: EcommerceRegionCode;
  prices: EcommercePriceRecord[];
  storeStatuses: StoreFetchStatus[];
  checkedAt: string;
  cached: boolean;
  error?: string;
}

interface CachedEcommerceBucket {
  payload: EcommerceIsbnPricesResponse;
  expiresAt: number;
  savedAt: number;
}

const ECOMMERCE_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas en memoria y JSON local
const MAX_ECOMMERCE_CACHE_ENTRIES = 1500;
const DISK_CACHE_DIR = path.resolve(process.cwd(), 'data');
const DISK_CACHE_FILE = path.join(DISK_CACHE_DIR, 'ecommerce-isbn-prices-cache.json');

const MEMORY_CACHE = new Map<string, CachedEcommerceBucket>();
const IN_FLIGHT = new Map<string, Promise<{ status: number; body: EcommerceIsbnPricesResponse }>>();

let diskHydrated = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushChain: Promise<void> = Promise.resolve();

function sanitizeEnvSecret(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/^['"]+|['"]+$/g, '').trim();
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  if (
    lower === 'undefined' ||
    lower === 'null' ||
    lower.startsWith('your_') ||
    lower.startsWith('my_') ||
    lower.includes('tu_') ||
    lower.includes('placeholder')
  ) {
    return '';
  }
  return cleaned;
}

function hydrateDiskCacheOnce(): void {
  if (diskHydrated) return;
  diskHydrated = true;
  try {
    if (!fs.existsSync(DISK_CACHE_FILE)) return;
    const raw = fs.readFileSync(DISK_CACHE_FILE, 'utf8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw) as { entries?: Record<string, CachedEcommerceBucket> };
    const entries = parsed?.entries;
    if (!entries || typeof entries !== 'object') return;
    for (const [key, bucket] of Object.entries(entries)) {
      if (
        bucket &&
        bucket.payload &&
        Array.isArray(bucket.payload.prices) &&
        typeof bucket.expiresAt === 'number'
      ) {
        MEMORY_CACHE.set(key, bucket);
      }
    }
  } catch {
    // Continuar con caché limpia
  }
}

async function flushDiskCacheNow(): Promise<void> {
  try {
    await fsPromises.mkdir(DISK_CACHE_DIR, { recursive: true });
    const entries: Record<string, CachedEcommerceBucket> = {};
    for (const [k, v] of MEMORY_CACHE.entries()) {
      entries[k] = v;
    }
    const tmpPath = `${DISK_CACHE_FILE}.tmp`;
    await fsPromises.writeFile(tmpPath, JSON.stringify({ version: 1, entries }), 'utf8');
    await fsPromises.rename(tmpPath, DISK_CACHE_FILE);
  } catch {
    // Ignorar errores de escritura en disco no críticos
  }
}

function writeCache(key: string, payload: EcommerceIsbnPricesResponse): void {
  hydrateDiskCacheOnce();
  const now = Date.now();
  if (MEMORY_CACHE.has(key)) {
    MEMORY_CACHE.delete(key);
  } else if (MEMORY_CACHE.size >= MAX_ECOMMERCE_CACHE_ENTRIES) {
    const oldest = MEMORY_CACHE.keys().next().value;
    if (oldest) MEMORY_CACHE.delete(oldest);
  }
  MEMORY_CACHE.set(key, {
    payload,
    expiresAt: now + ECOMMERCE_CACHE_TTL_MS,
    savedAt: now,
  });

  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushChain = flushChain.then(() => flushDiskCacheNow());
    }, 150);
  }
}

function sanitizeAllowedStoreUrl(rawUrl: unknown, allowedRootDomains: string[]): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    const matchesAllowed = allowedRootDomains.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
    return matchesAllowed ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function normalizeMatchText(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRegionalPriceText(rawText: string): number | null {
  if (!rawText) return null;
  const cleaned = rawText.replace(/[^\d.,]/g, '').trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  // Formato europeo/latam con decimales por coma: 1.299,50 o 9,95
  if (/,\d{1,2}$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/\.\d{3}$/.test(cleaned) && !cleaned.includes(',')) {
    // Separador de miles sin decimales: $12.990
    normalized = cleaned.replace(/\./g, '');
  } else if (/,\d{3}$/.test(cleaned) && !cleaned.includes('.')) {
    // Separador de miles con coma: $1,250
    normalized = cleaned.replace(/,/g, '');
  } else {
    normalized = cleaned.replace(/,(?=\d{3}\b)/g, '');
  }

  const num = Number(normalized);
  return Number.isFinite(num) && num > 0 && num < 500000 ? Number(num.toFixed(2)) : null;
}

const BULK_LOT_REGEX =
  /\b(?:lote|coleccion completa|colección completa|paquete|set\s+de|tomos\s+del|\d+\s+tomos|box\s*set|cofre)\b/i;

// ============================================================================
// 1. MERCADO LIBRE — API Pública por ISBN-13
// ============================================================================

const MERCADOLIBRE_SITE_BY_REGION: Record<
  EcommerceRegionCode,
  { siteId: string; defaultCurrency: string; allowedDomains: string[] } | null
> = {
  MX: {
    siteId: 'MLM',
    defaultCurrency: 'MXN',
    allowedDomains: ['mercadolibre.com.mx', 'mercadolibre.com'],
  },
  LATAM: {
    siteId: 'MLA',
    defaultCurrency: 'ARS',
    allowedDomains: [
      'mercadolibre.com.ar',
      'mercadolibre.cl',
      'mercadolibre.com.co',
      'mercadolibre.com.pe',
      'mercadolibre.com',
    ],
  },
  ES: null,
};

export async function fetchMercadoLibreByIsbn(options: {
  isbn13: string;
  region: EcommerceRegionCode;
  seriesId: string;
  seriesTitle: string;
  volume: number | null;
}): Promise<{ record: EcommercePriceRecord | null; status: StoreFetchStatus }> {
  const siteCfg = MERCADOLIBRE_SITE_BY_REGION[options.region];
  if (!siteCfg) {
    return {
      record: null,
      status: {
        storeId: 'mercado-libre',
        storeName: 'Mercado Libre',
        status: 'not_applicable',
        source: 'mercadolibre-api',
        message: 'Mercado Libre no opera en región ES.',
      },
    };
  }

  const optionalToken = sanitizeEnvSecret(process.env.MERCADOLIBRE_ACCESS_TOKEN);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'TenkaiVault/1.0',
  };
  if (optionalToken) {
    headers.Authorization = `Bearer ${optionalToken}`;
  }

  try {
    const res = await axios.get(
      `https://api.mercadolibre.com/sites/${siteCfg.siteId}/search`,
      {
        params: {
          q: options.isbn13,
          limit: 12,
        },
        headers,
        timeout: 6000,
      }
    );

    const results = Array.isArray(res.data?.results) ? res.data.results : [];
    const normTitleWords = normalizeMatchText(options.seriesTitle)
      .split(' ')
      .filter((w) => w.length >= 3);

    const candidates: Array<{
      item: any;
      score: number;
      price: number;
      permalink: string;
    }> = [];

    for (const item of results) {
      const price = typeof item?.price === 'number' ? item.price : Number(item?.price);
      if (!Number.isFinite(price) || price <= 0) continue;

      const safePermalink = sanitizeAllowedStoreUrl(item?.permalink, siteCfg.allowedDomains);
      if (!safePermalink) continue;

      const title = String(item?.title || '');
      if (BULK_LOT_REGEX.test(title) && !BULK_LOT_REGEX.test(options.seriesTitle)) {
        continue;
      }

      const attrs = Array.isArray(item?.attributes) ? item.attributes : [];
      const hasExactIsbnAttr = attrs.some((attr: any) => {
        const attrId = String(attr?.id || '').toUpperCase();
        const val = String(attr?.value_name || '').replace(/[^0-9]/g, '');
        return (
          (attrId === 'ISBN' || attrId === 'GTIN' || attrId === 'EAN' || attrId === 'ALPHANUMERIC_ISBN') &&
          val === options.isbn13
        );
      });

      const normItemTitle = normalizeMatchText(title);
      const titleContainsIsbn = title.replace(/[^0-9]/g, '').includes(options.isbn13);
      const titleMatchesSeries =
        normTitleWords.length > 0 && normTitleWords.every((w) => normItemTitle.includes(w));

      if (!hasExactIsbnAttr && !titleContainsIsbn && !titleMatchesSeries) {
        continue;
      }

      const isNewCondition = String(item?.condition || '').toLowerCase() === 'new';
      const score =
        (hasExactIsbnAttr ? 100 : 0) +
        (titleContainsIsbn ? 60 : 0) +
        (titleMatchesSeries ? 30 : 0) +
        (isNewCondition ? 15 : 0);
      candidates.push({
        item,
        score,
        price: Number(price.toFixed(2)),
        permalink: safePermalink,
      });
    }

    if (candidates.length === 0) {
      return {
        record: null,
        status: {
          storeId: 'mercado-libre',
          storeName: 'Mercado Libre',
          status: 'not_found',
          source: 'mercadolibre-api',
          message: `Sin publicaciones exactas para ISBN ${options.isbn13}.`,
        },
      };
    }

    candidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.price - b.price;
    });

    const winner = candidates[0];
    const currency =
      typeof winner.item?.currency_id === 'string' && winner.item.currency_id.trim()
        ? winner.item.currency_id.trim().toUpperCase()
        : siteCfg.defaultCurrency;
    const freeShipping = Boolean(winner.item?.shipping?.free_shipping);
    const availableQty = Number(winner.item?.available_quantity);

    const record: EcommercePriceRecord = {
      id: `ml-${options.seriesId}-${options.volume ?? 'serie'}-${options.region}`,
      series_id: options.seriesId,
      series_title: options.seriesTitle,
      volume: options.volume,
      isbn13: options.isbn13,
      store_id: 'mercado-libre',
      store_name: 'Mercado Libre',
      medium: 'physical',
      region: options.region,
      price: winner.price,
      currency,
      shipping_cost: freeShipping ? 0 : null,
      in_stock: Number.isFinite(availableQty) ? availableQty > 0 : true,
      product_url: winner.permalink,
      verified_at: new Date().toISOString(),
      updated_by: 'mercadolibre-api',
      previous_price: null,
      is_google_fallback: false,
    };

    return {
      record,
      status: {
        storeId: 'mercado-libre',
        storeName: 'Mercado Libre',
        status: 'ok',
        source: 'mercadolibre-api',
      },
    };
  } catch (err) {
    const statusCode = axios.isAxiosError(err) ? err.response?.status : undefined;
    return {
      record: null,
      status: {
        storeId: 'mercado-libre',
        storeName: 'Mercado Libre',
        status: 'error',
        source: 'mercadolibre-api',
        message: statusCode
          ? `Mercado Libre API devolvió HTTP ${statusCode}.`
          : 'No se pudo consultar la API de Mercado Libre.',
      },
    };
  }
}

// ============================================================================
// 2. BUSCALIBRE — Web Scraping con Axios + Cheerio por ISBN-13
// ============================================================================

const BUSCALIBRE_BY_REGION: Record<
  EcommerceRegionCode,
  {
    baseUrl: string;
    storeId: string;
    storeName: string;
    defaultCurrency: string;
    allowedDomains: string[];
  }
> = {
  MX: {
    baseUrl: 'https://www.buscalibre.com.mx',
    storeId: 'buscalibre-mx',
    storeName: 'Buscalibre MX',
    defaultCurrency: 'MXN',
    allowedDomains: ['buscalibre.com.mx', 'buscalibre.com'],
  },
  ES: {
    baseUrl: 'https://www.buscalibre.es',
    storeId: 'buscalibre',
    storeName: 'Buscalibre',
    defaultCurrency: 'EUR',
    allowedDomains: ['buscalibre.es', 'buscalibre.com'],
  },
  LATAM: {
    baseUrl: 'https://www.buscalibre.com',
    storeId: 'buscalibre',
    storeName: 'Buscalibre',
    defaultCurrency: 'USD',
    allowedDomains: [
      'buscalibre.com',
      'buscalibre.cl',
      'buscalibre.com.co',
      'buscalibre.com.ar',
      'buscalibre.pe',
    ],
  },
};

function resolveAbsoluteStoreUrl(
  href: string | undefined,
  baseUrl: string,
  allowedDomains: string[]
): string | null {
  if (!href || typeof href !== 'string') return null;
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.toLowerCase().startsWith('javascript:')) {
    return null;
  }
  try {
    const abs = new URL(trimmed, baseUrl);
    if (abs.pathname.includes('/libros/search')) return null;
    return sanitizeAllowedStoreUrl(abs.toString(), allowedDomains);
  } catch {
    return null;
  }
}

function extractBuscalibreJsonLdProduct(
  $: cheerio.CheerioAPI,
  isbn13: string,
  baseUrl: string,
  allowedDomains: string[]
): { price: number; url: string; currency?: string; inStock?: boolean } | null {
  const scripts = $('script[type="application/ld+json"]');
  for (let i = 0; i < scripts.length; i += 1) {
    const rawJson = $(scripts[i]).text().trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson);
      const nodes = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        // Caso 1: Página de producto directo (Book / Product)
        if (node['@type'] === 'Product' || node['@type'] === 'Book') {
          const nodeIsbn = String(node.isbn || node.gtin13 || '').replace(/[^0-9]/g, '');
          if (nodeIsbn && nodeIsbn !== isbn13) continue;
          const offers = Array.isArray(node.offers) ? node.offers[0] : node.offers;
          const price = parseRegionalPriceText(String(offers?.price ?? ''));
          const safeUrl = resolveAbsoluteStoreUrl(
            offers?.url || node.url,
            baseUrl,
            allowedDomains
          );
          if (price && safeUrl) {
            return {
              price,
              url: safeUrl,
              currency: typeof offers?.priceCurrency === 'string' ? offers.priceCurrency : undefined,
              inStock:
                typeof offers?.availability === 'string'
                  ? !offers.availability.toLowerCase().includes('outofstock')
                  : true,
            };
          }
        }
        // Caso 2: ItemList en resultados de búsqueda
        if (node['@type'] === 'ItemList' && Array.isArray(node.itemListElement)) {
          for (const el of node.itemListElement) {
            const item = el?.item || el;
            const itemIsbn = String(item?.isbn || item?.gtin13 || '').replace(/[^0-9]/g, '');
            const safeUrl = resolveAbsoluteStoreUrl(item?.url, baseUrl, allowedDomains);
            const offers = Array.isArray(item?.offers) ? item.offers[0] : item?.offers;
            const price = parseRegionalPriceText(String(offers?.price ?? ''));
            if ((!itemIsbn || itemIsbn === isbn13) && safeUrl && price) {
              return {
                price,
                url: safeUrl,
                currency: typeof offers?.priceCurrency === 'string' ? offers.priceCurrency : undefined,
                inStock: true,
              };
            }
          }
        }
      }
    } catch {
      // Ignorar bloques JSON-LD malformados
    }
  }
  return null;
}

export async function fetchBuscalibreByIsbn(options: {
  isbn13: string;
  region: EcommerceRegionCode;
  seriesId: string;
  seriesTitle: string;
  volume: number | null;
}): Promise<{ record: EcommercePriceRecord | null; status: StoreFetchStatus }> {
  const cfg = BUSCALIBRE_BY_REGION[options.region];
  const searchUrl = `${cfg.baseUrl}/libros/search?q=${encodeURIComponent(options.isbn13)}`;

  try {
    const res = await axios.get<string>(searchUrl, {
      timeout: 7000,
      maxRedirects: 5,
      responseType: 'text',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'es-MX,es;q=0.9,en;q=0.8',
      },
    });

    const html = typeof res.data === 'string' ? res.data : '';
    if (!html) {
      return {
        record: null,
        status: {
          storeId: cfg.storeId,
          storeName: cfg.storeName,
          status: 'error',
          source: 'buscalibre-scraper',
          message: 'Respuesta HTML vacía de Buscalibre.',
        },
      };
    }

    const $ = cheerio.load(html);
    const finalResolvedUrl =
      (res.request as { res?: { responseUrl?: string } } | undefined)?.res?.responseUrl ||
      searchUrl;

    let matchedPrice: number | null = null;
    let matchedUrl: string | null = null;
    let matchedCurrency = cfg.defaultCurrency;
    let matchedInStock = true;

    // 1. Intentar JSON-LD estructurado (más confiable)
    const ldHit = extractBuscalibreJsonLdProduct($, options.isbn13, cfg.baseUrl, cfg.allowedDomains);
    if (ldHit) {
      matchedPrice = ldHit.price;
      matchedUrl = ldHit.url;
      if (ldHit.currency) matchedCurrency = ldHit.currency.toUpperCase();
      if (typeof ldHit.inStock === 'boolean') matchedInStock = ldHit.inStock;
    }

    // 2. Si redirigió directamente a ficha del libro (/libro-... o /p/)
    if (!matchedPrice || !matchedUrl) {
      const isDirectProductPage =
        finalResolvedUrl.includes('/libro-') || finalResolvedUrl.includes('/p/');
      if (isDirectProductPage) {
        const directSafeUrl = sanitizeAllowedStoreUrl(finalResolvedUrl, cfg.allowedDomains);
        const rawMetaPrice =
          $('meta[property="product:price:amount"]').attr('content') ||
          $('[itemprop="price"]').attr('content') ||
          $('.precioAhora, .precio-ahora, #precio, .price-now').first().text();
        const parsedDirectPrice = parseRegionalPriceText(rawMetaPrice || '');
        const pageDigits = $('body').text().replace(/[^0-9]/g, '');
        if (directSafeUrl && parsedDirectPrice && pageDigits.includes(options.isbn13)) {
          matchedPrice = parsedDirectPrice;
          matchedUrl = directSafeUrl;
        }
      }
    }

    // 3. Buscar tarjetas de producto en resultados de búsqueda
    if (!matchedPrice || !matchedUrl) {
      const cards = $('.box-producto, [data-id_producto], .producto, li.product');
      for (let i = 0; i < cards.length; i += 1) {
        const card = $(cards[i]);
        const cardIsbnAttr = String(
          card.attr('data-isbn') || card.find('[data-isbn]').attr('data-isbn') || ''
        ).replace(/[^0-9]/g, '');
        const cardHref =
          (card.is('a') ? card.attr('href') : undefined) ||
          card.find('a[href*="/libro-"]').first().attr('href') ||
          card.find('a[href*="/p/"]').first().attr('href') ||
          card.find('a.titulo, a.title, h3 a').first().attr('href');
        const safeCardUrl = resolveAbsoluteStoreUrl(cardHref, cfg.baseUrl, cfg.allowedDomains);
        if (!safeCardUrl) continue;

        const urlOrTextHasIsbn =
          cardIsbnAttr === options.isbn13 ||
          safeCardUrl.replace(/[^0-9]/g, '').includes(options.isbn13) ||
          card.text().replace(/[^0-9]/g, '').includes(options.isbn13);

        // Si Buscalibre solo devolvió 1 tarjeta o la tarjeta coincide con el ISBN-13
        if (!urlOrTextHasIsbn && cards.length > 1) continue;

        const priceText =
          card.find('.precio-ahora, .precioAhora, .price-now, [itemprop="price"]').first().text() ||
          card.find('.precio, .price').first().text();
        const cardPrice = parseRegionalPriceText(priceText);
        if (!cardPrice) continue;

        matchedPrice = cardPrice;
        matchedUrl = safeCardUrl;
        break;
      }
    }

    if (!matchedPrice || !matchedUrl) {
      return {
        record: null,
        status: {
          storeId: cfg.storeId,
          storeName: cfg.storeName,
          status: 'not_found',
          source: 'buscalibre-scraper',
          message: `Sin coincidencia exacta para ISBN ${options.isbn13} en Buscalibre.`,
        },
      };
    }

    const record: EcommercePriceRecord = {
      id: `bl-${options.seriesId}-${options.volume ?? 'serie'}-${options.region}`,
      series_id: options.seriesId,
      series_title: options.seriesTitle,
      volume: options.volume,
      isbn13: options.isbn13,
      store_id: cfg.storeId,
      store_name: cfg.storeName,
      medium: 'physical',
      region: options.region,
      price: matchedPrice,
      currency: matchedCurrency,
      shipping_cost: null,
      in_stock: matchedInStock,
      product_url: matchedUrl,
      verified_at: new Date().toISOString(),
      updated_by: 'buscalibre-scraper',
      previous_price: null,
      is_google_fallback: false,
    };

    return {
      record,
      status: {
        storeId: cfg.storeId,
        storeName: cfg.storeName,
        status: 'ok',
        source: 'buscalibre-scraper',
      },
    };
  } catch (err) {
    const statusCode = axios.isAxiosError(err) ? err.response?.status : undefined;
    return {
      record: null,
      status: {
        storeId: cfg.storeId,
        storeName: cfg.storeName,
        status: 'error',
        source: 'buscalibre-scraper',
        message: statusCode
          ? `Buscalibre respondió HTTP ${statusCode} (posible protección antibot).`
          : 'No se pudo consultar Buscalibre en este momento.',
      },
    };
  }
}

// ============================================================================
// 3. AMAZON — Product Advertising API 5.0 (PA-API 5.0) con firma AWS SigV4
// ============================================================================

const AMAZON_MARKETPLACE_BY_REGION: Record<
  EcommerceRegionCode,
  {
    host: string;
    awsRegion: string;
    marketplace: string;
    storeId: string;
    storeName: string;
    defaultCurrency: string;
    allowedDomains: string[];
  }
> = {
  ES: {
    host: 'webservices.amazon.es',
    awsRegion: 'eu-west-1',
    marketplace: 'www.amazon.es',
    storeId: 'amazon-es',
    storeName: 'Amazon ES',
    defaultCurrency: 'EUR',
    allowedDomains: ['amazon.es'],
  },
  MX: {
    host: 'webservices.amazon.com.mx',
    awsRegion: 'us-east-1',
    marketplace: 'www.amazon.com.mx',
    storeId: 'amazon-mx',
    storeName: 'Amazon MX',
    defaultCurrency: 'MXN',
    allowedDomains: ['amazon.com.mx'],
  },
  LATAM: {
    host: 'webservices.amazon.com',
    awsRegion: 'us-east-1',
    marketplace: 'www.amazon.com',
    storeId: 'amazon-global',
    storeName: 'Amazon Global',
    defaultCurrency: 'USD',
    allowedDomains: ['amazon.com'],
  },
};

function sha256Hex(payload: string): string {
  return crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function signAwsV4PaApiRequest(params: {
  accessKey: string;
  secretKey: string;
  host: string;
  awsRegion: string;
  target: string;
  path: string;
  body: string;
}): Record<string, string> {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const service = 'ProductAdvertisingAPI';
  const contentType = 'application/json; charset=utf-8';
  const contentEncoding = 'amz-1.0';

  const canonicalHeaders =
    `content-encoding:${contentEncoding}\n` +
    `content-type:${contentType}\n` +
    `host:${params.host}\n` +
    `x-amz-date:${amzDate}\n` +
    `x-amz-target:${params.target}\n`;

  const signedHeaders = 'content-encoding;content-type;host;x-amz-date;x-amz-target';
  const payloadHash = sha256Hex(params.body);

  const canonicalRequest = [
    'POST',
    params.path,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${params.awsRegion}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.awsRegion);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign).toString('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${params.accessKey}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    Authorization: authorization,
    'Content-Encoding': contentEncoding,
    'Content-Type': contentType,
    Host: params.host,
    'X-Amz-Date': amzDate,
    'X-Amz-Target': params.target,
  };
}

let cachedServerCreatorsToken: { token: string; expiresAt: number; endpoint: string } | null =
  null;

function resolveServerCreatorsTokenEndpoint(region: EcommerceRegionCode): string {
  const versionOverride = sanitizeEnvSecret(process.env.AMAZON_CREATORS_CREDENTIAL_VERSION).toLowerCase();
  if (versionOverride === 'v3.2' || versionOverride === 'eu') {
    return 'https://api.amazon.co.uk/auth/o2/token';
  }
  if (versionOverride === 'v3.3' || versionOverride === 'fe' || versionOverride === 'jp') {
    return 'https://api.amazon.co.jp/auth/o2/token';
  }
  if (region === 'ES') {
    return 'https://api.amazon.co.uk/auth/o2/token';
  }
  return 'https://api.amazon.com/auth/o2/token';
}

async function fetchAmazonCreatorsByIsbn(options: {
  isbn13: string;
  region: EcommerceRegionCode;
  seriesId: string;
  seriesTitle: string;
  volume: number | null;
  credentialId: string;
  credentialSecret: string;
  partnerTag: string;
}): Promise<{ record: EcommercePriceRecord | null; status: StoreFetchStatus }> {
  const cfg = AMAZON_MARKETPLACE_BY_REGION[options.region];
  const tokenEndpoint = resolveServerCreatorsTokenEndpoint(options.region);

  try {
    let token =
      cachedServerCreatorsToken &&
      cachedServerCreatorsToken.endpoint === tokenEndpoint &&
      Date.now() < cachedServerCreatorsToken.expiresAt - 60_000
        ? cachedServerCreatorsToken.token
        : '';

    if (!token) {
      const tokenRes = await axios.post<{ access_token?: string; expires_in?: number }>(
        tokenEndpoint,
        {
          grant_type: 'client_credentials',
          client_id: options.credentialId,
          client_secret: options.credentialSecret,
          scope: 'creatorsapi::default',
        },
        {
          headers: { 'Content-Type': 'application/json' },
          timeout: 6500,
        }
      );
      token = String(tokenRes.data?.access_token || '').trim();
      if (!token) throw new Error('Token vacío de Amazon Creators API');
      const ttlMs = (Number(tokenRes.data?.expires_in) || 3600) * 1000;
      cachedServerCreatorsToken = { token, expiresAt: Date.now() + ttlMs, endpoint: tokenEndpoint };
    }

    const res = await axios.post(
      'https://creatorsapi.amazon/catalog/v1/searchitems',
      {
        keywords: options.isbn13,
        searchIndex: 'Books',
        itemCount: 3,
        partnerTag: options.partnerTag,
        partnerType: 'Associates',
        resources: [
          'itemInfo.title',
          'itemInfo.externalIds',
          'offersV2.listings.price',
          'offersV2.listings.availability',
        ],
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'x-marketplace': cfg.marketplace,
        },
        timeout: 6500,
      }
    );

    const items = Array.isArray(res.data?.itemsResult?.items) ? res.data.itemsResult.items : [];
    for (const item of items) {
      const extIds = item?.itemInfo?.externalIds;
      const isbnVals: string[] = [
        ...(Array.isArray(extIds?.isbns?.displayValues) ? extIds.isbns.displayValues : []),
        ...(Array.isArray(extIds?.eans?.displayValues) ? extIds.eans.displayValues : []),
      ].map((v) => String(v).replace(/[^0-9]/g, ''));

      if (isbnVals.length > 0 && !isbnVals.includes(options.isbn13)) {
        continue;
      }

      const listing = Array.isArray(item?.offersV2?.listings) ? item.offersV2.listings[0] : null;
      const money = listing?.price?.money;
      const amount = Number(money?.amount);
      const detailUrl = sanitizeAllowedStoreUrl(item?.detailPageURL, cfg.allowedDomains);
      if (!Number.isFinite(amount) || amount <= 0 || !detailUrl) continue;

      const currency =
        typeof money?.currency === 'string' && money.currency.trim()
          ? money.currency.trim().toUpperCase()
          : cfg.defaultCurrency;
      const availabilityType = String(listing?.availability?.type || '').toUpperCase();
      const inStock = availabilityType ? availabilityType !== 'OUT_OF_STOCK' : true;
      const basis = Number(listing?.price?.savingBasis?.money?.amount);
      const previousPrice =
        Number.isFinite(basis) && basis > amount ? Number(basis.toFixed(2)) : null;

      return {
        record: {
          id: `amz-${options.seriesId}-${options.volume ?? 'serie'}-${options.region}`,
          series_id: options.seriesId,
          series_title: options.seriesTitle,
          volume: options.volume,
          isbn13: options.isbn13,
          store_id: cfg.storeId,
          store_name: cfg.storeName,
          medium: 'physical',
          region: options.region,
          price: Number(amount.toFixed(2)),
          currency,
          shipping_cost: null,
          in_stock: inStock,
          product_url: detailUrl,
          verified_at: new Date().toISOString(),
          updated_by: 'amazon-creators-api',
          previous_price: previousPrice,
          is_google_fallback: false,
        },
        status: {
          storeId: cfg.storeId,
          storeName: cfg.storeName,
          status: 'ok',
          source: 'amazon-creators-api',
        },
      };
    }

    return {
      record: null,
      status: {
        storeId: cfg.storeId,
        storeName: cfg.storeName,
        status: 'not_found',
        source: 'amazon-creators-api',
        message: `Amazon Creators API no devolvió ofertas activas para ISBN ${options.isbn13}.`,
      },
    };
  } catch (err) {
    const statusCode = axios.isAxiosError(err) ? err.response?.status : undefined;
    if (statusCode === 401) cachedServerCreatorsToken = null;
    return {
      record: null,
      status: {
        storeId: cfg.storeId,
        storeName: cfg.storeName,
        status: 'error',
        source: 'amazon-creators-api',
        message: statusCode
          ? `Amazon Creators API devolvió HTTP ${statusCode}.`
          : 'No se pudo conectar con Amazon Creators API.',
      },
    };
  }
}

/**
 * Consulta Amazon Creators API (OAuth 2.0) o PA-API 5.0 usando credenciales en `process.env`.
 */
export async function fetchAmazonPaApiByIsbn(options: {
  isbn13: string;
  region: EcommerceRegionCode;
  seriesId: string;
  seriesTitle: string;
  volume: number | null;
}): Promise<{ record: EcommercePriceRecord | null; status: StoreFetchStatus }> {
  const cfg = AMAZON_MARKETPLACE_BY_REGION[options.region];

  const partnerTag = sanitizeEnvSecret(
    process.env.AMAZON_PARTNER_TAG ||
      process.env.AMAZON_PAAPI_PARTNER_TAG ||
      process.env.VITE_AMAZON_GLOBAL_TAG ||
      process.env.VITE_AMAZON_TAG
  );

  const creatorsId = sanitizeEnvSecret(process.env.AMAZON_CREATORS_CREDENTIAL_ID);
  const creatorsSecret = sanitizeEnvSecret(process.env.AMAZON_CREATORS_CREDENTIAL_SECRET);

  if (creatorsId && creatorsSecret && partnerTag) {
    return fetchAmazonCreatorsByIsbn({
      ...options,
      credentialId: creatorsId,
      credentialSecret: creatorsSecret,
      partnerTag,
    });
  }

  const accessKey = sanitizeEnvSecret(process.env.AMAZON_PAAPI_ACCESS_KEY);
  const secretKey = sanitizeEnvSecret(process.env.AMAZON_PAAPI_SECRET_KEY);

  if (!accessKey || !secretKey || !partnerTag) {
    return {
      record: null,
      status: {
        storeId: cfg.storeId,
        storeName: cfg.storeName,
        status: 'credentials_required',
        source: 'amazon-creators-api',
        message:
          'Configura AMAZON_CREATORS_CREDENTIAL_ID, AMAZON_CREATORS_CREDENTIAL_SECRET y AMAZON_PARTNER_TAG en Settings > Secrets.',
      },
    };
  }

  const endpointPath = '/paapi5/searchitems';
  const amzTarget = 'com.amazon.paapi5.v1.ProductAdvertisingAPIv1.SearchItems';
  const payload = JSON.stringify({
    Keywords: options.isbn13,
    SearchIndex: 'Books',
    ItemCount: 3,
    PartnerTag: partnerTag,
    PartnerType: 'Associates',
    Marketplace: cfg.marketplace,
    Resources: [
      'ItemInfo.Title',
      'ItemInfo.ExternalIds',
      'Offers.Listings.Price',
      'Offers.Listings.Availability.Type',
      'Offers.Listings.DeliveryInfo.IsFreeShippingEligible',
    ],
  });

  const signedHeaders = signAwsV4PaApiRequest({
    accessKey,
    secretKey,
    host: cfg.host,
    awsRegion: cfg.awsRegion,
    target: amzTarget,
    path: endpointPath,
    body: payload,
  });

  try {
    const res = await axios.post(`https://${cfg.host}${endpointPath}`, payload, {
      headers: signedHeaders,
      timeout: 6500,
    });

    const items = Array.isArray(res.data?.SearchResult?.Items)
      ? res.data.SearchResult.Items
      : [];

    for (const item of items) {
      const extIds = item?.ItemInfo?.ExternalIds;
      const isbnVals: string[] = [
        ...(Array.isArray(extIds?.ISBNs?.DisplayValues) ? extIds.ISBNs.DisplayValues : []),
        ...(Array.isArray(extIds?.EANs?.DisplayValues) ? extIds.EANs.DisplayValues : []),
      ].map((v) => String(v).replace(/[^0-9]/g, ''));

      if (isbnVals.length > 0 && !isbnVals.includes(options.isbn13)) {
        continue;
      }

      const listing = Array.isArray(item?.Offers?.Listings) ? item.Offers.Listings[0] : null;
      const amount = Number(listing?.Price?.Amount);
      const detailUrl = sanitizeAllowedStoreUrl(item?.DetailPageURL, cfg.allowedDomains);
      if (!Number.isFinite(amount) || amount <= 0 || !detailUrl) continue;

      const currency =
        typeof listing?.Price?.Currency === 'string' && listing.Price.Currency.trim()
          ? listing.Price.Currency.trim().toUpperCase()
          : cfg.defaultCurrency;
      const availabilityType = String(listing?.Availability?.Type || '').toLowerCase();
      const inStock = availabilityType ? availabilityType !== 'outofstock' : true;
      const freeShipping = Boolean(listing?.DeliveryInfo?.IsFreeShippingEligible);

      const record: EcommercePriceRecord = {
        id: `amz-${options.seriesId}-${options.volume ?? 'serie'}-${options.region}`,
        series_id: options.seriesId,
        series_title: options.seriesTitle,
        volume: options.volume,
        isbn13: options.isbn13,
        store_id: cfg.storeId,
        store_name: cfg.storeName,
        medium: 'physical',
        region: options.region,
        price: Number(amount.toFixed(2)),
        currency,
        shipping_cost: freeShipping ? 0 : null,
        in_stock: inStock,
        product_url: detailUrl,
        verified_at: new Date().toISOString(),
        updated_by: 'amazon-paapi5',
        previous_price: null,
        is_google_fallback: false,
      };

      return {
        record,
        status: {
          storeId: cfg.storeId,
          storeName: cfg.storeName,
          status: 'ok',
          source: 'amazon-paapi5',
        },
      };
    }

    return {
      record: null,
      status: {
        storeId: cfg.storeId,
        storeName: cfg.storeName,
        status: 'not_found',
        source: 'amazon-paapi5',
        message: `Amazon PA-API 5.0 no devolvió ofertas activas para ISBN ${options.isbn13}.`,
      },
    };
  } catch (err) {
    const statusCode = axios.isAxiosError(err) ? err.response?.status : undefined;
    return {
      record: null,
      status: {
        storeId: cfg.storeId,
        storeName: cfg.storeName,
        status: 'error',
        source: 'amazon-paapi5',
        message: statusCode
          ? `Amazon PA-API 5.0 devolvió HTTP ${statusCode}.`
          : 'No se pudo conectar con Amazon PA-API 5.0.',
      },
    };
  }
}

// ============================================================================
// 4. ORQUESTADOR UNIFICADO CON CACHÉ 24H EN MEMORIA + ARCHIVO JSON LOCAL
// ============================================================================

export async function lookupEcommercePricesByIsbn(input: {
  isbn?: unknown;
  seriesId?: unknown;
  seriesTitle?: unknown;
  volume?: unknown;
  editorial?: unknown;
  region?: unknown;
  forceRefresh?: unknown;
}): Promise<{ status: number; body: EcommerceIsbnPricesResponse }> {
  const seriesTitle =
    typeof input.seriesTitle === 'string' ? input.seriesTitle.trim().slice(0, 180) : '';
  const seriesId =
    typeof input.seriesId === 'string' && input.seriesId.trim()
      ? input.seriesId.trim().slice(0, 120)
      : seriesTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'manga';
  const rawRegion = typeof input.region === 'string' ? input.region.trim().toUpperCase() : 'MX';
  const region: EcommerceRegionCode =
    rawRegion === 'ES' || rawRegion === 'LATAM' ? rawRegion : 'MX';
  const volume =
    typeof input.volume === 'number' && Number.isFinite(input.volume) && input.volume >= 0
      ? Math.min(250, Math.floor(input.volume))
      : null;
  const editorial =
    typeof input.editorial === 'string' ? input.editorial.trim().slice(0, 100) : null;
  const forceRefresh = input.forceRefresh === true;

  const resolvedIsbn = await resolveMangaIsbn13({
    isbn: input.isbn,
    seriesTitle,
    volume,
    editorial,
  });

  if (!resolvedIsbn.isbn13) {
    return {
      status: 200,
      body: {
        ok: true,
        isbn13: null,
        isbnSource: 'none',
        seriesId,
        seriesTitle,
        volume,
        region,
        prices: [],
        storeStatuses: [],
        checkedAt: new Date().toISOString(),
        cached: false,
      },
    };
  }

  const isbn13 = resolvedIsbn.isbn13;
  const cacheKey = `${isbn13}::${region}`;

  hydrateDiskCacheOnce();
  if (!forceRefresh) {
    const cached = MEMORY_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        status: 200,
        body: {
          ...cached.payload,
          seriesId,
          seriesTitle: seriesTitle || cached.payload.seriesTitle,
          volume,
          cached: true,
        },
      };
    }
  }

  const inFlight = !forceRefresh ? IN_FLIGHT.get(cacheKey) : undefined;
  if (inFlight) return inFlight;

  const job = (async (): Promise<{ status: number; body: EcommerceIsbnPricesResponse }> => {
    const [mlRes, blRes, amzRes] = await Promise.all([
      fetchMercadoLibreByIsbn({
        isbn13,
        region,
        seriesId,
        seriesTitle: seriesTitle || resolvedIsbn.matchedTitle || isbn13,
        volume,
      }),
      fetchBuscalibreByIsbn({
        isbn13,
        region,
        seriesId,
        seriesTitle: seriesTitle || resolvedIsbn.matchedTitle || isbn13,
        volume,
      }),
      fetchAmazonPaApiByIsbn({
        isbn13,
        region,
        seriesId,
        seriesTitle: seriesTitle || resolvedIsbn.matchedTitle || isbn13,
        volume,
      }),
    ]);

    const prices = [mlRes.record, blRes.record, amzRes.record]
      .filter((r): r is EcommercePriceRecord => r !== null)
      .sort((a, b) => a.price - b.price);

    const payload: EcommerceIsbnPricesResponse = {
      ok: true,
      isbn13,
      isbnSource: resolvedIsbn.source,
      seriesId,
      seriesTitle: seriesTitle || resolvedIsbn.matchedTitle || isbn13,
      volume,
      region,
      prices,
      storeStatuses: [mlRes.status, blRes.status, amzRes.status],
      checkedAt: new Date().toISOString(),
      cached: false,
    };

    // Guardar en caché durante 24h si hubo al menos 1 precio o si todas respondieron sin error transitorio
    const hadTransientError = payload.storeStatuses.every((s) => s.status === 'error');
    if (prices.length > 0 || !hadTransientError) {
      writeCache(cacheKey, payload);
    }

    return { status: 200, body: payload };
  })().finally(() => {
    IN_FLIGHT.delete(cacheKey);
  });

  if (!forceRefresh) {
    IN_FLIGHT.set(cacheKey, job);
  }
  return job;
}
