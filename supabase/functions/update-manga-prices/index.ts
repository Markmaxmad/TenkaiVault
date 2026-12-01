import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface MangaPriceRow {
  id: string;
  manga_id: string;
  store_name: string;
  product_url: string;
  current_price: number;
  previous_price: number | null;
  currency: string;
  in_stock: boolean;
  last_updated: string;
}

interface ProviderPriceQuote {
  price: number;
  currency: string;
  inStock: boolean;
  productUrl?: string;
}

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'www.googleapis.com',
  'api.rainforestapi.com',
  'api.keepa.com',
]);

function isSafeHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function extractIsbnOrAsin(mangaId: string, productUrl: string): {
  isbn: string | null;
  asin: string | null;
} {
  const cleanId = mangaId.replace(/[^0-9Xx]/g, '');
  const isbn = cleanId.length === 10 || cleanId.length === 13 ? cleanId : null;
  const asinMatch = productUrl.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
  return {
    isbn,
    asin: asinMatch?.[1] || null,
  };
}

/**
 * Proveedor 1: Google Books API (compatible por ISBN o por título/consulta).
 * Funciona con o sin clave; si existe GOOGLE_BOOKS_API_KEY la adjunta.
 */
async function fetchGoogleBooksQuote(
  mangaId: string,
  productUrl: string,
  googleApiKey?: string
): Promise<ProviderPriceQuote | null> {
  const { isbn } = extractIsbnOrAsin(mangaId, productUrl);
  let query = '';

  if (isbn) {
    query = `isbn:${isbn}`;
  } else {
    try {
      const urlObj = new URL(productUrl);
      const searchTerm =
        urlObj.searchParams.get('k') ||
        urlObj.searchParams.get('q') ||
        mangaId.replace(/^catalog-/, '').replace(/[-_]+/g, ' ');
      query = `${searchTerm} manga`;
    } catch {
      query = `${mangaId} manga`;
    }
  }

  const targetUrl = new URL('https://www.googleapis.com/books/v1/volumes');
  targetUrl.searchParams.set('q', query);
  targetUrl.searchParams.set('maxResults', '3');
  if (googleApiKey) targetUrl.searchParams.set('key', googleApiKey);

  if (!ALLOWED_EXTERNAL_HOSTS.has(targetUrl.hostname)) return null;

  const res = await fetch(targetUrl.toString(), {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return null;

  const json = await res.json();
  const items = Array.isArray(json?.items) ? json.items : [];
  for (const item of items) {
    const sale = item?.saleInfo;
    const retail = sale?.retailPrice || sale?.listPrice;
    if (retail && typeof retail.amount === 'number' && retail.amount > 0) {
      const safeBuyUrl =
        typeof sale?.buyLink === 'string' && isSafeHttpsUrl(sale.buyLink)
          ? sale.buyLink
          : undefined;
      return {
        price: Number(retail.amount.toFixed(2)),
        currency: String(retail.currencyCode || 'USD').toUpperCase(),
        inStock: sale?.saleability === 'FOR_SALE' || sale?.saleability === 'FREE',
        productUrl: safeBuyUrl,
      };
    }
  }

  return null;
}

/**
 * Proveedor 2: Adaptador modular para Amazon PA-API / Rainforest API / Keepa API
 * usando el secreto `PRICE_API_KEY` configurado en Supabase Edge Function Secrets.
 */
async function fetchMarketplaceQuoteWithPriceApiKey(
  row: MangaPriceRow,
  priceApiKey: string
): Promise<ProviderPriceQuote | null> {
  const { isbn, asin } = extractIsbnOrAsin(row.manga_id, row.product_url);
  const storeLower = row.store_name.toLowerCase();

  // Ejemplo listo para Rainforest API (Amazon) cuando store_name incluye "amazon"
  if (storeLower.includes('amazon') && (asin || isbn)) {
    const endpoint = new URL('https://api.rainforestapi.com/request');
    endpoint.searchParams.set('api_key', priceApiKey);
    endpoint.searchParams.set('type', 'product');
    endpoint.searchParams.set('amazon_domain', row.product_url.includes('amazon.es') ? 'amazon.es' : 'amazon.com');
    if (asin) {
      endpoint.searchParams.set('asin', asin);
    } else if (isbn) {
      endpoint.searchParams.set('gtin', isbn);
    }

    if (!ALLOWED_EXTERNAL_HOSTS.has(endpoint.hostname)) return null;

    const res = await fetch(endpoint.toString(), {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;

    const data = await res.json();
    const buybox = data?.product?.buybox_winner;
    const rawPrice = buybox?.price?.value;
    if (typeof rawPrice === 'number' && rawPrice > 0) {
      return {
        price: Number(rawPrice.toFixed(2)),
        currency: String(buybox?.price?.currency || row.currency || 'USD').toUpperCase(),
        inStock: Boolean(buybox?.availability?.type !== 'out_of_stock'),
        productUrl:
          typeof data?.product?.link === 'string' && isSafeHttpsUrl(data.product.link)
            ? data.product.link
            : undefined,
      };
    }
  }

  // Fallback a Keepa API por ISBN/ASIN si PRICE_API_KEY es una clave de Keepa
  if ((asin || isbn) && Deno.env.get('PRICE_PROVIDER') === 'keepa') {
    const keepaUrl = new URL('https://api.keepa.com/product');
    keepaUrl.searchParams.set('key', priceApiKey);
    keepaUrl.searchParams.set('domain', row.product_url.includes('amazon.es') ? '9' : '1');
    keepaUrl.searchParams.set('code', asin || isbn || '');
    keepaUrl.searchParams.set('stats', '1');

    if (!ALLOWED_EXTERNAL_HOSTS.has(keepaUrl.hostname)) return null;

    const res = await fetch(keepaUrl.toString());
    if (!res.ok) return null;
    const json = await res.json();
    const product = json?.products?.[0];
    const currentCents = product?.stats?.current?.[0];
    if (typeof currentCents === 'number' && currentCents > 0) {
      return {
        price: Number((currentCents / 100).toFixed(2)),
        currency: row.product_url.includes('amazon.es') ? 'EUR' : 'USD',
        inStock: true,
      };
    }
  }

  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const cronSecret = Deno.env.get('CRON_SECRET');
  const priceApiKey = Deno.env.get('PRICE_API_KEY');
  const googleBooksKey = Deno.env.get('GOOGLE_BOOKS_API_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    return Response.json(
      { ok: false, error: 'Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.' },
      { status: 500 }
    );
  }

  // Verificar autorización del Cron / administrador mediante Bearer token
  const authHeader = req.headers.get('Authorization') || '';
  const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  const isAuthorized =
    bearerToken === serviceRoleKey ||
    (Boolean(cronSecret) && bearerToken === cronSecret);

  if (!isAuthorized) {
    return Response.json(
      { ok: false, error: 'No autorizado para ejecutar update-manga-prices.' },
      { status: 401 }
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const { data: rows, error: fetchError } = await supabase
    .from('manga_prices')
    .select('*')
    .order('last_updated', { ascending: true })
    .limit(100);

  if (fetchError) {
    return Response.json(
      { ok: false, error: fetchError.message },
      { status: 500 }
    );
  }

  const list = (rows || []) as MangaPriceRow[];
  let updatedCount = 0;
  let unchangedCount = 0;
  const errors: Array<{ id: string; manga_id: string; reason: string }> = [];

  for (const row of list) {
    try {
      let quote: ProviderPriceQuote | null = null;

      if (priceApiKey) {
        quote = await fetchMarketplaceQuoteWithPriceApiKey(row, priceApiKey);
      }

      if (!quote && (row.store_name.toLowerCase().includes('google') || !priceApiKey)) {
        quote = await fetchGoogleBooksQuote(row.manga_id, row.product_url, googleBooksKey);
      }

      if (!quote) {
        unchangedCount += 1;
        continue;
      }

      const currentCents = Math.round(Number(row.current_price) * 100);
      const nextCents = Math.round(quote.price * 100);
      const priceChanged = currentCents !== nextCents;
      const nowIso = new Date().toISOString();

      const updatePayload: Partial<MangaPriceRow> = {
        in_stock: quote.inStock,
        currency: quote.currency || row.currency,
        last_updated: nowIso,
      };

      if (quote.productUrl && isSafeHttpsUrl(quote.productUrl) && row.store_name.toLowerCase().includes('google')) {
        updatePayload.product_url = quote.productUrl;
      }

      if (priceChanged) {
        updatePayload.previous_price = Number(row.current_price);
        updatePayload.current_price = quote.price;
      }

      const { error: updateErr } = await supabase
        .from('manga_prices')
        .update(updatePayload)
        .eq('id', row.id);

      if (updateErr) {
        errors.push({ id: row.id, manga_id: row.manga_id, reason: updateErr.message });
      } else if (priceChanged) {
        updatedCount += 1;
      } else {
        unchangedCount += 1;
      }
    } catch (err) {
      errors.push({
        id: row.id,
        manga_id: row.manga_id,
        reason: err instanceof Error ? err.message : 'Error desconocido',
      });
    }
  }

  return Response.json({
    ok: true,
    processed: list.length,
    updated: updatedCount,
    unchanged: unchangedCount,
    errors,
    timestamp: new Date().toISOString(),
  });
});
