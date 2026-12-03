import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface CatalogMangaInput {
  manga_slug: string;
  title: string;
  volume_number?: number;
  region?: 'ES' | 'MX' | 'LATAM';
  currency?: string;
}

interface ExistingPriceRow {
  id: string;
  manga_slug: string;
  volume_number: number;
  store_name: string;
  current_price: number;
  previous_price: number | null;
  currency: string;
  buy_url: string;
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

const DEFAULT_CATALOG_MANGAS: CatalogMangaInput[] = [
  { manga_slug: 'slam-dunk', title: 'Slam Dunk', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'haikyu', title: 'Haikyu!!', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'blue-lock', title: 'Blue Lock', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'one-piece', title: 'One Piece', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'sakamoto-days', title: 'Sakamoto Days', volume_number: 1, region: 'ES', currency: 'EUR' },
  { manga_slug: 'dandadan', title: 'Dandadan', volume_number: 1, region: 'ES', currency: 'EUR' },
];

const MAX_ITEMS_PER_RUN = 25;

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
  const volNum = manga.volume_number ?? 1;
  const searchQuery = `${manga.title} Tomo ${volNum} manga`;
  const region = manga.region || 'ES';

  const endpoint = new URL('https://serpapi.com/search.json');
  endpoint.searchParams.set('engine', 'google_shopping');
  endpoint.searchParams.set('q', searchQuery);
  endpoint.searchParams.set('api_key', priceApiKey);
  endpoint.searchParams.set('hl', 'es');
  endpoint.searchParams.set('gl', region === 'MX' ? 'mx' : region === 'ES' ? 'es' : 'us');
  endpoint.searchParams.set('num', '12');

  if (!ALLOWED_EXTERNAL_HOSTS.has(endpoint.hostname)) {
    return [];
  }

  const response = await fetch(endpoint.toString(), {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`SerpApi respondió con estado ${response.status}`);
  }

  const data = (await response.json()) as Record<string, unknown>;
  return parseSerpApiShoppingResults(data, manga.currency || (region === 'ES' ? 'EUR' : region === 'MX' ? 'MXN' : 'USD'));
}

/**
 * Respaldo opcional usando Google Books API si no se configuró `PRICE_API_KEY`.
 */
async function fetchPricesFromGoogleBooks(
  manga: CatalogMangaInput,
  googleApiKey?: string
): Promise<StorePriceQuote[]> {
  const volNum = manga.volume_number ?? 1;
  const endpoint = new URL('https://www.googleapis.com/books/v1/volumes');
  endpoint.searchParams.set('q', `${manga.title} Vol. ${volNum} manga`);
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

function sanitizeIncomingCatalog(rawList: unknown): CatalogMangaInput[] {
  if (!Array.isArray(rawList)) return [];
  const cleaned: CatalogMangaInput[] = [];

  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const rawTitle = typeof item.title === 'string' ? item.title.trim().slice(0, 140) : '';
    const rawSlug =
      typeof item.manga_slug === 'string' ? slugifyTitle(item.manga_slug) : slugifyTitle(rawTitle);

    if (!rawSlug || !rawTitle) continue;

    const rawVol =
      typeof item.volume_number === 'number' && Number.isFinite(item.volume_number)
        ? Math.max(0, Math.floor(item.volume_number))
        : 1;

    const region =
      item.region === 'ES' || item.region === 'MX' || item.region === 'LATAM'
        ? item.region
        : 'ES';

    cleaned.push({
      manga_slug: rawSlug,
      title: rawTitle,
      volume_number: rawVol,
      region,
      currency: typeof item.currency === 'string' ? item.currency.trim().toUpperCase().slice(0, 6) : undefined,
    });

    if (cleaned.length >= MAX_ITEMS_PER_RUN) break;
  }

  return cleaned;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const cronSecret = Deno.env.get('CRON_SECRET');
  const priceApiKey = Deno.env.get('PRICE_API_KEY');
  const googleBooksKey = Deno.env.get('GOOGLE_BOOKS_API_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    return Response.json(
      { ok: false, error: 'Faltan variables de entorno SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.' },
      { status: 500, headers: CORS_HEADERS }
    );
  }

  // Verificar autorización mediante service role o secreto de cron
  const authHeader = req.headers.get('Authorization') || '';
  const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  const isAuthorized =
    bearerToken === serviceRoleKey ||
    (Boolean(cronSecret) && bearerToken === cronSecret);

  if (!isAuthorized) {
    return Response.json(
      { ok: false, error: 'No autorizado para ejecutar update-manga-prices.' },
      { status: 401, headers: CORS_HEADERS }
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  // 1. Leer lista de mangas desde el body JSON o usar catálogo base
  let catalogToSync: CatalogMangaInput[] = [];
  if (req.method === 'POST') {
    try {
      const body = (await req.json()) as { mangas?: unknown };
      catalogToSync = sanitizeIncomingCatalog(body?.mangas);
    } catch {
      catalogToSync = [];
    }
  }

  if (catalogToSync.length === 0) {
    catalogToSync = DEFAULT_CATALOG_MANGAS;
  }

  // 2. Consultar precios actuales almacenados para preservar `previous_price` antes del .upsert()
  const targetSlugs = Array.from(new Set(catalogToSync.map((m) => m.manga_slug)));
  const { data: existingRows, error: selectError } = await supabase
    .from('manga_prices')
    .select('manga_slug, volume_number, store_name, current_price, previous_price')
    .in('manga_slug', targetSlugs);

  if (selectError) {
    return Response.json(
      { ok: false, error: `Error al consultar precios existentes: ${selectError.message}` },
      { status: 500, headers: CORS_HEADERS }
    );
  }

  const existingByCompositeKey = new Map<
    string,
    Pick<ExistingPriceRow, 'current_price' | 'previous_price'>
  >();

  for (const row of (existingRows || []) as Array<Partial<ExistingPriceRow>>) {
    if (!row.manga_slug || !row.store_name || typeof row.current_price !== 'number') continue;
    const vol = typeof row.volume_number === 'number' ? row.volume_number : 1;
    existingByCompositeKey.set(`${row.manga_slug}::${vol}::${row.store_name}`, {
      current_price: Number(row.current_price),
      previous_price:
        row.previous_price !== null && row.previous_price !== undefined
          ? Number(row.previous_price)
          : null,
    });
  }

  // 3. Consultar API externa (SerpApi Google Shopping con PRICE_API_KEY o respaldo Google Books)
  const upsertPayloads: Array<{
    manga_slug: string;
    volume_number: number;
    store_name: string;
    current_price: number;
    previous_price: number | null;
    currency: string;
    buy_url: string;
    updated_at: string;
  }> = [];
  const errors: Array<{ manga_slug: string; reason: string }> = [];
  const nowIso = new Date().toISOString();

  for (const manga of catalogToSync) {
    const volNum = manga.volume_number ?? 1;
    try {
      const quotes = priceApiKey
        ? await fetchPricesFromSerpApi(manga, priceApiKey)
        : await fetchPricesFromGoogleBooks(manga, googleBooksKey);

      for (const quote of quotes) {
        const key = `${manga.manga_slug}::${volNum}::${quote.store_name}`;
        const existing = existingByCompositeKey.get(key);

        let nextPreviousPrice: number | null = null;
        if (existing) {
          const oldCents = Math.round(existing.current_price * 100);
          const newCents = Math.round(quote.current_price * 100);
          // Antes de sobrescribir current_price, guardamos el precio anterior en previous_price
          nextPreviousPrice =
            oldCents !== newCents ? existing.current_price : existing.previous_price;
        }

        upsertPayloads.push({
          manga_slug: manga.manga_slug,
          volume_number: volNum,
          store_name: quote.store_name,
          current_price: quote.current_price,
          previous_price: nextPreviousPrice,
          currency: quote.currency,
          buy_url: quote.buy_url,
          updated_at: nowIso,
        });
      }
    } catch (err) {
      errors.push({
        manga_slug: manga.manga_slug,
        reason: err instanceof Error ? err.message : 'Error consultando proveedor externo',
      });
    }
  }

  // 4. Hacer .upsert() con SUPABASE_SERVICE_ROLE_KEY sobre (manga_slug, volume_number, store_name)
  if (upsertPayloads.length > 0) {
    const { error: upsertError } = await supabase
      .from('manga_prices')
      .upsert(upsertPayloads, {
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

  return Response.json(
    {
      ok: true,
      provider: priceApiKey ? 'serpapi-google-shopping' : 'google-books-fallback',
      processedMangas: catalogToSync.length,
      upsertedOffers: upsertPayloads.length,
      errors,
      timestamp: nowIso,
    },
    { status: 200, headers: CORS_HEADERS }
  );
});
