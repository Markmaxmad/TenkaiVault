import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface CatalogMangaInput {
  manga_slug: string;
  title: string;
  search_query?: string;
  volume_number: number;
  region: 'ES' | 'MX' | 'LATAM';
  currency: string;
}

interface ExistingPriceRow {
  manga_slug: string;
  volume_number: number;
  store_name: string;
  current_price: number;
  previous_price: number | null;
  updated_at: string;
}

interface StorePriceQuote {
  store_name: string;
  current_price: number;
  currency: string;
  buy_url: string;
}

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'serpapi.com',
  'www.googleapis.com',
]);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

const BATCH_SIZE = 5;
const BATCH_PAUSE_MS = 500;
const STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000; // 24 horas

/**
 * Los 50 títulos principales de MANGA_CATALOG sincronizados en modo masivo (`batch_all`).
 */
const MANGA_CATALOG_50: CatalogMangaInput[] = [
  // Shōnen (20)
  { manga_slug: 'one-piece', title: 'One Piece', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'jujutsu-kaisen', title: 'Jujutsu Kaisen', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'kimetsu-no-yaiba', title: 'Kimetsu no Yaiba', search_query: 'Demon Slayer Kimetsu no Yaiba Vol 1 manga', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'my-hero-academia', title: 'My Hero Academia', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'tokyo-revengers', title: 'Tokyo Revengers', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'chainsaw-man', title: 'Chainsaw Man', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'dandadan', title: 'Dandadan', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'spy-x-family', title: 'Spy × Family', search_query: 'Spy x Family Vol 1 manga', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'frieren-beyond-journey-s-end', title: "Frieren: Beyond Journey's End", volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'sakamoto-days', title: 'Sakamoto Days', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'attack-on-titan', title: 'Attack on Titan', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'hunter-x-hunter', title: 'Hunter × Hunter', search_query: 'Hunter x Hunter Vol 1 manga', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'kaiju-no-8', title: 'Kaiju No. 8', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'black-clover', title: 'Black Clover', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'bleach', title: 'Bleach', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'naruto', title: 'Naruto', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'dragon-ball-super', title: 'Dragon Ball Super', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'dr-stone', title: 'Dr. Stone', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'kagurabachi', title: 'Kagurabachi', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'yomi-no-tsugai', title: 'Yomi no Tsugai', search_query: 'Yomi no Tsugai Daemons of the Shadow Realm Vol 1 manga', volume_number: 1, region: 'ES', currency: 'EUR' },

  // Deportes (15)
  { manga_slug: 'blue-lock', title: 'Blue Lock', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'haikyu', title: 'Haikyu!!', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'slam-dunk', title: 'Slam Dunk', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'ao-ashi', title: 'Ao Ashi', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'hajime-no-ippo', title: 'Hajime no Ippo', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'captain-tsubasa', title: 'Captain Tsubasa', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'major-major-2nd', title: 'Major / Major 2nd', search_query: 'Major 2nd Vol 1 manga', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'the-prince-of-tennis', title: 'The Prince of Tennis', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'ace-of-diamond', title: 'Ace of Diamond', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'kuroko-s-basketball', title: "Kuroko's Basketball", volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'yowamushi-pedal', title: 'Yowamushi Pedal', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'eyeshield-21', title: 'Eyeshield 21', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'ahiru-no-sora', title: 'Ahiru no Sora', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'medalist', title: 'Medalist', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'oblivion-battery', title: 'Oblivion Battery', volume_number: 1, region: 'ES', currency: 'EUR' },

  // Comedia Romántica (15)
  { manga_slug: 'blue-box', title: 'Blue Box', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'the-fragrant-flower-blooms-with-dignity', title: 'The Fragrant Flower Blooms with Dignity', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'kaguya-sama-love-is-war', title: 'Kaguya-sama: Love Is War', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'the-quintessential-quintuplets', title: 'The Quintessential Quintuplets', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'komi-can-t-communicate', title: "Komi Can't Communicate", volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'my-dress-up-darling', title: 'My Dress-Up Darling', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'rent-a-girlfriend', title: 'Rent-A-Girlfriend', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'horimiya', title: 'Horimiya', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'wotakoi-love-is-hard-for-otaku', title: 'Wotakoi: Love Is Hard for Otaku', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'kimi-ni-todoke-from-me-to-you', title: 'Kimi ni Todoke: From Me to You', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'the-dangers-in-my-heart', title: 'The Dangers in My Heart', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'don-t-toy-with-me-miss-nagatoro', title: "Don't Toy with Me, Miss Nagatoro", volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'teasing-master-takagi-san', title: 'Teasing Master Takagi-san', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'my-love-story-with-yamada-kun-at-lv999', title: 'My Love Story with Yamada-kun at Lv999', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'fly-me-to-the-moon', title: 'Fly Me to the Moon', volume_number: 1, region: 'ES', currency: 'EUR' },

  // Seinen (15)
  { manga_slug: 'berserk', title: 'Berserk', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'vinland-saga', title: 'Vinland Saga', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'vagabond', title: 'Vagabond', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'monster', title: 'Monster', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'kingdom', title: 'Kingdom', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'tokyo-ghoul', title: 'Tokyo Ghoul', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'goodnight-punpun', title: 'Goodnight Punpun', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: '20th-century-boys', title: '20th Century Boys', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'dorohedoro', title: 'Dorohedoro', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'golden-kamuy', title: 'Golden Kamuy', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'witch-hat-atelier', title: 'Witch Hat Atelier', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'pluto', title: 'Pluto', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'hellsing', title: 'Hellsing', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'gantz', title: 'Gantz', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'blame', title: 'Blame!', volume_number: 1, region: 'ES', currency: 'EUR' },
];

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

function slugifyTitle(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/×/g, 'x')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function normalizeCurrency(rawPriceText: unknown, fallbackCurrency = 'USD'): string {
  if (typeof rawPriceText !== 'string') return fallbackCurrency.toUpperCase();
  const upper = rawPriceText.toUpperCase();
  if (upper.includes('€') || upper.includes('EUR')) return 'EUR';
  if (upper.includes('MX$') || upper.includes('MXN')) return 'MXN';
  if (upper.includes('$') || upper.includes('USD')) return 'USD';
  return fallbackCurrency.toUpperCase();
}

function defaultCurrencyForRegion(region: 'ES' | 'MX' | 'LATAM'): string {
  if (region === 'ES') return 'EUR';
  if (region === 'MX') return 'MXN';
  return 'USD';
}

function parseSerpApiShoppingResults(
  json: Record<string, unknown>,
  fallbackCurrency: string
): StorePriceQuote[] {
  const rawList = Array.isArray(json.shopping_results) ? json.shopping_results : [];
  const quotes: StorePriceQuote[] = [];
  const seenStores = new Set<string>();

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

    const storeKey = storeRaw.toLowerCase();
    if (seenStores.has(storeKey)) continue;
    seenStores.add(storeKey);

    quotes.push({
      store_name: storeRaw.slice(0, 80),
      current_price: Number(priceNum.toFixed(2)),
      currency: normalizeCurrency(rec.price, fallbackCurrency),
      buy_url: buyLink,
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
): Promise<StorePriceQuote[]> {
  const searchQuery =
    manga.search_query || `${manga.title} Tomo ${manga.volume_number} manga`;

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
    return [];
  }

  const response = await fetch(endpoint.toString(), {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    return [];
  }

  const data = (await response.json()) as Record<string, unknown>;
  return parseSerpApiShoppingResults(data, manga.currency);
}

/**
 * Respaldo silencioso usando Google Books API si no existe `PRICE_API_KEY`
 * o si una consulta no devuelve tiendas físicas.
 */
async function fetchPricesFromGoogleBooks(
  manga: CatalogMangaInput,
  googleApiKey?: string
): Promise<StorePriceQuote[]> {
  const endpoint = new URL('https://www.googleapis.com/books/v1/volumes');
  endpoint.searchParams.set(
    'q',
    manga.search_query || `${manga.title} Vol. ${manga.volume_number} manga`
  );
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
          store_name: 'Google Play Libros',
          current_price: Number(priceObj.amount.toFixed(2)),
          currency: String(priceObj.currencyCode || manga.currency || 'USD').toUpperCase(),
          buy_url: buyUrl,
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
): Promise<StorePriceQuote[]> {
  try {
    if (priceApiKey) {
      const serpQuotes = await fetchPricesFromSerpApi(manga, priceApiKey);
      if (serpQuotes.length > 0) return serpQuotes;
    }
    return await fetchPricesFromGoogleBooks(manga, googleBooksKey);
  } catch {
    return [];
  }
}

function sanitizeSingleMangaPayload(body: Record<string, unknown>): CatalogMangaInput | null {
  const rawTitle = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
  const rawSlugInput =
    typeof body.slug === 'string'
      ? body.slug
      : typeof body.manga_slug === 'string'
        ? body.manga_slug
        : rawTitle;
  const cleanSlug = slugifyTitle(rawSlugInput);

  if (!cleanSlug || !/^[a-z0-9-]{1,120}$/.test(cleanSlug)) return null;

  const title = rawTitle || cleanSlug.replace(/-/g, ' ');
  const volNum =
    typeof body.volume_number === 'number' && Number.isFinite(body.volume_number)
      ? Math.min(500, Math.max(0, Math.floor(body.volume_number)))
      : 1;

  const region: 'ES' | 'MX' | 'LATAM' =
    body.region === 'MX' || body.region === 'LATAM' ? body.region : 'ES';
  const currency =
    typeof body.currency === 'string' && /^[A-Za-z]{3}$/.test(body.currency.trim())
      ? body.currency.trim().toUpperCase()
      : defaultCurrencyForRegion(region);

  return {
    manga_slug: cleanSlug,
    title: title.replace(/\s*\([^)]*\)/g, '').trim() || title,
    volume_number: volNum,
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

  // Leer body opcional (sin fallar si la petición viene vacía desde pg_net / Cron)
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

  // Verificar credenciales según el modo:
  // - Modo masivo (batch_all / Cron): exclusivo para SUPABASE_SERVICE_ROLE_KEY o CRON_SECRET.
  // - Modo individual (bajo demanda desde frontend): acepta también SUPABASE_ANON_KEY o JWT de usuario válido.
  const authHeader = req.headers.get('Authorization') || '';
  const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  const apiKeyHeader = (req.headers.get('apikey') || '').trim();

  const isPrivilegedCaller =
    bearerToken === serviceRoleKey ||
    (Boolean(cronSecret) && bearerToken === cronSecret);

  let isIndividualAuthorized = isPrivilegedCaller;
  if (!isIndividualAuthorized && isIndividualMode) {
    if (
      Boolean(supabaseAnonKey) &&
      (bearerToken === supabaseAnonKey || apiKeyHeader === supabaseAnonKey)
    ) {
      isIndividualAuthorized = true;
    } else if (bearerToken) {
      const { data: userData, error: userError } = await supabase.auth.getUser(bearerToken);
      if (!userError && userData?.user) {
        isIndividualAuthorized = true;
      }
    }
  }

  if (isIndividualMode ? !isIndividualAuthorized : !isPrivilegedCaller) {
    return Response.json(
      { ok: false, error: 'No autorizado para ejecutar este modo en update-manga-prices.' },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  // Determinar lista a procesar según modo
  let catalogToSync: CatalogMangaInput[] = [];
  if (isIndividualMode && singleItemInput) {
    catalogToSync = [singleItemInput];
  } else if (rawBody && Array.isArray(rawBody.mangas) && rawBody.mangas.length > 0) {
    catalogToSync = sanitizeBatchList(rawBody.mangas);
  } else {
    catalogToSync = MANGA_CATALOG_50;
  }

  if (catalogToSync.length === 0) {
    catalogToSync = MANGA_CATALOG_50;
  }

  // Consultar precios existentes para:
  // 1) Proteger contra consultas repetidas (<24h) en modo individual bajo demanda
  // 2) Preservar `previous_price` solo cuando `current_price` realmente cambia
  const targetSlugs = Array.from(new Set(catalogToSync.map((m) => m.manga_slug)));
  const existingByCompositeKey = new Map<
    string,
    Pick<ExistingPriceRow, 'current_price' | 'previous_price' | 'updated_at'>
  >();
  let newestExistingForSingleMs = 0;

  for (let i = 0; i < targetSlugs.length; i += 50) {
    const slugChunk = targetSlugs.slice(i, i + 50);
    const { data: existingRows, error: selectError } = await supabase
      .from('manga_prices')
      .select('manga_slug, volume_number, store_name, current_price, previous_price, updated_at')
      .in('manga_slug', slugChunk);

    if (selectError) {
      return Response.json(
        { ok: false, error: `Error al consultar manga_prices: ${selectError.message}` },
        { status: 500, headers: CORS_HEADERS }
      );
    }

    for (const row of (existingRows || []) as Array<Partial<ExistingPriceRow>>) {
      if (!row.manga_slug || !row.store_name || typeof row.current_price !== 'number') continue;
      const vol = typeof row.volume_number === 'number' ? row.volume_number : 1;
      const updatedIso = typeof row.updated_at === 'string' ? row.updated_at : '';
      const updatedMs = updatedIso ? Date.parse(updatedIso) : 0;

      if (
        isIndividualMode &&
        singleItemInput &&
        row.manga_slug === singleItemInput.manga_slug &&
        vol === singleItemInput.volume_number &&
        Number.isFinite(updatedMs) &&
        updatedMs > newestExistingForSingleMs
      ) {
        newestExistingForSingleMs = updatedMs;
      }

      existingByCompositeKey.set(`${row.manga_slug}::${vol}::${row.store_name}`, {
        current_price: Number(row.current_price),
        previous_price:
          row.previous_price !== null && row.previous_price !== undefined
            ? Number(row.previous_price)
            : null,
        updated_at: updatedIso,
      });
    }
  }

  // En modo individual desde cliente no privilegiado, si hay datos < 24h evitamos llamadas externas innecesarias
  const forceRefresh = Boolean(isPrivilegedCaller && rawBody?.force === true);
  if (
    isIndividualMode &&
    !forceRefresh &&
    newestExistingForSingleMs > 0 &&
    Date.now() - newestExistingForSingleMs < STALE_THRESHOLD_MS
  ) {
    return Response.json(
      {
        ok: true,
        mode: 'individual',
        skipped: true,
        reason: 'fresh_cache',
        processedMangas: 1,
        upsertedOffers: 0,
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: CORS_HEADERS }
    );
  }

  // Consultar API externa por lotes con pausas de 500ms entre lotes para no saturar la API
  const dedupedPayloads = new Map<
    string,
    {
      manga_slug: string;
      volume_number: number;
      store_name: string;
      current_price: number;
      previous_price: number | null;
      currency: string;
      buy_url: string;
      updated_at: string;
    }
  >();

  const nowIso = new Date().toISOString();

  for (let i = 0; i < catalogToSync.length; i += BATCH_SIZE) {
    const batch = catalogToSync.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async (manga) => {
        const quotes = await fetchStoreQuotesForManga(manga, priceApiKey, googleBooksKey);
        return { manga, quotes };
      })
    );

    for (const { manga, quotes } of batchResults) {
      for (const quote of quotes) {
        const compositeKey = `${manga.manga_slug}::${manga.volume_number}::${quote.store_name}`;
        const existing = existingByCompositeKey.get(compositeKey);

        let nextPreviousPrice: number | null = null;
        if (existing) {
          const oldCents = Math.round(existing.current_price * 100);
          const newCents = Math.round(quote.current_price * 100);
          // Solo guardamos el precio anterior en `previous_price` si el nuevo precio es diferente al actual
          nextPreviousPrice =
            newCents !== oldCents ? existing.current_price : existing.previous_price;
        }

        dedupedPayloads.set(compositeKey, {
          manga_slug: manga.manga_slug,
          volume_number: manga.volume_number,
          store_name: quote.store_name,
          current_price: quote.current_price,
          previous_price: nextPreviousPrice,
          currency: quote.currency,
          buy_url: quote.buy_url,
          updated_at: nowIso,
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
          onConflict: 'manga_slug,volume_number,store_name',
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
      provider: priceApiKey ? 'serpapi-google-shopping' : 'google-books-fallback',
      processedMangas: catalogToSync.length,
      upsertedOffers: upsertPayloads.length,
      timestamp: nowIso,
    },
    { status: 200, headers: CORS_HEADERS }
  );
});
