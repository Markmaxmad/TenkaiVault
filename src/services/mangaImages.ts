import { BannerSlide } from '../types/manga';

const GALLERY_CACHE_KEY = 'tenkai_manga_gallery_v1';
const GALLERY_TTL_MS = 1000 * 60 * 60 * 24; // 24 horas

interface CachedGallery {
  slides: BannerSlide[];
  updatedAt: number;
}

type GalleryCacheMap = Record<string, CachedGallery>;

function readGalleryCache(): GalleryCacheMap {
  try {
    const raw = localStorage.getItem(GALLERY_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as GalleryCacheMap;
    const now = Date.now();
    const fresh: GalleryCacheMap = {};
    for (const [key, entry] of Object.entries(parsed)) {
      if (entry && Array.isArray(entry.slides) && now - entry.updatedAt < GALLERY_TTL_MS) {
        fresh[key] = entry;
      }
    }
    return fresh;
  } catch {
    return {};
  }
}

function writeGalleryCache(cache: GalleryCacheMap): void {
  try {
    localStorage.setItem(GALLERY_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignorar errores de cuota
  }
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 4500): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Obtiene ilustraciones promocionales oficiales (libres de spoilers) vía Jikan API
 * endpoint `/manga/{id}/pictures` y `/manga/{id}` + Tenrai API espejo.
 */
async function fetchJikanSpoilerFreeImages(
  malId: number,
  signal?: AbortSignal
): Promise<string[]> {
  if (!malId || malId <= 0) return [];
  const collected: string[] = [];

  try {
    const res = await fetchWithTimeout(`https://api.jikan.moe/v4/manga/${malId}/pictures`, {
      signal,
    });
    if (res.ok) {
      const json = (await res.json()) as {
        data?: Array<{
          webp?: { large_image_url?: string; image_url?: string };
          jpg?: { large_image_url?: string; image_url?: string };
        }>;
      };
      // Limitamos a las primeras 3 imágenes editoriales de galería (portadas iniciales y promos)
      for (const pic of (json?.data || []).slice(0, 3)) {
        const url =
          pic?.webp?.large_image_url ||
          pic?.jpg?.large_image_url ||
          pic?.webp?.image_url ||
          pic?.jpg?.image_url;
        if (url && !collected.includes(url)) {
          collected.push(url);
        }
      }
    }
  } catch {
    // Silencioso: probamos espejo Tenrai API
  }

  if (collected.length === 0) {
    try {
      const res = await fetchWithTimeout(`https://api.tenrai.org/v1/manga/${malId}`, { signal });
      if (res.ok) {
        const json = (await res.json()) as {
          data?: {
            images?: {
              webp?: { large_image_url?: string; image_url?: string };
              jpg?: { large_image_url?: string; image_url?: string };
            };
          };
        };
        const imgs = json?.data?.images;
        const url =
          imgs?.webp?.large_image_url ||
          imgs?.jpg?.large_image_url ||
          imgs?.webp?.image_url ||
          imgs?.jpg?.image_url;
        if (url) collected.push(url);
      }
    } catch {
      // Silencioso
    }
  }

  return collected;
}

/**
 * Obtiene portadas oficiales únicamente de los primeros volúmenes (#1, #2, #3)
 * desde MangaDex para garantizar cero spoilers de arcos avanzados.
 */
async function fetchEarlyVolumeCovers(
  seriesTitle: string,
  signal?: AbortSignal
): Promise<Array<{ volume: string; url: string }>> {
  const cleanTitle = seriesTitle.trim();
  if (!cleanTitle) return [];

  try {
    const searchRes = await fetchWithTimeout(
      `https://api.mangadex.org/manga?title=${encodeURIComponent(
        cleanTitle
      )}&limit=5&order[relevance]=desc`,
      { signal }
    );
    if (!searchRes.ok) return [];
    const searchJson = (await searchRes.json()) as {
      data?: Array<{
        id: string;
        attributes?: { title?: Record<string, string>; altTitles?: Array<Record<string, string>> };
      }>;
    };
    const items = searchJson?.data || [];
    if (items.length === 0) return [];

    const norm = cleanTitle.toLowerCase();
    const matched =
      items.find((it) => {
        const titles = [
          ...Object.values(it.attributes?.title || {}),
          ...(it.attributes?.altTitles || []).flatMap((a) => Object.values(a)),
        ];
        return titles.some((t) => t.toLowerCase() === norm);
      }) || items[0];

    const coverRes = await fetchWithTimeout(
      `https://api.mangadex.org/cover?manga[]=${matched.id}&limit=40&order[volume]=asc`,
      { signal }
    );
    if (!coverRes.ok) return [];

    const coverJson = (await coverRes.json()) as {
      data?: Array<{
        attributes?: { volume?: string | null; locale?: string | null; fileName?: string };
      }>;
    };

    const allowedVolumes = ['1', '2', '3'];
    const picked: Array<{ volume: string; url: string }> = [];

    for (const vol of allowedVolumes) {
      const candidates = (coverJson?.data || []).filter(
        (c) => (c.attributes?.volume || '').trim() === vol && c.attributes?.fileName
      );
      if (candidates.length === 0) continue;
      const best =
        candidates.find((c) => c.attributes?.locale === 'es') ||
        candidates.find((c) => c.attributes?.locale === 'en') ||
        candidates.find((c) => c.attributes?.locale === 'ja') ||
        candidates[0];
      if (best?.attributes?.fileName) {
        picked.push({
          volume: vol,
          url: `https://uploads.mangadex.org/covers/${matched.id}/${best.attributes.fileName}.512.jpg`,
        });
      }
    }

    return picked;
  } catch {
    return [];
  }
}

/**
 * Construye los slides iniciales inmediatos (sin esperar red) para que el carrusel
 * cargue al instante sin parpadeos ni huecos vacíos.
 */
export function buildInitialBannerSlides(params: {
  seriesId: string;
  seriesTitle: string;
  author: string;
  genre: string;
  fallbackCover: string;
  liveCover?: string;
}): BannerSlide[] {
  const primary = params.liveCover || params.fallbackCover || '';
  const fallback = params.fallbackCover || params.liveCover || '';

  return [
    {
      id: `${params.seriesId}-promo-1`,
      imageUrl: primary,
      fallbackUrl: fallback,
      caption: `Portada oficial Tomo #1 · ${params.seriesTitle}`,
      sourceLabel: `Arte de ${params.author}`,
      badgeLabel: 'Sin spoilers · Tomo inicial',
    },
    {
      id: `${params.seriesId}-promo-2`,
      imageUrl: fallback || primary,
      fallbackUrl: primary || fallback,
      caption: `Edición de colección ${params.genre} · Primeros capítulos`,
      sourceLabel: 'Ilustración de lanzamiento',
      badgeLabel: 'Edición física oficial',
    },
  ];
}

/**
 * Obtiene y cachea la galería completa libre de spoilers (portadas iniciales 1-3 +
 * ilustraciones oficiales Jikan `/manga/{id}/pictures`) para el carrusel superior.
 */
export async function fetchSpoilerFreeBannerSlides(
  params: {
    seriesId: string;
    seriesTitle: string;
    malId: number;
    author: string;
    genre: string;
    fallbackCover: string;
    liveCover?: string;
  },
  signal?: AbortSignal
): Promise<BannerSlide[]> {
  const cacheKey = `${params.seriesId}-${params.malId}`;
  const cache = readGalleryCache();
  if (cache[cacheKey]?.slides?.length >= 2) {
    return cache[cacheKey].slides;
  }

  const fallback = params.fallbackCover || params.liveCover || '';
  const primary = params.liveCover || params.fallbackCover || '';

  const [jikanImages, earlyCovers] = await Promise.all([
    fetchJikanSpoilerFreeImages(params.malId, signal),
    fetchEarlyVolumeCovers(params.seriesTitle, signal),
  ]);

  if (signal?.aborted) {
    return buildInitialBannerSlides(params);
  }

  const slides: BannerSlide[] = [];
  const seenUrls = new Set<string>();

  const pushUnique = (slide: BannerSlide) => {
    if (!slide.imageUrl && !slide.fallbackUrl) return;
    if (slide.imageUrl && seenUrls.has(slide.imageUrl)) return;
    if (slide.imageUrl) seenUrls.add(slide.imageUrl);
    slides.push(slide);
  };

  if (primary) {
    pushUnique({
      id: `${params.seriesId}-main-cover`,
      imageUrl: primary,
      fallbackUrl: fallback,
      caption: `Portada oficial Tomo #1 · ${params.seriesTitle}`,
      sourceLabel: `Arte de ${params.author}`,
      badgeLabel: 'Sin spoilers · Tomo inicial',
    });
  }

  for (const volCover of earlyCovers) {
    pushUnique({
      id: `${params.seriesId}-vol-${volCover.volume}`,
      imageUrl: volCover.url,
      fallbackUrl: fallback || primary,
      caption: `Volumen #${volCover.volume} · Edición Tankōbon oficial`,
      sourceLabel: 'Primeros volúmenes · Libre de spoilers',
      badgeLabel: `Tomo #${volCover.volume}`,
    });
  }

  jikanImages.forEach((imgUrl, idx) => {
    pushUnique({
      id: `${params.seriesId}-jikan-${idx + 1}`,
      imageUrl: imgUrl,
      fallbackUrl: fallback || primary,
      caption:
        idx === 0
          ? `Ilustración promocional oficial · ${params.seriesTitle}`
          : `Arte editorial de portada · ${params.genre}`,
      sourceLabel: 'Galería oficial Jikan / Manga',
      badgeLabel: 'Arte promocional',
    });
  });

  if (slides.length === 0) {
    return buildInitialBannerSlides(params);
  }

  // Garantiza al menos 2 slides navegables si la red solo devolvió 1 imagen
  if (slides.length === 1) {
    slides.push({
      id: `${params.seriesId}-editorial-card`,
      imageUrl: fallback || primary,
      fallbackUrl: primary || fallback,
      caption: `Colección ${params.genre} · Comparativa de tomos verificados`,
      sourceLabel: `Por ${params.author}`,
      badgeLabel: 'Edición física oficial',
    });
  }

  const finalSlides = slides.slice(0, 5);
  cache[cacheKey] = { slides: finalSlides, updatedAt: Date.now() };
  writeGalleryCache(cache);
  return finalSlides;
}
