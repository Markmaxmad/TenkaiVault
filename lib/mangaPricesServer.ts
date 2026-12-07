import { GoogleGenAI } from '@google/genai';

export type PriceServerRegionCode = 'ES' | 'MX' | 'LATAM';
export type PriceServerMedium = 'physical' | 'digital';

export interface GroundedServerPriceRecord {
  id: string;
  series_id: string;
  series_title: string;
  volume: number | null;
  store_id: string;
  store_name: string;
  medium: PriceServerMedium;
  region: PriceServerRegionCode;
  price: number;
  currency: string;
  shipping_cost: number | null;
  in_stock: boolean | null;
  product_url?: string;
  verified_at: string;
  updated_by: string;
  previous_price: null;
  is_google_fallback: true;
}

export interface GroundedPriceSource {
  title: string;
  url: string;
}

export interface GroundedMangaPricesResponse {
  ok: boolean;
  seriesId: string;
  seriesTitle: string;
  volume: number | null;
  region: PriceServerRegionCode;
  prices: GroundedServerPriceRecord[];
  sources: GroundedPriceSource[];
  summary: string | null;
  checkedAt: string;
  cached: boolean;
  model: string;
  error?: string;
}

interface StoreTargetSpec {
  id: string;
  name: string;
  medium: PriceServerMedium;
  domains: string[];
}

const REGION_SPECS: Record<
  PriceServerRegionCode,
  {
    label: string;
    currency: string;
    stores: StoreTargetSpec[];
  }
> = {
  ES: {
    label: 'España',
    currency: 'EUR',
    stores: [
      { id: 'amazon-es', name: 'Amazon ES', medium: 'physical', domains: ['amazon.es'] },
      { id: 'casa-del-libro', name: 'Casa del Libro', medium: 'physical', domains: ['casadellibro.com'] },
      { id: 'norma-comics', name: 'Norma Comics', medium: 'physical', domains: ['normacomics.com'] },
      { id: 'fnac-es', name: 'Fnac ES', medium: 'physical', domains: ['fnac.es'] },
      { id: 'panini-es', name: 'Panini España', medium: 'physical', domains: ['panini.es'] },
      { id: 'kindle', name: 'Kindle', medium: 'digital', domains: ['amazon.es', 'amazon.com'] },
      { id: 'kobo', name: 'Kobo', medium: 'digital', domains: ['kobo.com'] },
      { id: 'google-play-books', name: 'Google Play Libros', medium: 'digital', domains: ['play.google.com'] },
    ],
  },
  MX: {
    label: 'México',
    currency: 'MXN',
    stores: [
      { id: 'mercado-libre', name: 'Mercado Libre', medium: 'physical', domains: ['mercadolibre.com.mx'] },
      { id: 'amazon-mx', name: 'Amazon MX', medium: 'physical', domains: ['amazon.com.mx'] },
      { id: 'panini-mx', name: 'Panini México', medium: 'physical', domains: ['tiendapanini.com.mx', 'panini.com.mx'] },
      { id: 'buscalibre-mx', name: 'Buscalibre MX', medium: 'physical', domains: ['buscalibre.com.mx'] },
      { id: 'kindle', name: 'Kindle', medium: 'digital', domains: ['amazon.com.mx', 'amazon.com'] },
      { id: 'kobo', name: 'Kobo', medium: 'digital', domains: ['kobo.com'] },
      { id: 'google-play-books', name: 'Google Play Libros', medium: 'digital', domains: ['play.google.com'] },
    ],
  },
  LATAM: {
    label: 'Latinoamérica',
    currency: 'USD',
    stores: [
      { id: 'buscalibre', name: 'Buscalibre', medium: 'physical', domains: ['buscalibre.com', 'buscalibre.cl', 'buscalibre.com.co', 'buscalibre.com.ar', 'buscalibre.pe'] },
      { id: 'amazon-global', name: 'Amazon Global', medium: 'physical', domains: ['amazon.com'] },
      { id: 'mercado-libre', name: 'Mercado Libre', medium: 'physical', domains: ['mercadolibre.com', 'mercadolibre.com.ar', 'mercadolibre.cl', 'mercadolibre.com.co', 'mercadolibre.com.pe'] },
      { id: 'kindle', name: 'Kindle', medium: 'digital', domains: ['amazon.com'] },
      { id: 'kobo', name: 'Kobo', medium: 'digital', domains: ['kobo.com'] },
      { id: 'google-play-books', name: 'Google Play Libros', medium: 'digital', domains: ['play.google.com'] },
    ],
  },
};

const ALLOWED_CURRENCIES = new Set(['EUR', 'MXN', 'USD', 'ARS', 'COP', 'CLP', 'PEN']);
const PRICE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 400;

interface CachedPriceBucket {
  payload: GroundedMangaPricesResponse;
  expiresAt: number;
}

const PRICE_CACHE = new Map<string, CachedPriceBucket>();
const IN_FLIGHT_LOOKUPS = new Map<string, Promise<{ status: number; body: GroundedMangaPricesResponse }>>();

function writeCache(key: string, payload: GroundedMangaPricesResponse): void {
  if (PRICE_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = PRICE_CACHE.keys().next().value;
    if (oldestKey) PRICE_CACHE.delete(oldestKey);
  }
  PRICE_CACHE.set(key, {
    payload,
    expiresAt: Date.now() + PRICE_CACHE_TTL_MS,
  });
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  return /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(lower);
}

function sanitizePublicHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (isPrivateOrLocalHostname(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function isDirectRetailerUrl(url: string, allowedDomains: string[]): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes('vertexaisearch.cloud.google.com') || host === 'www.google.com' || host === 'google.com') {
      return false;
    }
    return allowedDomains.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

interface RawGroundedOffer {
  store_id?: unknown;
  store_name?: unknown;
  medium?: unknown;
  price?: unknown;
  currency?: unknown;
  shipping_cost?: unknown;
  in_stock?: unknown;
  product_url?: unknown;
}

interface RawGroundedJson {
  summary?: unknown;
  offers?: RawGroundedOffer[];
}

function parseJsonResponse(rawText: string): RawGroundedJson | null {
  const cleaned = (rawText || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned) as RawGroundedJson;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as RawGroundedJson;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function parseNumericPrice(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 && raw < 100000 ? Number(raw.toFixed(2)) : null;
  }
  if (typeof raw === 'string') {
    const cleaned = raw
      .replace(/[^\d.,]/g, '')
      .trim();
    if (!cleaned) return null;
    const normalized =
      cleaned.includes(',') && !cleaned.includes('.')
        ? cleaned.replace(',', '.')
        : cleaned.replace(/,(?=\d{3}\b)/g, '');
    const num = Number(normalized);
    return Number.isFinite(num) && num > 0 && num < 100000 ? Number(num.toFixed(2)) : null;
  }
  return null;
}

function matchRegionStore(
  rawStoreId: unknown,
  rawStoreName: unknown,
  rawMedium: unknown,
  region: PriceServerRegionCode
): StoreTargetSpec | null {
  const specs = REGION_SPECS[region].stores;
  const idLower = typeof rawStoreId === 'string' ? rawStoreId.trim().toLowerCase() : '';
  const nameLower = typeof rawStoreName === 'string' ? rawStoreName.trim().toLowerCase() : '';
  const mediumHint: PriceServerMedium | null =
    rawMedium === 'digital' ? 'digital' : rawMedium === 'physical' ? 'physical' : null;

  if (idLower) {
    const exactId = specs.find((s) => s.id === idLower);
    if (exactId) return exactId;
  }

  const combined = `${idLower} ${nameLower}`.trim();
  if (!combined) return null;

  if (combined.includes('kindle')) return specs.find((s) => s.id === 'kindle') || null;
  if (combined.includes('kobo')) return specs.find((s) => s.id === 'kobo') || null;
  if (combined.includes('google play') || combined.includes('play libros') || combined.includes('play books')) {
    return specs.find((s) => s.id === 'google-play-books') || null;
  }
  if (combined.includes('casa del libro') || combined.includes('casadellibro')) {
    return specs.find((s) => s.id === 'casa-del-libro') || null;
  }
  if (combined.includes('norma')) {
    return specs.find((s) => s.id === 'norma-comics') || null;
  }
  if (combined.includes('fnac')) {
    return specs.find((s) => s.id === 'fnac-es') || null;
  }
  if (combined.includes('panini')) {
    return specs.find((s) => s.id.startsWith('panini')) || null;
  }
  if (combined.includes('buscalibre')) {
    return specs.find((s) => s.id.startsWith('buscalibre')) || null;
  }
  if (combined.includes('mercado libre') || combined.includes('mercadolibre')) {
    return specs.find((s) => s.id === 'mercado-libre') || null;
  }
  if (combined.includes('amazon')) {
    if (mediumHint === 'digital') {
      return specs.find((s) => s.id === 'kindle') || null;
    }
    return specs.find((s) => s.id.startsWith('amazon')) || null;
  }

  return null;
}

function findBestGroundedUrlForDomains(
  domains: string[],
  sources: GroundedPriceSource[]
): string | undefined {
  for (const src of sources) {
    if (isDirectRetailerUrl(src.url, domains)) {
      return src.url;
    }
  }
  return undefined;
}

async function generateWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const transient =
      msg.includes('429') ||
      msg.includes('503') ||
      msg.includes('RESOURCE_EXHAUSTED') ||
      msg.includes('UNAVAILABLE');
    if (!transient) throw err;
    await new Promise((resolve) => setTimeout(resolve, 650));
    return await fn();
  }
}

export async function lookupGroundedMangaPrices(input: {
  seriesId?: unknown;
  seriesTitle?: unknown;
  volume?: unknown;
  editionName?: unknown;
  editorial?: unknown;
  isbn?: unknown;
  region?: unknown;
  forceRefresh?: unknown;
}): Promise<{ status: number; body: GroundedMangaPricesResponse }> {
  const seriesTitle =
    typeof input.seriesTitle === 'string' ? input.seriesTitle.trim().slice(0, 180) : '';
  const seriesId =
    typeof input.seriesId === 'string' && input.seriesId.trim()
      ? input.seriesId.trim().slice(0, 120)
      : seriesTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const rawRegion = typeof input.region === 'string' ? input.region.trim().toUpperCase() : 'ES';
  const region: PriceServerRegionCode =
    rawRegion === 'MX' || rawRegion === 'LATAM' ? rawRegion : 'ES';

  const volume =
    typeof input.volume === 'number' && Number.isFinite(input.volume) && input.volume >= 0
      ? Math.min(250, Math.floor(input.volume))
      : null;
  const editionName =
    typeof input.editionName === 'string' ? input.editionName.trim().slice(0, 120) : '';
  const editorial =
    typeof input.editorial === 'string' ? input.editorial.trim().slice(0, 100) : '';
  const isbn =
    typeof input.isbn === 'string'
      ? input.isbn.replace(/[^0-9Xx]/g, '').slice(0, 17)
      : '';
  const forceRefresh = input.forceRefresh === true;

  if (!seriesTitle || seriesTitle.length < 2) {
    return {
      status: 400,
      body: {
        ok: false,
        seriesId,
        seriesTitle,
        volume,
        region,
        prices: [],
        sources: [],
        summary: null,
        checkedAt: new Date().toISOString(),
        cached: false,
        model: 'gemini-4-hydrogen',
        error: 'Título del manga requerido para consultar precios.',
      },
    };
  }

  const cacheKey = `${seriesId}::${volume ?? editionName ?? 'serie'}::${region}`;
  if (!forceRefresh) {
    const cached = PRICE_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        status: 200,
        body: {
          ...cached.payload,
          cached: true,
        },
      };
    }
  }

  const existingInFlight = !forceRefresh ? IN_FLIGHT_LOOKUPS.get(cacheKey) : undefined;
  if (existingInFlight) {
    return existingInFlight;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      status: 503,
      body: {
        ok: false,
        seriesId,
        seriesTitle,
        volume,
        region,
        prices: [],
        sources: [],
        summary: null,
        checkedAt: new Date().toISOString(),
        cached: false,
        model: 'gemini-4-hydrogen',
        error:
          'Clave de Google Gemini no configurada en Settings > Secrets para consultar precios en Google Search.',
      },
    };
  }

  const spec = REGION_SPECS[region];
  const storeCatalogPrompt = spec.stores
    .map((s) => `- store_id: "${s.id}" (${s.name}, formato: ${s.medium}, dominio: ${s.domains[0]})`)
    .join('\n');

  const workPromise = (async (): Promise<{ status: number; body: GroundedMangaPricesResponse }> => {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const targetDesc = [
        `Manga: "${seriesTitle}"`,
        volume !== null ? `Tomo / Volumen: #${volume}` : 'Edición: Serie o Pack / Tomo #1',
        editionName ? `Edición: ${editionName}` : null,
        editorial ? `Editorial: ${editorial}` : null,
        isbn ? `ISBN: ${isbn}` : null,
      ]
        .filter(Boolean)
        .join(' | ');

      const systemInstruction = `Eres el motor de consulta de precios reales de Tenkai Vault.
Tu única tarea es usar Google Search para encontrar precios vigentes de mangas en tiendas oficiales de ${spec.label} (${spec.currency}).

REGLAS ESTRICTAS:
1. Usa Google Search activamente para buscar el precio actual del manga indicado en librerías de ${spec.label}.
2. Responde ÚNICAMENTE con un objeto JSON válido (sin texto adicional fuera del JSON).
3. Solo incluye ofertas con un precio numérico real respaldado por los resultados de Google Search (incluyendo precio PVP oficial en librerías de la región si las tiendas listan el PVP editorial oficial, o precios actuales listados en las tiendas). Si no encuentras ningún precio confirmado para una tienda, omite esa tienda.
4. Usa preferiblemente la moneda ${spec.currency}.
5. Usa exactamente uno de los "store_id" permitidos para ${spec.label}:
${storeCatalogPrompt}

FORMATO JSON EXACTO:
{
  "summary": "Breve nota en español de 1 frase sobre los precios encontrados.",
  "offers": [
    {
      "store_id": "uno de los store_id permitidos",
      "store_name": "Nombre de la tienda",
      "medium": "physical" | "digital",
      "price": 8.50,
      "currency": "${spec.currency}",
      "shipping_cost": 0,
      "in_stock": true,
      "product_url": "URL directa de la tienda si aparece en los resultados, o null"
    }
  ]
}`;

      const userPrompt = `Busca precios actualizados hoy en Google para comprar:
${targetDesc}
Región objetivo: ${spec.label} (${spec.currency}).
Prioriza las tiendas físicas (${spec.stores
        .filter((s) => s.medium === 'physical')
        .map((s) => s.name)
        .join(', ')}) y también incluye edición digital (Kindle, Kobo, Google Play Libros) si tiene precio confirmado en Google Search.`;

      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: userPrompt,
          config: {
            systemInstruction,
            tools: [{ googleSearch: {} }],
          },
        })
      );

      const checkedAt = new Date().toISOString();
      const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
      const rawChunks = groundingMetadata?.groundingChunks ?? [];
      const sources: GroundedPriceSource[] = [];
      const seenSourceUrls = new Set<string>();

      for (const chunk of rawChunks) {
        const uri = sanitizePublicHttpUrl(chunk?.web?.uri);
        if (!uri || seenSourceUrls.has(uri)) continue;
        seenSourceUrls.add(uri);
        sources.push({
          title:
            typeof chunk?.web?.title === 'string' && chunk.web.title.trim()
              ? chunk.web.title.trim().slice(0, 120)
              : new URL(uri).hostname,
          url: uri,
        });
        if (sources.length >= 8) break;
      }

      const parsed = parseJsonResponse(response.text || '');
      const rawOffers = Array.isArray(parsed?.offers) ? parsed.offers : [];

      const dedupedByStore = new Map<string, GroundedServerPriceRecord>();
      for (const rawOffer of rawOffers) {
        const price = parseNumericPrice(rawOffer?.price);
        if (price === null) continue;

        const storeSpec = matchRegionStore(
          rawOffer?.store_id,
          rawOffer?.store_name,
          rawOffer?.medium,
          region
        );
        if (!storeSpec) continue;

        const rawCurr =
          typeof rawOffer?.currency === 'string'
            ? rawOffer.currency.trim().toUpperCase()
            : spec.currency;
        const currency = ALLOWED_CURRENCIES.has(rawCurr) ? rawCurr : spec.currency;

        const shippingParsed =
          rawOffer?.shipping_cost !== null && rawOffer?.shipping_cost !== undefined
            ? parseNumericPrice(rawOffer.shipping_cost)
            : null;
        const shippingCost =
          rawOffer?.shipping_cost === 0 || rawOffer?.shipping_cost === '0'
            ? 0
            : shippingParsed;

        const rawUrl = sanitizePublicHttpUrl(rawOffer?.product_url);
        const directUrl =
          rawUrl && isDirectRetailerUrl(rawUrl, storeSpec.domains)
            ? rawUrl
            : findBestGroundedUrlForDomains(storeSpec.domains, sources);

        const record: GroundedServerPriceRecord = {
          id: `google-${seriesId}-${volume ?? 'serie'}-${storeSpec.id}-${storeSpec.medium}-${region}`,
          series_id: seriesId,
          series_title: seriesTitle,
          volume,
          store_id: storeSpec.id,
          store_name: storeSpec.name,
          medium: storeSpec.medium,
          region,
          price,
          currency,
          shipping_cost: shippingCost,
          in_stock: typeof rawOffer?.in_stock === 'boolean' ? rawOffer.in_stock : true,
          ...(directUrl ? { product_url: directUrl } : {}),
          verified_at: checkedAt,
          updated_by: 'google-search-gemini-4-hydrogen',
          previous_price: null,
          is_google_fallback: true,
        };

        const storeKey = `${storeSpec.id}::${storeSpec.medium}`;
        if (!dedupedByStore.has(storeKey)) {
          dedupedByStore.set(storeKey, record);
        }
      }

      const prices = Array.from(dedupedByStore.values()).sort((a, b) => {
        const totalA = a.price + (a.shipping_cost ?? 0);
        const totalB = b.price + (b.shipping_cost ?? 0);
        return totalA - totalB;
      });

      const payload: GroundedMangaPricesResponse = {
        ok: true,
        seriesId,
        seriesTitle,
        volume,
        region,
        prices,
        sources,
        summary:
          typeof parsed?.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim().slice(0, 260)
            : null,
        checkedAt,
        cached: false,
        model: 'gemini-4-hydrogen',
      };

      if (prices.length > 0) {
        writeCache(cacheKey, payload);
      }

      return { status: 200, body: payload };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      let status = 502;
      let friendlyError =
        'No se pudieron obtener los precios de Google Search en este momento.';
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        status = 429;
        friendlyError =
          'Límite de consultas a Google Search alcanzado temporalmente. Intenta de nuevo en unos segundos.';
      } else if (
        msg.includes('403') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('API_KEY_INVALID')
      ) {
        status = 403;
        friendlyError =
          'La clave de Google Gemini requiere revisión en Settings > Secrets.';
      }

      return {
        status,
        body: {
          ok: false,
          seriesId,
          seriesTitle,
          volume,
          region,
          prices: [],
          sources: [],
          summary: null,
          checkedAt: new Date().toISOString(),
          cached: false,
          model: 'gemini-4-hydrogen',
          error: friendlyError,
        },
      };
    } finally {
      IN_FLIGHT_LOOKUPS.delete(cacheKey);
    }
  })();

  if (!forceRefresh) {
    IN_FLIGHT_LOOKUPS.set(cacheKey, workPromise);
  }
  return workPromise;
}
