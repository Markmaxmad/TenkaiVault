import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type PriceRegion = 'ES' | 'MX' | 'LATAM';
type PriceMedium = 'physical' | 'digital';
type PriceCurrency = 'EUR' | 'MXN' | 'USD' | 'ARS' | 'COP' | 'CLP' | 'PEN';

interface CatalogMangaInput {
  series_id: string;
  title: string;
  search_query?: string;
  volume: number | null;
  region: PriceRegion;
  currency: PriceCurrency;
}

interface ExistingPriceRow {
  series_id: string;
  volume: number | null;
  store_id: string;
  medium: PriceMedium;
  region: PriceRegion;
  price: number;
  verified_at: string;
}

interface StorePriceQuote {
  store_id: string;
  medium: PriceMedium;
  price: number;
  currency: PriceCurrency;
  shipping_cost: number | null;
  in_stock: boolean | null;
  product_url: string;
}

interface MangaPriceUpsertRow {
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
  product_url: string;
  verified_at: string;
}

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'serpapi.com',
  'www.googleapis.com',
]);

const ALLOWED_CURRENCIES = new Set<PriceCurrency>([
  'EUR',
  'MXN',
  'USD',
  'ARS',
  'COP',
  'CLP',
  'PEN',
]);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

const BATCH_SIZE = 5;
const BATCH_PAUSE_MS = 500;
const STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000; // 24 horas

interface CatalogBatchSeed {
  series_id: string;
  title: string;
  search_query?: string;
  volume: number | null;
}

/**
 * Catálogo completo de 97 títulos sincronizados en modo automático (`batch_all`),
 * alineados 1:1 con los `series_id` canónicos de Tenkai Vault.
 */
const MANGA_CATALOG_BATCH_SEEDS: CatalogBatchSeed[] = [
  // Shōnen (1-20)
  { series_id: 'one-piece', title: 'One Piece', volume: 1 },
  { series_id: 'jujutsu-kaisen', title: 'Jujutsu Kaisen', volume: 1 },
  { series_id: 'catalog-3', title: 'Kimetsu no Yaiba (Demon Slayer)', search_query: 'Kimetsu no Yaiba Demon Slayer Tomo 1 manga', volume: 1 },
  { series_id: 'my-hero-academia', title: 'My Hero Academia', volume: 1 },
  { series_id: 'catalog-5', title: 'Tokyo Revengers', volume: 1 },
  { series_id: 'chainsaw-man', title: 'Chainsaw Man', volume: 1 },
  { series_id: 'catalog-7', title: 'Dandadan', volume: 1 },
  { series_id: 'catalog-8', title: 'Spy × Family', search_query: 'Spy x Family Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-9', title: "Frieren: Beyond Journey's End", search_query: 'Frieren Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-10', title: 'Sakamoto Days', volume: 1 },
  { series_id: 'catalog-11', title: 'Attack on Titan (Shingeki no Kyojin)', search_query: 'Ataque a los Titanes Shingeki no Kyojin Tomo 1 manga', volume: 1 },
  { series_id: 'hunter-x-hunter', title: 'Hunter × Hunter', search_query: 'Hunter x Hunter Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-13', title: 'Kaiju No. 8', volume: 1 },
  { series_id: 'catalog-14', title: 'Black Clover', volume: 1 },
  { series_id: 'catalog-15', title: 'Bleach', volume: 1 },
  { series_id: 'naruto', title: 'Naruto', volume: 1 },
  { series_id: 'dragon-ball-super', title: 'Dragon Ball Super', volume: 1 },
  { series_id: 'catalog-18', title: 'Dr. Stone', volume: 1 },
  { series_id: 'catalog-19', title: 'Kagurabachi', volume: 1 },
  { series_id: 'catalog-20', title: 'Yomi no Tsugai', search_query: 'Yomi no Tsugai Tomo 1 manga', volume: 1 },

  // Deportes (21-35)
  { series_id: 'blue-lock', title: 'Blue Lock', volume: 1 },
  { series_id: 'haikyu', title: 'Haikyu!!', volume: 1 },
  { series_id: 'slam-dunk', title: 'Slam Dunk', volume: 1 },
  { series_id: 'ao-ashi', title: 'Ao Ashi', volume: 1 },
  { series_id: 'hajime-no-ippo', title: 'Hajime no Ippo', volume: 1 },
  { series_id: 'catalog-26', title: 'Captain Tsubasa', volume: 1 },
  { series_id: 'catalog-27', title: 'Major / Major 2nd', search_query: 'Major 2nd Vol 1 manga', volume: 1 },
  { series_id: 'catalog-28', title: 'The Prince of Tennis', volume: 1 },
  { series_id: 'catalog-29', title: 'Ace of Diamond (Daiya no Ace)', search_query: 'Ace of Diamond Vol 1 manga', volume: 1 },
  { series_id: 'catalog-30', title: "Kuroko's Basketball", volume: 1 },
  { series_id: 'catalog-31', title: 'Yowamushi Pedal', volume: 1 },
  { series_id: 'catalog-32', title: 'Eyeshield 21', volume: 1 },
  { series_id: 'catalog-33', title: 'Ahiru no Sora', volume: 1 },
  { series_id: 'catalog-34', title: 'Medalist', volume: 1 },
  { series_id: 'catalog-35', title: 'Oblivion Battery (Bōkyaku Battery)', search_query: 'Oblivion Battery Vol 1 manga', volume: 1 },

  // Comedia Romántica (36-50)
  { series_id: 'blue-box', title: 'Blue Box (Ao no Hako)', search_query: 'Blue Box Ao no Hako Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-37', title: 'The Fragrant Flower Blooms with Dignity', volume: 1 },
  { series_id: 'kaguya-sama', title: 'Kaguya-sama: Love Is War', volume: 1 },
  { series_id: 'catalog-39', title: 'The Quintessential Quintuplets', volume: 1 },
  { series_id: 'catalog-40', title: "Komi Can't Communicate", search_query: 'Komi-san no puede comunicarse Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-41', title: 'My Dress-Up Darling', search_query: 'My Dress-Up Darling Sono Bisque Doll Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-42', title: 'Rent-A-Girlfriend', volume: 1 },
  { series_id: 'horimiya', title: 'Horimiya', volume: 1 },
  { series_id: 'wotakoi', title: 'Wotakoi: Love Is Hard for Otaku', volume: 1 },
  { series_id: 'catalog-45', title: 'Kimi ni Todoke: From Me to You', volume: 1 },
  { series_id: 'catalog-46', title: 'The Dangers in My Heart', volume: 1 },
  { series_id: 'catalog-47', title: "Don't Toy with Me, Miss Nagatoro", volume: 1 },
  { series_id: 'catalog-48', title: 'Teasing Master Takagi-san', volume: 1 },
  { series_id: 'catalog-49', title: 'My Love Story with Yamada-kun at Lv999', volume: 1 },
  { series_id: 'catalog-50', title: 'Fly Me to the Moon (Tonikaku Kawaii)', search_query: 'Fly Me to the Moon Tonikaku Kawaii Tomo 1 manga', volume: 1 },

  // Seinen (51-65)
  { series_id: 'berserk', title: 'Berserk', volume: 1 },
  { series_id: 'vinland-saga', title: 'Vinland Saga', volume: 1 },
  { series_id: 'catalog-53', title: 'Vagabond', volume: 1 },
  { series_id: 'catalog-54', title: 'Monster', volume: 1 },
  { series_id: 'catalog-55', title: 'Kingdom', volume: 1 },
  { series_id: 'catalog-56', title: 'Tokyo Ghoul', volume: 1 },
  { series_id: 'catalog-57', title: 'Goodnight Punpun (Oyasumi Punpun)', search_query: 'Buenas noches Punpun Oyasumi Punpun Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-58', title: '20th Century Boys', volume: 1 },
  { series_id: 'catalog-59', title: 'Dorohedoro', volume: 1 },
  { series_id: 'catalog-60', title: 'Golden Kamuy', volume: 1 },
  { series_id: 'catalog-61', title: 'Witch Hat Atelier', volume: 1 },
  { series_id: 'catalog-62', title: 'Pluto', volume: 1 },
  { series_id: 'catalog-63', title: 'Hellsing', volume: 1 },
  { series_id: 'catalog-64', title: 'Gantz', volume: 1 },
  { series_id: 'catalog-65', title: 'Blame!', volume: 1 },

  // Clásicos, JoJo y Novedades (66-97)
  { series_id: 'catalog-66', title: "JoJo's Bizarre Adventure Parte 1: Phantom Blood", search_query: 'JoJo Phantom Blood Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-67', title: "JoJo's Bizarre Adventure Parte 2: Battle Tendency", search_query: 'JoJo Battle Tendency Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-68', title: "JoJo's Bizarre Adventure Parte 3: Stardust Crusaders", search_query: 'JoJo Stardust Crusaders Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-69', title: "JoJo's Bizarre Adventure Parte 4: Diamond Is Unbreakable", search_query: 'JoJo Diamond Is Unbreakable Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-70', title: "JoJo's Bizarre Adventure Parte 5: Golden Wind", search_query: 'JoJo Golden Wind Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-71', title: "JoJo's Bizarre Adventure Parte 6: Stone Ocean", search_query: 'JoJo Stone Ocean Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-72', title: 'Dragon Ball', volume: 1 },
  { series_id: 'catalog-73', title: 'Dragon Ball Z', volume: 1 },
  { series_id: 'catalog-74', title: 'Death Note', volume: 1 },
  { series_id: 'catalog-75', title: 'Fullmetal Alchemist', volume: 1 },
  { series_id: 'catalog-76', title: 'Yu Yu Hakusho', volume: 1 },
  { series_id: 'catalog-77', title: 'Saint Seiya (Los Caballeros del Zodiaco)', search_query: 'Saint Seiya Caballeros del Zodiaco Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-78', title: 'Mashle: Magic and Muscles', search_query: 'Mashle Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-79', title: 'Undead Unluck', volume: 1 },
  { series_id: 'catalog-80', title: 'Noragami', volume: 1 },
  { series_id: 'catalog-81', title: 'Jibaku Shounen Hanako-kun (Toilet-Bound Hanako-kun)', search_query: 'Hanako-kun Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-82', title: 'Gachiakuta', volume: 1 },
  { series_id: 'catalog-83', title: 'Tougen Anki', volume: 1 },
  { series_id: 'catalog-84', title: 'My Hero Academia: Vigilantes', search_query: 'My Hero Academia Vigilantes Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-85', title: 'Jujutsu Kaisen Modulo', volume: 1 },
  { series_id: 'catalog-86', title: 'Baki (Grappler Baki)', search_query: 'Baki Grappler Baki Vol 1 manga', volume: 1 },
  { series_id: 'catalog-87', title: "JoJo's Bizarre Adventure Parte 7: Steel Ball Run", search_query: 'Steel Ball Run Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-88', title: "JoJo's Bizarre Adventure Parte 8: JoJolion", search_query: 'JoJolion Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-89', title: "JoJo's Bizarre Adventure Parte 9: The JOJOLands", search_query: 'The JOJOLands Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-90', title: 'Oshi no Ko', volume: 1 },
  { series_id: 'catalog-91', title: 'Akira', volume: 1 },
  { series_id: 'catalog-92', title: 'One-Punch Man', volume: 1 },
  { series_id: 'catalog-93', title: 'Kengan Ashura', volume: 1 },
  { series_id: 'catalog-94', title: 'Shuumatsu no Valkyrie (Record of Ragnarok)', search_query: 'Record of Ragnarok Shuumatsu no Valkyrie Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-95', title: 'Los diarios de la boticaria (The Apothecary Diaries)', search_query: 'Diarios de la boticaria Tomo 1 manga', volume: 1 },
  { series_id: 'catalog-96', title: 'Solo Leveling', search_query: 'Solo Leveling Vol 1 manga', volume: 1 },
  { series_id: 'catalog-97', title: 'Sailor Moon (Bishōjo Senshi Sailor Moon)', search_query: 'Sailor Moon Tomo 1 manga', volume: 1 },
];

function buildCatalogBatchForRegions(regions: PriceRegion[]): CatalogMangaInput[] {
  const result: CatalogMangaInput[] = [];
  for (const seed of MANGA_CATALOG_BATCH_SEEDS) {
    for (const region of regions) {
      result.push({
        series_id: seed.series_id,
        title: seed.title,
        search_query: seed.search_query,
        volume: seed.volume,
        region,
        currency: defaultCurrencyForRegion(region),
      });
    }
  }
  return result;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isSafeHttpUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function slugifyId(raw: string, maxLength = 120): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/×/g, 'x')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength);
}

function defaultCurrencyForRegion(region: PriceRegion): PriceCurrency {
  if (region === 'ES') return 'EUR';
  if (region === 'MX') return 'MXN';
  return 'USD';
}

function normalizeCurrency(rawPriceText: unknown, fallbackCurrency: PriceCurrency): PriceCurrency {
  if (typeof rawPriceText === 'string') {
    const upper = rawPriceText.trim().toUpperCase();
    for (const code of ALLOWED_CURRENCIES) {
      if (upper === code || upper.includes(code)) {
        return code;
      }
    }
    if (upper.includes('€')) return 'EUR';
    if (upper.includes('MX$') || upper.includes('MXN')) return 'MXN';
    if (upper.includes('ARS')) return 'ARS';
    if (upper.includes('COP')) return 'COP';
    if (upper.includes('CLP')) return 'CLP';
    if (upper.includes('PEN') || upper.includes('S/')) return 'PEN';
    if (upper.includes('$')) {
      return fallbackCurrency === 'MXN' ? 'MXN' : 'USD';
    }
  }
  return ALLOWED_CURRENCIES.has(fallbackCurrency) ? fallbackCurrency : 'EUR';
}

function resolveStoreIdAndMedium(
  sourceName: string,
  region: PriceRegion
): { storeId: string; medium: PriceMedium } {
  const clean = sourceName.trim().toLowerCase();

  if (clean.includes('kindle')) {
    return { storeId: 'kindle', medium: 'digital' };
  }
  if (clean.includes('kobo')) {
    return { storeId: 'kobo', medium: 'digital' };
  }
  if (clean.includes('google play') || clean.includes('google books')) {
    return { storeId: 'google-play-books', medium: 'digital' };
  }
  if (clean.includes('mercadolibre') || clean.includes('mercado libre')) {
    return { storeId: 'mercado-libre', medium: 'physical' };
  }
  if (clean.includes('casa del libro') || clean.includes('casadellibro')) {
    return { storeId: 'casa-del-libro', medium: 'physical' };
  }
  if (clean.includes('norma')) {
    return { storeId: 'norma-comics', medium: 'physical' };
  }
  if (clean.includes('fnac')) {
    return { storeId: 'fnac-es', medium: 'physical' };
  }
  if (clean.includes('panini')) {
    if (clean.includes('mx') || clean.includes('méxico') || clean.includes('mexico') || region === 'MX') {
      return { storeId: 'panini-mx', medium: 'physical' };
    }
    return { storeId: 'panini-es', medium: 'physical' };
  }
  if (clean.includes('buscalibre')) {
    if (clean.includes('mx') || region === 'MX') {
      return { storeId: 'buscalibre-mx', medium: 'physical' };
    }
    return { storeId: 'buscalibre', medium: 'physical' };
  }
  if (clean.includes('amazon')) {
    if (clean.includes('.es') || clean.includes('amazon es') || (region === 'ES' && !clean.includes('mx'))) {
      return { storeId: 'amazon-es', medium: 'physical' };
    }
    if (clean.includes('.mx') || clean.includes('amazon mx') || region === 'MX') {
      return { storeId: 'amazon-mx', medium: 'physical' };
    }
    return { storeId: 'amazon-global', medium: 'physical' };
  }

  const slug = slugifyId(sourceName, 64) || 'tienda';
  const isDigital = /\b(ebook|digital|epub)\b/i.test(clean);
  return {
    storeId: slug,
    medium: isDigital ? 'digital' : 'physical',
  };
}

function extractShippingCost(rec: Record<string, unknown>): number | null {
  if (typeof rec.extracted_shipping === 'number' && Number.isFinite(rec.extracted_shipping) && rec.extracted_shipping >= 0) {
    return Number(rec.extracted_shipping.toFixed(2));
  }
  const deliveryText =
    typeof rec.delivery === 'string'
      ? rec.delivery
      : typeof rec.shipping === 'string'
        ? rec.shipping
        : '';
  if (!deliveryText) return null;
  if (/gratis|free|gratuito/i.test(deliveryText)) return 0;
  return null;
}

function parseSerpApiShoppingResults(
  json: Record<string, unknown>,
  region: PriceRegion,
  fallbackCurrency: PriceCurrency
): StorePriceQuote[] {
  const rawList = Array.isArray(json.shopping_results) ? json.shopping_results : [];
  const quotes: StorePriceQuote[] = [];
  const seenStoreMedium = new Set<string>();

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;

    const storeRaw = typeof rec.source === 'string' ? rec.source.trim() : '';
    const priceNum =
      typeof rec.extracted_price === 'number'
        ? rec.extracted_price
        : Number(rec.extracted_price);

    const buyLink = isSafeHttpUrl(rec.link)
      ? rec.link
      : isSafeHttpUrl(rec.product_link)
        ? rec.product_link
        : null;

    if (!storeRaw || !Number.isFinite(priceNum) || priceNum <= 0 || !buyLink) {
      continue;
    }

    const { storeId, medium } = resolveStoreIdAndMedium(storeRaw, region);
    const dedupeKey = `${storeId}::${medium}`;
    if (seenStoreMedium.has(dedupeKey)) continue;
    seenStoreMedium.add(dedupeKey);

    const shippingCost = extractShippingCost(rec);
    const snippetText = `${typeof rec.snippet === 'string' ? rec.snippet : ''} ${typeof rec.tag === 'string' ? rec.tag : ''}`.toLowerCase();
    const inStock =
      snippetText.includes('agotado') || snippetText.includes('out of stock') || snippetText.includes('sin stock')
        ? false
        : null;

    quotes.push({
      store_id: storeId,
      medium,
      price: Number(priceNum.toFixed(2)),
      currency: normalizeCurrency(rec.price, fallbackCurrency),
      shipping_cost: shippingCost,
      in_stock: inStock,
      product_url: buyLink,
    });

    if (quotes.length >= 6) break;
  }

  return quotes;
}

/**
 * Consulta SerpApi (Google Shopping API) usando `PRICE_API_KEY`.
 */
async function fetchPricesFromSerpApi(
  manga: CatalogMangaInput,
  priceApiKey: string
): Promise<{ quotes: StorePriceQuote[]; errorMessage?: string }> {
  const cleanTitle = manga.title.replace(/\s*\([^)]*\)/g, '').trim() || manga.title;
  const volLabel = manga.volume !== null ? ` Tomo ${manga.volume}` : '';
  const searchQuery = manga.search_query || `${cleanTitle}${volLabel} manga`;

  const endpoint = new URL('https://serpapi.com/search.json');
  endpoint.searchParams.set('engine', 'google_shopping');
  endpoint.searchParams.set('q', searchQuery);
  endpoint.searchParams.set('api_key', priceApiKey);
  endpoint.searchParams.set('hl', 'es');
  endpoint.searchParams.set(
    'gl',
    manga.region === 'MX' ? 'mx' : manga.region === 'ES' ? 'es' : 'us'
  );
  endpoint.searchParams.set('num', '12');

  if (!ALLOWED_EXTERNAL_HOSTS.has(endpoint.hostname)) {
    return { quotes: [], errorMessage: 'Host externo no permitido.' };
  }

  const response = await fetch(endpoint.toString(), {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    return { quotes: [], errorMessage: `SerpApi respondió con estado ${response.status}.` };
  }

  const data = (await response.json()) as Record<string, unknown>;
  if (typeof data.error === 'string' && data.error.trim()) {
    return { quotes: [], errorMessage: data.error.trim() };
  }

  return {
    quotes: parseSerpApiShoppingResults(data, manga.region, manga.currency),
  };
}

/**
 * Respaldo digital con Google Books API si no existe `PRICE_API_KEY`
 * o si SerpApi no devolvió resultados de tiendas físicas.
 */
async function fetchPricesFromGoogleBooks(
  manga: CatalogMangaInput,
  googleApiKey?: string
): Promise<StorePriceQuote[]> {
  const cleanTitle = manga.title.replace(/\s*\([^)]*\)/g, '').trim() || manga.title;
  const volLabel = manga.volume !== null ? ` Vol. ${manga.volume}` : '';

  const endpoint = new URL('https://www.googleapis.com/books/v1/volumes');
  endpoint.searchParams.set('q', manga.search_query || `${cleanTitle}${volLabel} manga`);
  endpoint.searchParams.set('maxResults', '5');
  if (googleApiKey) endpoint.searchParams.set('key', googleApiKey);

  if (!ALLOWED_EXTERNAL_HOSTS.has(endpoint.hostname)) {
    return [];
  }

  const response = await fetch(endpoint.toString(), {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) return [];

  const data = (await response.json()) as { items?: Array<Record<string, any>> };
  const items = Array.isArray(data?.items) ? data.items : [];

  for (const item of items) {
    const sale = item?.saleInfo;
    const priceObj = sale?.retailPrice || sale?.listPrice;
    const buyUrl = sale?.buyLink || item?.volumeInfo?.infoLink;
    if (
      priceObj &&
      typeof priceObj.amount === 'number' &&
      priceObj.amount > 0 &&
      isSafeHttpUrl(buyUrl)
    ) {
      return [
        {
          store_id: 'google-play-books',
          medium: 'digital',
          price: Number(priceObj.amount.toFixed(2)),
          currency: normalizeCurrency(String(priceObj.currencyCode || ''), manga.currency),
          shipping_cost: 0,
          in_stock: true,
          product_url: buyUrl,
        },
      ];
    }
  }

  return [];
}

async function fetchStoreQuotesForManga(
  manga: CatalogMangaInput,
  priceApiKey?: string,
  googleBooksKey?: string
): Promise<{ quotes: StorePriceQuote[]; provider: 'serpapi-google-shopping' | 'google-books-fallback' | 'none'; warning?: string }> {
  try {
    if (priceApiKey) {
      const { quotes: serpQuotes, errorMessage } = await fetchPricesFromSerpApi(manga, priceApiKey);
      if (serpQuotes.length > 0) {
        return { quotes: serpQuotes, provider: 'serpapi-google-shopping' };
      }
      if (errorMessage) {
        const gbQuotes = await fetchPricesFromGoogleBooks(manga, googleBooksKey);
        return {
          quotes: gbQuotes,
          provider: gbQuotes.length > 0 ? 'google-books-fallback' : 'none',
          warning: errorMessage,
        };
      }
    }

    const gbQuotes = await fetchPricesFromGoogleBooks(manga, googleBooksKey);
    return {
      quotes: gbQuotes,
      provider: gbQuotes.length > 0 ? 'google-books-fallback' : 'none',
    };
  } catch (err) {
    return {
      quotes: [],
      provider: 'none',
      warning: err instanceof Error ? err.message : 'Error consultando proveedor externo.',
    };
  }
}

function sanitizeSingleMangaPayload(body: Record<string, unknown>): CatalogMangaInput | null {
  const rawTitle = typeof body.title === 'string'
    ? body.title.trim().slice(0, 140)
    : typeof body.series_title === 'string'
      ? body.series_title.trim().slice(0, 140)
      : '';

  const rawSeriesId =
    typeof body.series_id === 'string' && body.series_id.trim()
      ? body.series_id.trim().slice(0, 120)
      : typeof body.slug === 'string' && body.slug.trim()
        ? slugifyId(body.slug)
        : typeof body.manga_slug === 'string' && body.manga_slug.trim()
          ? slugifyId(body.manga_slug)
          : slugifyId(rawTitle);

  if (!rawSeriesId || !/^[a-z0-9._-]{1,120}$/i.test(rawSeriesId)) return null;

  const title = rawTitle || rawSeriesId.replace(/-/g, ' ');

  let vol: number | null = 1;
  if (body.volume === null) {
    vol = null;
  } else if (typeof body.volume === 'number' && Number.isFinite(body.volume)) {
    vol = Math.min(500, Math.max(0, Math.floor(body.volume)));
  } else if (typeof body.volume_number === 'number' && Number.isFinite(body.volume_number)) {
    vol = Math.min(500, Math.max(0, Math.floor(body.volume_number)));
  }

  const region: PriceRegion =
    body.region === 'MX' || body.region === 'LATAM' ? body.region : 'ES';

  const rawCurrency =
    typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : '';
  const currency: PriceCurrency = ALLOWED_CURRENCIES.has(rawCurrency as PriceCurrency)
    ? (rawCurrency as PriceCurrency)
    : defaultCurrencyForRegion(region);

  const searchQuery =
    typeof body.search_query === 'string' && body.search_query.trim()
      ? body.search_query.trim().slice(0, 180)
      : undefined;

  return {
    series_id: rawSeriesId,
    title: title.replace(/\s*\([^)]*\)/g, '').trim() || title,
    search_query: searchQuery,
    volume: vol,
    region,
    currency,
  };
}

function sanitizeBatchList(rawList: unknown): CatalogMangaInput[] {
  if (!Array.isArray(rawList)) return [];
  const cleaned: CatalogMangaInput[] = [];
  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object') continue;
    const parsed = sanitizeSingleMangaPayload(entry as Record<string, unknown>);
    if (parsed) cleaned.push(parsed);
  }
  return cleaned;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const cronSecret = Deno.env.get('CRON_SECRET');
  const priceApiKey = Deno.env.get('PRICE_API_KEY');
  const googleBooksKey = Deno.env.get('GOOGLE_BOOKS_API_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    return Response.json(
      { ok: false, error: 'Faltan variables de entorno SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.' },
      { status: 500, headers: CORS_HEADERS }
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  // Leer body opcional (soporta peticiones vacías desde pg_cron / pg_net)
  let rawBody: Record<string, unknown> | null = null;
  if (req.method === 'POST') {
    try {
      const text = (await req.text()).trim();
      if (text) {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          rawBody = parsed as Record<string, unknown>;
        }
      }
    } catch {
      rawBody = null;
    }
  }

  const requestedMode = typeof rawBody?.mode === 'string' ? rawBody.mode.trim() : '';
  const singleItemInput =
    requestedMode !== 'batch_all' && rawBody
      ? sanitizeSingleMangaPayload(rawBody)
      : null;

  const isIndividualMode = Boolean(singleItemInput);

  // Autenticación:
  // - Privilegiados: SUPABASE_SERVICE_ROLE_KEY, CRON_SECRET, o un usuario presente en `public.admins`.
  // - Modo individual no privilegiado: acepta SUPABASE_ANON_KEY / usuario autenticado (con caché 24h).
  const authHeader = req.headers.get('Authorization') || '';
  const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  const apiKeyHeader = (req.headers.get('apikey') || '').trim();
  const cronHeader = (req.headers.get('x-cron-secret') || '').trim();

  let isAdminUser = false;
  let hasAuthenticatedUser = false;

  if (bearerToken && bearerToken !== serviceRoleKey && bearerToken !== supabaseAnonKey) {
    const { data: userData, error: userError } = await supabase.auth.getUser(bearerToken);
    if (!userError && userData?.user?.id) {
      hasAuthenticatedUser = true;
      const { data: adminRow } = await supabase
        .from('admins')
        .select('user_id')
        .eq('user_id', userData.user.id)
        .maybeSingle();
      isAdminUser = Boolean(adminRow?.user_id === userData.user.id);
    }
  }

  const isPrivilegedCaller =
    bearerToken === serviceRoleKey ||
    (Boolean(cronSecret) && (bearerToken === cronSecret || cronHeader === cronSecret)) ||
    isAdminUser;

  const isIndividualAuthorized =
    isPrivilegedCaller ||
    hasAuthenticatedUser ||
    (Boolean(supabaseAnonKey) &&
      (bearerToken === supabaseAnonKey || apiKeyHeader === supabaseAnonKey));

  if (isIndividualMode ? !isIndividualAuthorized : !isPrivilegedCaller) {
    return Response.json(
      { ok: false, error: 'No autorizado para ejecutar este modo en update-manga-prices.' },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  // Regiones objetivo para modo lote
  const rawRegions = Array.isArray(rawBody?.regions)
    ? rawBody.regions.filter(
        (r): r is PriceRegion => r === 'ES' || r === 'MX' || r === 'LATAM'
      )
    : rawBody?.region === 'ES' || rawBody?.region === 'MX' || rawBody?.region === 'LATAM'
      ? [rawBody.region as PriceRegion]
      : (['ES', 'LATAM'] as PriceRegion[]);
  const targetRegions: PriceRegion[] =
    rawRegions.length > 0 ? Array.from(new Set(rawRegions)) : ['ES', 'LATAM'];

  // Lista objetivo
  let catalogToSync: CatalogMangaInput[] = [];
  if (isIndividualMode && singleItemInput) {
    catalogToSync = [singleItemInput];
  } else if (rawBody && Array.isArray(rawBody.mangas) && rawBody.mangas.length > 0) {
    catalogToSync = sanitizeBatchList(rawBody.mangas);
  } else {
    catalogToSync = buildCatalogBatchForRegions(targetRegions);
  }

  if (catalogToSync.length === 0) {
    catalogToSync = buildCatalogBatchForRegions(targetRegions);
  }

  const forceRefresh = Boolean(isPrivilegedCaller && rawBody?.force === true);
  const rotateByStaleness = !isIndividualMode && rawBody?.stale_first !== false;

  // Consultar filas existentes para aplicar caché de 24h (individual) o rotación por antigüedad (lote)
  const targetSeriesIds = Array.from(new Set(catalogToSync.map((m) => m.series_id)));
  const newestByKeyMs = new Map<string, number>();

  for (let i = 0; i < targetSeriesIds.length; i += 50) {
    const idChunk = targetSeriesIds.slice(i, i + 50);
    const { data: existingRows, error: selectError } = await supabase
      .from('manga_prices')
      .select('series_id, volume, region, verified_at')
      .in('series_id', idChunk);

    if (selectError) {
      return Response.json(
        { ok: false, error: `Error al consultar manga_prices: ${selectError.message}` },
        { status: 500, headers: CORS_HEADERS }
      );
    }

    for (const row of (existingRows || []) as Array<Partial<ExistingPriceRow>>) {
      const sid = typeof row.series_id === 'string' ? row.series_id : '';
      if (!sid) continue;
      const rowVol = row.volume === null || row.volume === undefined ? null : Number(row.volume);
      const reg =
        row.region === 'ES' || row.region === 'MX' || row.region === 'LATAM'
          ? row.region
          : null;
      if (!reg) continue;
      const verifiedMs = typeof row.verified_at === 'string' ? Date.parse(row.verified_at) : 0;
      if (!Number.isFinite(verifiedMs) || verifiedMs <= 0) continue;

      const composite = `${sid}::${rowVol === null ? 'null' : rowVol}::${reg}`;
      const prev = newestByKeyMs.get(composite) ?? 0;
      if (verifiedMs > prev) {
        newestByKeyMs.set(composite, verifiedMs);
      }
    }
  }

  const nowMs = Date.now();
  if (isIndividualMode && singleItemInput) {
    const singleKey = `${singleItemInput.series_id}::${
      singleItemInput.volume === null ? 'null' : singleItemInput.volume
    }::${singleItemInput.region}`;
    const newestMs = newestByKeyMs.get(singleKey) ?? 0;
    if (!forceRefresh && newestMs > 0 && nowMs - newestMs < STALE_THRESHOLD_MS) {
      return Response.json(
        {
          ok: true,
          mode: 'individual',
          provider: priceApiKey ? 'serpapi-google-shopping' : 'google-books-fallback',
          hasPriceApiKey: Boolean(priceApiKey),
          skipped: true,
          reason: 'fresh_cache',
          processedMangas: 1,
          upsertedOffers: 0,
          timestamp: new Date().toISOString(),
        },
        { status: 200, headers: CORS_HEADERS }
      );
    }
  } else if (rotateByStaleness) {
    const candidates = catalogToSync.filter((m) => {
      if (forceRefresh) return true;
      const key = `${m.series_id}::${m.volume === null ? 'null' : m.volume}::${m.region}`;
      const newestMs = newestByKeyMs.get(key) ?? 0;
      return newestMs === 0 || nowMs - newestMs >= STALE_THRESHOLD_MS;
    });

    candidates.sort((a, b) => {
      const keyA = `${a.series_id}::${a.volume === null ? 'null' : a.volume}::${a.region}`;
      const keyB = `${b.series_id}::${b.volume === null ? 'null' : b.volume}::${b.region}`;
      const tsA = newestByKeyMs.get(keyA) ?? 0;
      const tsB = newestByKeyMs.get(keyB) ?? 0;
      return tsA - tsB;
    });

    catalogToSync = candidates;
  }

  // Opcional: limitar tamaño del lote por llamada (útil para cuidar el límite mensual de SerpApi)
  const rawLimit =
    typeof rawBody?.limit === 'number' && Number.isFinite(rawBody.limit) && rawBody.limit > 0
      ? Math.min(catalogToSync.length, Math.floor(rawBody.limit))
      : null;
  if (!isIndividualMode && rawLimit !== null) {
    catalogToSync = catalogToSync.slice(0, rawLimit);
  }

  if (!isIndividualMode && catalogToSync.length === 0) {
    return Response.json(
      {
        ok: true,
        mode: 'batch_all',
        provider: priceApiKey ? 'serpapi-google-shopping' : 'google-books-fallback',
        hasPriceApiKey: Boolean(priceApiKey),
        skipped: true,
        reason: 'all_fresh',
        processedMangas: 0,
        upsertedOffers: 0,
        warnings: [],
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: CORS_HEADERS }
    );
  }

  // Consultar proveedor externo por lotes para respetar límites de tasa
  const dedupedPayloads = new Map<string, MangaPriceUpsertRow>();
  const warnings: string[] = [];
  let usedProvider: 'serpapi-google-shopping' | 'google-books-fallback' | 'none' = priceApiKey
    ? 'serpapi-google-shopping'
    : 'google-books-fallback';

  const nowIso = new Date().toISOString();

  for (let i = 0; i < catalogToSync.length; i += BATCH_SIZE) {
    const batch = catalogToSync.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async (manga) => {
        const res = await fetchStoreQuotesForManga(manga, priceApiKey, googleBooksKey);
        return { manga, ...res };
      })
    );

    for (const { manga, quotes, provider, warning } of batchResults) {
      if (warning && warnings.length < 5) {
        warnings.push(`${manga.title}: ${warning}`);
      }
      if (provider === 'google-books-fallback' && !priceApiKey) {
        usedProvider = 'google-books-fallback';
      }

      for (const quote of quotes) {
        const volKey = manga.volume === null ? 'null' : String(manga.volume);
        const compositeKey = `${manga.series_id}::${volKey}::${quote.store_id}::${quote.medium}::${manga.region}`;

        dedupedPayloads.set(compositeKey, {
          series_id: manga.series_id,
          series_title: manga.title,
          volume: manga.volume,
          store_id: quote.store_id,
          medium: quote.medium,
          region: manga.region,
          price: quote.price,
          currency: quote.currency,
          shipping_cost: quote.shipping_cost,
          in_stock: quote.in_stock,
          product_url: quote.product_url,
          verified_at: nowIso,
        });
      }
    }

    if (i + BATCH_SIZE < catalogToSync.length) {
      await sleep(BATCH_PAUSE_MS);
    }
  }

  const upsertPayloads = Array.from(dedupedPayloads.values());

  if (upsertPayloads.length > 0) {
    for (let i = 0; i < upsertPayloads.length; i += 100) {
      const chunk = upsertPayloads.slice(i, i + 100);
      const { error: upsertError } = await supabase
        .from('manga_prices')
        .upsert(chunk, {
          onConflict: 'series_id,volume,store_id,medium,region',
        });

      if (upsertError) {
        return Response.json(
          {
            ok: false,
            error: `Error al guardar precios en manga_prices: ${upsertError.message}`,
          },
          { status: 500, headers: CORS_HEADERS }
        );
      }
    }
  }

  return Response.json(
    {
      ok: true,
      mode: isIndividualMode ? 'individual' : 'batch_all',
      provider: usedProvider,
      hasPriceApiKey: Boolean(priceApiKey),
      skipped: false,
      processedMangas: catalogToSync.length,
      upsertedOffers: upsertPayloads.length,
      warnings,
      timestamp: nowIso,
    },
    { status: 200, headers: CORS_HEADERS }
  );
});
