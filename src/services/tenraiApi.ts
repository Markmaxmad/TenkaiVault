/**
 * Servicio de conexión a Tenrai API (esquema compatible con Jikan v4)
 * Documentación base: https://api.tenrai.org/v1
 *
 * Obtiene portadas reales oficiales desde MyAnimeList vía Tenrai API,
 * almacena en caché local (24h) para evitar límites de peticiones y mantiene
 * respaldo automático a las portadas locales si falla la red.
 */

const TENRAI_BASE_URL = 'https://api.tenrai.org/v1';
const CACHE_KEY = 'tenkai_tenrai_covers_v1';
const CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 horas

interface CachedCoverEntry {
  coverUrl: string;
  updatedAt: number;
}

type CoverCacheMap = Record<number, CachedCoverEntry>;

function readCache(): CoverCacheMap {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as CoverCacheMap;
    const now = Date.now();
    const fresh: CoverCacheMap = {};
    for (const [key, entry] of Object.entries(parsed)) {
      if (entry && entry.coverUrl && now - entry.updatedAt < CACHE_TTL_MS) {
        fresh[Number(key)] = entry;
      }
    }
    return fresh;
  } catch {
    return {};
  }
}

function writeCache(cache: CoverCacheMap): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignorar errores de cuota de almacenamiento
  }
}

export function getCachedTenraiCovers(malIds: number[]): Record<number, string> {
  const cache = readCache();
  const result: Record<number, string> = {};
  for (const id of malIds) {
    if (cache[id]?.coverUrl) {
      result[id] = cache[id].coverUrl;
    }
  }
  return result;
}

interface TenraiMangaResponse {
  data?: {
    mal_id?: number;
    images?: {
      webp?: {
        large_image_url?: string;
        image_url?: string;
      };
      jpg?: {
        large_image_url?: string;
        image_url?: string;
      };
    };
  };
}

export async function fetchTenraiCoverById(malId: number): Promise<string | null> {
  const endpoints = [
    `${TENRAI_BASE_URL}/manga/${malId}`,
    `https://api.jikan.moe/v4/manga/${malId}`,
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint);
      if (!res.ok) continue;
      const json = (await res.json()) as TenraiMangaResponse;
      const imgs = json?.data?.images;
      const url =
        imgs?.webp?.large_image_url ||
        imgs?.jpg?.large_image_url ||
        imgs?.webp?.image_url ||
        imgs?.jpg?.image_url ||
        null;
      if (url) return url;
    } catch {
      // Continuar con el siguiente endpoint
    }
  }
  return null;
}

/**
 * Carga las portadas reales de forma escalonada para respetar el rate-limit
 * público de Tenrai API, notificando progresivamente conforme llegan.
 */
export async function syncTenraiCovers(
  malIds: number[],
  onCoverLoaded: (malId: number, coverUrl: string) => void,
  signal?: AbortSignal
): Promise<void> {
  const cache = readCache();
  const missingIds = malIds.filter((id) => !cache[id]?.coverUrl);

  for (let i = 0; i < missingIds.length; i++) {
    if (signal?.aborted) return;
    const malId = missingIds[i];

    // Pausa breve entre peticiones para evitar throttling
    if (i > 0) {
      await new Promise((resolve) => setTimeout(resolve, 180));
    }
    if (signal?.aborted) return;

    const url = await fetchTenraiCoverById(malId);
    if (url && !signal?.aborted) {
      cache[malId] = { coverUrl: url, updatedAt: Date.now() };
      writeCache(cache);
      onCoverLoaded(malId, url);
    }
  }
}
