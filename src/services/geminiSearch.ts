import { MANGAS, REGIONS, formatPrice, getBestOffer } from '../data/mangas.js';
import {
  GroundedMangaResult,
  GroundedSource,
  GroundedStoreOffer,
  MangaItem,
  MangaSearchResult,
  RegionCode,
} from '../types/manga';

const REGION_MAP = REGIONS as Record<
  RegionCode,
  { code: string; label: string; currency: string; flag: string }
>;

function parseQueryHint(rawQuery: string): { seriesHint: string; volumeNumber: number | null } {
  let working = rawQuery.trim();
  let volumeNumber: number | null = null;

  const volMatch = working.match(
    /(?:\b(?:vol(?:umen)?|tomo|t\.?|n[úu]m(?:ero)?|edici[oó]n)\s*\.?\s*#?|#)\s*(\d{1,3})\b/i
  );
  if (volMatch) {
    volumeNumber = Number(volMatch[1]);
    working = working.replace(volMatch[0], ' ');
  } else {
    const trailing = working.match(/\b(\d{1,3})\s*$/);
    if (trailing) {
      volumeNumber = Number(trailing[1]);
      working = working.replace(trailing[0], ' ');
    }
  }

  working = working
    .replace(
      /\b(manga|comic|c[oó]mic|precio|comprar|donde|d[oó]nde|en|espa[ñn]a|m[eé]xico|mexico|latam|barato|oferta|espa[ñn]ol)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();

  return { seriesHint: working || rawQuery.trim(), volumeNumber };
}

function buildFallbackStoreLinks(
  seriesTitle: string,
  volumeNumber: number | null,
  region: RegionCode
): GroundedStoreOffer[] {
  const q = encodeURIComponent(`${seriesTitle}${volumeNumber ? ` vol ${volumeNumber}` : ''} manga`);
  if (region === 'ES') {
    return [
      {
        store: 'Amazon España',
        priceText: 'Ver precio hoy',
        shipping: 'Envío rápido Prime',
        inStock: true,
        buyUrl: `https://www.amazon.es/s?k=${q}&i=stripbooks`,
        isDirectGrounded: false,
      },
      {
        store: 'Casa del Libro',
        priceText: 'Ver precio hoy',
        shipping: 'Envío a domicilio / tienda',
        inStock: true,
        buyUrl: `https://www.casadellibro.com/busqueda-libros?busqueda=${q}`,
        isDirectGrounded: false,
      },
      {
        store: 'Norma Comics',
        priceText: 'Ver precio hoy',
        shipping: 'Librería especializada',
        inStock: true,
        buyUrl: `https://www.normacomics.com/catalogsearch/result/?q=${q}`,
        isDirectGrounded: false,
      },
    ];
  }
  if (region === 'MX') {
    return [
      {
        store: 'Amazon México',
        priceText: 'Ver precio hoy',
        shipping: 'Envío Prime México',
        inStock: true,
        buyUrl: `https://www.amazon.com.mx/s?k=${q}&i=stripbooks`,
        isDirectGrounded: false,
      },
      {
        store: 'Panini México',
        priceText: 'Ver precio hoy',
        shipping: 'Editorial oficial MX',
        inStock: true,
        buyUrl: `https://tiendapanini.com.mx/catalogsearch/result/?q=${q}`,
        isDirectGrounded: false,
      },
      {
        store: 'Buscalibre MX',
        priceText: 'Ver precio hoy',
        shipping: 'Importación y stock local',
        inStock: true,
        buyUrl: `https://www.buscalibre.com.mx/libros/search?q=${q}`,
        isDirectGrounded: false,
      },
    ];
  }
  return [
    {
      store: 'Buscalibre',
      priceText: 'Ver precio hoy',
      shipping: 'Envío internacional LATAM',
      inStock: true,
      buyUrl: `https://www.buscalibre.com/libros/search?q=${q}`,
      isDirectGrounded: false,
    },
    {
      store: 'Amazon Global',
      priceText: 'Ver precio hoy',
      shipping: 'Envío directo disponible',
      inStock: true,
      buyUrl: `https://www.amazon.com/s?k=${q}`,
      isDirectGrounded: false,
    },
    {
      store: 'Mercado Libre',
      priceText: 'Ver precio hoy',
      shipping: 'Vendedores locales',
      inStock: true,
      buyUrl: `https://listado.mercadolibre.com.ar/${encodeURIComponent(
        `${seriesTitle}${volumeNumber ? ` tomo ${volumeNumber}` : ''} manga`
      )}`,
      isDirectGrounded: false,
    },
  ];
}

async function fetchDemoCover(seriesTitle: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://api.tenrai.org/v1/manga?q=${encodeURIComponent(seriesTitle)}&limit=1`
    );
    if (res.ok) {
      const json = (await res.json()) as {
        data?: Array<{
          images?: {
            webp?: { large_image_url?: string };
            jpg?: { large_image_url?: string };
          };
        }>;
      };
      const imgs = json?.data?.[0]?.images;
      const url = imgs?.webp?.large_image_url || imgs?.jpg?.large_image_url;
      if (url) return url;
    }
  } catch {
    // Fallback below
  }

  try {
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query:
          'query($search:String){Media(search:$search,type:MANGA){coverImage{extraLarge large}}}',
        variables: { search: seriesTitle },
      }),
    });
    if (res.ok) {
      const json = (await res.json()) as {
        data?: { Media?: { coverImage?: { extraLarge?: string; large?: string } } };
      };
      return (
        json?.data?.Media?.coverImage?.extraLarge || json?.data?.Media?.coverImage?.large || null
      );
    }
  } catch {
    // Ignore
  }

  return null;
}

async function buildDemoAnswer(
  query: string,
  region: RegionCode,
  demoReason?: string,
  serverCover?: { coverUrl?: string | null; fallbackCoverUrl?: string | null }
): Promise<MangaSearchResult> {
  const q = query.toLowerCase();
  const regionCfg = REGION_MAP[region];
  const catalog = MANGAS as MangaItem[];
  const { seriesHint, volumeNumber } = parseQueryHint(query);

  const matched = catalog.filter((m) =>
    [m.title, m.author, m.subgenre, m.genre, m.editorial].join(' ').toLowerCase().includes(seriesHint.toLowerCase())
  );

  if (matched.length > 0 && !volumeNumber) {
    const results: GroundedMangaResult[] = matched.slice(0, 3).map((m) => {
      const { bestOffer } = getBestOffer(m, region);
      return {
        id: `demo-${m.id}`,
        seriesTitle: m.title,
        volumeNumber: 1,
        volumeLabel: m.volumeLabel,
        author: m.author,
        genre: `${m.genre} · ${m.subgenre}`,
        editorialEs: m.editorial,
        totalVolumes: 'Serie disponible en español',
        editionType: m.format,
        synopsis: m.synopsis,
        updatedPriceSummary: `Desde ${formatPrice(bestOffer.price, region)}`,
        bestPriceText: formatPrice(bestOffer.price, region),
        coverUrl: m.cover,
        fallbackCoverUrl: null,
        stores: m.offers[region].map((o) => ({
          store: o.store,
          priceText: formatPrice(o.price, region),
          shipping: o.shipping,
          inStock: o.inStock,
          buyUrl: o.url,
          isDirectGrounded: false,
        })),
      };
    });

    const sources: GroundedSource[] = results.map((r) => ({
      title: `${r.seriesTitle} en ${r.stores[0]?.store || 'Tienda'}`,
      url: r.stores[0]?.buyUrl || '#',
    }));

    return {
      query,
      summary: `Coincidencias de catálogo para "${query}" en ${regionCfg.flag} ${regionCfg.label} (${regionCfg.currency}).`,
      results,
      relatedQueries: [
        `${results[0].seriesTitle} vol. 2`,
        `${results[0].seriesTitle} pack inicio`,
        'Mangas parecidos a Blue Lock',
      ],
      sources,
      region,
      updatedAt: new Date().toISOString(),
      isDemoMode: true,
      demoReason,
    };
  }

  // Consulta amplia fuera del catálogo local (ej. "Naruto vol. 5")
  const liveDemoCover = serverCover?.coverUrl || (await fetchDemoCover(seriesHint));
  const fallbackCover = serverCover?.fallbackCoverUrl || null;
  const storeOffers = buildFallbackStoreLinks(seriesHint, volumeNumber, region);
  const formattedTitle = seriesHint
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');

  const card: GroundedMangaResult = {
    id: `demo-${seriesHint.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${volumeNumber ?? '1'}`,
    seriesTitle: formattedTitle,
    volumeNumber,
    volumeLabel: volumeNumber ? `Vol. ${volumeNumber}` : 'Edición oficial',
    author: 'Edición oficial japonesa / española',
    genre: q.includes('deporte') || q.includes('futbol') || q.includes('fútbol') ? 'Deportes' : 'Manga',
    editorialEs: region === 'ES' ? 'Planeta Cómic / Norma / Ivrea' : 'Panini Manga / Ivrea',
    totalVolumes: 'Consultar disponibilidad por tomo',
    editionType: 'Tankobon estándar',
    synopsis: volumeNumber
      ? `Búsqueda directa para ${formattedTitle} Vol. ${volumeNumber} en librerías confiables de ${regionCfg.label}.`
      : `Explora opciones oficiales de compra para ${formattedTitle} en ${regionCfg.label}.`,
    updatedPriceSummary: `Consultar tiendas en ${regionCfg.currency}`,
    bestPriceText: 'Ver tiendas',
    coverUrl: liveDemoCover,
    fallbackCoverUrl: fallbackCover,
    stores: storeOffers,
  };

  return {
    query,
    summary: `Enlaces directos de compra en ${regionCfg.flag} ${regionCfg.label} para "${formattedTitle}${
      volumeNumber ? ` Vol. ${volumeNumber}` : ''
    }".`,
    results: [card],
    relatedQueries: [
      `${formattedTitle} vol. ${(volumeNumber || 1) + 1}`,
      `${formattedTitle} vol. 1`,
      `Mangas parecidos a ${formattedTitle}`,
    ],
    sources: storeOffers.map((s) => ({
      title: `${formattedTitle} en ${s.store}`,
      url: s.buyUrl,
    })),
    region,
    updatedAt: new Date().toISOString(),
    isDemoMode: true,
    demoReason,
  };
}

/**
 * Consulta /api/manga-search (Google Search Grounding + portadas exactas por tomo).
 * Si el entorno no tiene GEMINI_API_KEY configurada o está en hosting estático,
 * informa de forma transparente el modo demostración mientras resuelve portada y tiendas.
 */
export async function searchMangaWithGoogle(
  query: string,
  region: RegionCode
): Promise<MangaSearchResult> {
  try {
    const res = await fetch('/api/manga-search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query, region }),
    });

    const data = await res.json().catch(() => null);

    if (!res.ok || !data || data.demoFallback || !Array.isArray(data.results)) {
      return await buildDemoAnswer(
        query,
        region,
        data?.error || 'Búsqueda en vivo con Google disponible al configurar GEMINI_API_KEY en el servidor.',
        data?.resolvedCover
      );
    }

    return {
      query: data.query || query,
      summary: data.summary || '',
      results: data.results,
      relatedQueries: Array.isArray(data.relatedQueries) ? data.relatedQueries : [],
      sources: Array.isArray(data.sources) ? data.sources : [],
      region,
      updatedAt: data.updatedAt || new Date().toISOString(),
      isDemoMode: false,
    };
  } catch {
    return await buildDemoAnswer(
      query,
      region,
      'Conectado sin servidor activo: mostrando enlaces directos a tiendas oficiales.'
    );
  }
}
