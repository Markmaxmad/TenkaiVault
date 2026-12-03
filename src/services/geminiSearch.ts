import { REGIONS } from '../data/mangas.js';
import {
  GroundedMangaResult,
  GroundedStoreOffer,
  MangaSearchResult,
  RegionCode,
} from '../types/manga';
import { parseSearchQuery } from '../lib/mangaSearch';
import {
  fetchVolumeCover,
  isBackendCoverApiAvailable,
  markBackendCoverApiUnavailable,
} from './coverService';

const REGION_MAP = REGIONS as Record<
  RegionCode,
  { code: string; label: string; currency: string; flag: string }
>;

function buildStoreSearchLinks(
  seriesTitle: string,
  volumeNumber: number | null,
  region: RegionCode
): GroundedStoreOffer[] {
  const hasVol = volumeNumber !== null && volumeNumber >= 0;
  const q = encodeURIComponent(`${seriesTitle}${hasVol ? ` vol ${volumeNumber}` : ''} manga`);
  if (region === 'ES') {
    return [
      {
        store: 'Amazon ES',
        priceText: 'Precio no verificado — consultar en tienda',
        priceVerified: false,
        shipping: 'Envío según tienda',
        inStock: null,
        buyUrl: `https://www.amazon.es/s?k=${q}&i=stripbooks`,
        isDirectGrounded: false,
      },
      {
        store: 'Casa del Libro',
        priceText: 'Precio no verificado — consultar en tienda',
        priceVerified: false,
        shipping: 'Envío o recogida según tienda',
        inStock: null,
        buyUrl: `https://www.casadellibro.com/busqueda-libros?busqueda=${q}`,
        isDirectGrounded: false,
      },
      {
        store: 'Norma Comics',
        priceText: 'Precio no verificado — consultar en tienda',
        priceVerified: false,
        shipping: 'Envío según tienda',
        inStock: null,
        buyUrl: `https://www.normacomics.com/catalogsearch/result/?q=${q}`,
        isDirectGrounded: false,
      },
    ];
  }
  if (region === 'MX') {
    return [
      {
        store: 'Amazon MX',
        priceText: 'Precio no verificado — consultar en tienda',
        priceVerified: false,
        shipping: 'Envío según tienda',
        inStock: null,
        buyUrl: `https://www.amazon.com.mx/s?k=${q}&i=stripbooks`,
        isDirectGrounded: false,
      },
      {
        store: 'Panini México',
        priceText: 'Precio no verificado — consultar en tienda',
        priceVerified: false,
        shipping: 'Envío según tienda',
        inStock: null,
        buyUrl: `https://tiendapanini.com.mx/catalogsearch/result/?q=${q}`,
        isDirectGrounded: false,
      },
      {
        store: 'Buscalibre MX',
        priceText: 'Precio no verificado — consultar en tienda',
        priceVerified: false,
        shipping: 'Envío según tienda',
        inStock: null,
        buyUrl: `https://www.buscalibre.com.mx/libros/search?q=${q}`,
        isDirectGrounded: false,
      },
    ];
  }
  return [
    {
      store: 'Buscalibre',
      priceText: 'Precio no verificado — consultar en tienda',
      priceVerified: false,
      shipping: 'Envío internacional según país',
      inStock: null,
      buyUrl: `https://www.buscalibre.com/libros/search?q=${q}`,
      isDirectGrounded: false,
    },
    {
      store: 'Amazon Global',
      priceText: 'Precio no verificado — consultar en tienda',
      priceVerified: false,
      shipping: 'Importación según país',
      inStock: null,
      buyUrl: `https://www.amazon.com/s?k=${q}`,
      isDirectGrounded: false,
    },
  ];
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = 3800
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function fetchExternalSeriesMeta(
  seriesTitle: string
): Promise<{ coverUrl: string | null; synopsis: string | null }> {
  let coverUrl: string | null = null;
  let synopsis: string | null = null;

  try {
    const res = await fetchWithTimeout(
      `https://api.jikan.moe/v4/manga?q=${encodeURIComponent(seriesTitle)}&limit=1`
    );
    if (res.ok) {
      const json = (await res.json()) as {
        data?: Array<{
          synopsis?: string;
          images?: {
            webp?: { large_image_url?: string };
            jpg?: { large_image_url?: string };
          };
        }>;
      };
      const first = json?.data?.[0];
      coverUrl = first?.images?.webp?.large_image_url || first?.images?.jpg?.large_image_url || null;
      if (first?.synopsis) {
        synopsis = first.synopsis.replace(/\s+/g, ' ').trim();
      }
    }
  } catch {
    // Fallback below
  }

  if (!coverUrl || !synopsis) {
    try {
      const res = await fetchWithTimeout('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query:
            'query($search:String){Media(search:$search,type:MANGA){description(asHtml:false) coverImage{extraLarge large}}}',
          variables: { search: seriesTitle },
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          data?: {
            Media?: {
              description?: string;
              coverImage?: { extraLarge?: string; large?: string };
            };
          };
        };
        if (!coverUrl) {
          coverUrl =
            json?.data?.Media?.coverImage?.extraLarge ||
            json?.data?.Media?.coverImage?.large ||
            null;
        }
        if (!synopsis && json?.data?.Media?.description) {
          synopsis = json.data.Media.description
            .replace(/<[^>]+>/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        }
      }
    } catch {
      // Ignore
    }
  }

  return { coverUrl, synopsis };
}

async function buildExternalFallback(
  query: string,
  region: RegionCode,
  reason: string,
  serverCover?: { coverUrl?: string | null; fallbackCoverUrl?: string | null },
  signal?: AbortSignal
): Promise<MangaSearchResult> {
  const regionCfg = REGION_MAP[region];
  const { seriesQuery, requestedVolume } = parseSearchQuery(query);
  const formattedTitle = seriesQuery
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');

  const volCoverRes = await fetchVolumeCover(seriesQuery, requestedVolume, { signal });
  const needsExtraMeta = !volCoverRes.synopsis || volCoverRes.source === 'fallback';
  const meta = needsExtraMeta
    ? await fetchExternalSeriesMeta(volCoverRes.canonicalTitle || seriesQuery)
    : { coverUrl: null, synopsis: null };

  const realVolumeCover = volCoverRes.source !== 'fallback' ? volCoverRes.coverUrl : null;
  const serverIsExactOrMangaDex = Boolean(
    serverCover?.coverUrl && serverCover.coverUrl.includes('uploads.mangadex.org')
  );

  const orderedCandidates = volCoverRes.isExactVolume
    ? [
        realVolumeCover,
        serverCover?.coverUrl,
        ...(volCoverRes.fallbackUrls || []),
        serverCover?.fallbackCoverUrl,
        meta.coverUrl,
      ]
    : serverIsExactOrMangaDex
      ? [
          serverCover?.coverUrl,
          realVolumeCover,
          ...(volCoverRes.fallbackUrls || []),
          serverCover?.fallbackCoverUrl,
          meta.coverUrl,
        ]
      : [
          realVolumeCover,
          serverCover?.coverUrl,
          ...(volCoverRes.fallbackUrls || []),
          serverCover?.fallbackCoverUrl,
          meta.coverUrl,
        ];

  const candidatePool = Array.from(
    new Set(
      orderedCandidates.filter((u): u is string => Boolean(u && !u.startsWith('data:')))
    )
  );

  const coverUrl = candidatePool[0] || '';
  const fallbackCoverUrls = candidatePool.slice(1);
  const fallbackCoverUrl = fallbackCoverUrls[0] || null;
  const isSeriesCoverFallback =
    requestedVolume !== null &&
    !volCoverRes.isExactVolume &&
    !serverIsExactOrMangaDex &&
    Boolean(coverUrl && !coverUrl.startsWith('data:')) &&
    (volCoverRes.isSeriesFallback ||
      coverUrl.includes('anilist') ||
      coverUrl.includes('myanimelist') ||
      coverUrl.includes('jikan'));

  const displayTitle = volCoverRes.canonicalTitle || formattedTitle;
  const stores = buildStoreSearchLinks(formattedTitle, requestedVolume, region);

  const rawSynopsis = volCoverRes.synopsis || meta.synopsis;
  const briefDescription = rawSynopsis
    ? `${rawSynopsis.slice(0, 260)}${rawSynopsis.length > 260 ? '…' : ''}`
    : `Este título aún no está en el catálogo verificado de Tenkai Vault. Consulta su disponibilidad y ediciones en librerías de ${regionCfg.label}.`;

  const card: GroundedMangaResult = {
    id: `ext-${seriesQuery.replace(/[^a-z0-9]+/g, '-')}-${requestedVolume ?? 'serie'}`,
    seriesTitle: displayTitle,
    volumeNumber: requestedVolume,
    volumeLabel:
      requestedVolume !== null && requestedVolume >= 0
        ? `Tomo #${requestedVolume}`
        : 'Edición por confirmar en tienda',
    author: 'No verificado en catálogo local',
    genre: 'Búsqueda externa',
    editorialEs: 'Comprobar editorial disponible en tienda',
    totalVolumes: 'Comprobar en librería',
    editionType: 'Comprobar formato en tienda',
    synopsis: briefDescription,
    updatedPriceSummary: 'Precio no verificado',
    bestPriceText: 'Consultar en tienda',
    coverUrl,
    fallbackCoverUrl,
    fallbackCoverUrls,
    isSeriesCoverFallback,
    stores,
  };

  return {
    query,
    summary: `Enlaces directos de búsqueda externa en ${regionCfg.flag} ${regionCfg.label} (${regionCfg.currency}). Precios no verificados hasta consultar la librería.`,
    results: [card],
    relatedQueries: [],
    sources: stores.map((s) => ({
      title: `Buscar "${formattedTitle}" en ${s.store}`,
      url: s.buyUrl,
    })),
    region,
    updatedAt: new Date().toISOString(),
    isDemoMode: true,
    demoReason: reason,
  };
}

/**
 * Complemento externo (Google Search / IA) solo para títulos fuera del catálogo local.
 * No inventa precios ni disponibilidad si el servicio externo no devuelve datos confirmados.
 */
export async function searchMangaWithGoogle(
  query: string,
  region: RegionCode,
  signal?: AbortSignal
): Promise<MangaSearchResult> {
  if (!isBackendCoverApiAvailable()) {
    return await buildExternalFallback(
      query,
      region,
      'Mostrando portadas exactas y enlaces directos a librerías sin servidor backend.',
      undefined,
      signal
    );
  }

  try {
    const res = await fetch('/api/manga-search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query, region }),
      signal,
    });

    const contentType = res.headers.get('content-type') || '';
    if (res.status === 404 || res.status === 405 || !contentType.includes('application/json')) {
      markBackendCoverApiUnavailable();
      return await buildExternalFallback(
        query,
        region,
        'Mostrando portadas exactas y enlaces directos a librerías en modo estático.',
        undefined,
        signal
      );
    }

    const data = await res.json().catch(() => null);

    if (!res.ok || !data || data.demoFallback || !Array.isArray(data.results)) {
      return await buildExternalFallback(
        query,
        region,
        data?.error ||
          'El complemento de Google Search no está disponible ahora; se muestran enlaces directos a tiendas sin precios simulados.',
        data?.resolvedCover,
        signal
      );
    }

    const rawCards = data.results as GroundedMangaResult[];
    const enrichedCards = await Promise.all(
      rawCards.map(async (card) => {
        const needsUpgrade = !card.coverUrl || Boolean(card.isSeriesCoverFallback);
        if (!needsUpgrade) return card;

        try {
          const clientCover = await fetchVolumeCover(card.seriesTitle, card.volumeNumber, {
            signal,
          });
          if (clientCover.source === 'fallback') return card;

          const existingUrls = [
            card.coverUrl,
            ...(card.fallbackCoverUrls || []),
            card.fallbackCoverUrl,
          ].filter((u): u is string => Boolean(u));

          const mergedPool = clientCover.isExactVolume
            ? Array.from(
                new Set([
                  clientCover.coverUrl,
                  ...clientCover.fallbackUrls,
                  ...existingUrls,
                ])
              )
            : Array.from(
                new Set([
                  ...existingUrls,
                  clientCover.coverUrl,
                  ...clientCover.fallbackUrls,
                ])
              );

          const primary = mergedPool[0] || card.coverUrl || null;
          const rest = mergedPool.filter((u) => u !== primary);

          return {
            ...card,
            coverUrl: primary,
            fallbackCoverUrl: rest[0] || null,
            fallbackCoverUrls: rest,
            isSeriesCoverFallback: clientCover.isExactVolume
              ? false
              : card.isSeriesCoverFallback ?? clientCover.isSeriesFallback,
          };
        } catch (err) {
          if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
            throw err;
          }
          return card;
        }
      })
    );

    return {
      query: data.query || query,
      summary: data.summary || '',
      results: enrichedCards,
      relatedQueries: Array.isArray(data.relatedQueries) ? data.relatedQueries : [],
      sources: Array.isArray(data.sources) ? data.sources : [],
      region,
      updatedAt: data.updatedAt || new Date().toISOString(),
      isDemoMode: false,
    };
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      throw err;
    }
    return await buildExternalFallback(
      query,
      region,
      'No se pudo contactar con el servidor de búsqueda externa; los enlaces abren la búsqueda directa en cada librería (precios no verificados).',
      undefined,
      signal
    );
  }
}
