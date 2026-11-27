import { MANGAS, REGIONS, formatPrice, getBestOffer } from '../data/mangas.js';
import { MangaItem, RegionCode } from '../types/manga';

export interface GroundingSource {
  title: string;
  url: string;
}

export interface MangaSearchResult {
  query: string;
  answer: string;
  sources: GroundingSource[];
  region: RegionCode;
  isDemoMode: boolean;
}

const REGION_MAP = REGIONS as Record<
  RegionCode,
  { code: string; label: string; currency: string; flag: string }
>;

function buildDemoAnswer(query: string, region: RegionCode): MangaSearchResult {
  const q = query.toLowerCase();
  const regionCfg = REGION_MAP[region];
  const catalog = MANGAS as MangaItem[];

  const matched = catalog.filter((m) =>
    [m.title, m.author, m.subgenre, m.genre, m.editorial].join(' ').toLowerCase().includes(q)
  );

  const recommendations =
    matched.length > 0
      ? matched.slice(0, 3)
      : q.includes('fútbol') || q.includes('futbol') || q.includes('deporte')
        ? catalog.filter((m) => m.genre === 'Deportes').slice(0, 3)
        : catalog.filter((m) => m.genre === 'Shonen').slice(0, 3);

  const lines = recommendations.map((m) => {
    const { bestOffer } = getBestOffer(m, region);
    return `• ${m.title} (${m.editorial} · ${m.volumeLabel}): ${m.synopsis} Disponible desde ${formatPrice(bestOffer.price, region)} en ${bestOffer.store}.`;
  });

  const sources: GroundingSource[] = recommendations.map((m) => {
    const { bestOffer } = getBestOffer(m, region);
    return {
      title: `${m.title} en ${bestOffer.store} (${regionCfg.label})`,
      url: bestOffer.url,
    };
  });

  return {
    query,
    region,
    isDemoMode: true,
    answer: `Resultados recomendados en ${regionCfg.flag} ${regionCfg.label} (${regionCfg.currency}) para "${query}":\n\n${lines.join('\n\n')}\n\n(Modo Demostración activo: al configurar GEMINI_API_KEY en el servidor o Vercel, estas consultas se conectarán en vivo con Google Search Grounding para cualquier manga del mercado.)`,
    sources,
  };
}

/**
 * Consulta /api/manga-search (impulsado por @google/genai + Google Search Grounding).
 * Si el entorno aún no tiene GEMINI_API_KEY o está desplegado en modo estático,
 * devuelve una respuesta de demostración útil sin errores fatales.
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

    if (!res.ok) {
      return buildDemoAnswer(query, region);
    }

    const data = await res.json();
    if (!data?.answer || data?.demoFallback) {
      return buildDemoAnswer(query, region);
    }

    return {
      query,
      answer: data.answer,
      sources: Array.isArray(data.sources) ? data.sources : [],
      region,
      isDemoMode: false,
    };
  } catch {
    return buildDemoAnswer(query, region);
  }
}
