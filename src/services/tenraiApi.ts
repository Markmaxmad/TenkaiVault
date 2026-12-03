/**
 * Servicio de sincronización de portadas reales oficiales para el catálogo verificado.
 * Utiliza una consulta en lote vía AniList GraphQL (sin límite agresivo de rate-limit)
 * y respaldo escalonado a Jikan v4 / Tenrai API, con caché local de 24 horas.
 */

import {
  fetchAniListGraphQL,
  fetchServerCatalogCoversOnce,
} from './coverService';
import { STATIC_MAL_COVERS } from '../data/verifiedSeriesCovers';

const TENRAI_BASE_URL = 'https://api.tenrai.org/v1';
const CACHE_KEY = 'tenkai_tenrai_covers_v2';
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
    const resolved = cache[id]?.coverUrl || STATIC_MAL_COVERS[id];
    if (resolved) {
      result[id] = resolved;
    }
  }
  return result;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  signal?: AbortSignal,
  timeoutMs = 4500
): Promise<Response> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function fetchAniListBatchCovers(
  malIds: number[],
  signal?: AbortSignal
): Promise<Record<number, string>> {
  const resolved: Record<number, string> = {};
  if (malIds.length === 0) return resolved;

  try {
    const json = await fetchAniListGraphQL<{
      data?: {
        Page?: {
          media?: Array<{
            idMal?: number;
            coverImage?: { extraLarge?: string; large?: string };
          }>;
        };
      };
    }>(
      'query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:MANGA){idMal coverImage{extraLarge large}}}}',
      { ids: malIds.slice(0, 50) },
      signal,
      5500
    );

    const items = json?.data?.Page?.media || [];
    for (const item of items) {
      const url = item?.coverImage?.extraLarge || item?.coverImage?.large;
      if (typeof item?.idMal === 'number' && url) {
        resolved[item.idMal] = url;
      }
    }
  } catch {
    // Continuar con respaldo individual de Jikan/Tenrai
  }

  return resolved;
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

export async function fetchTenraiCoverById(
  malId: number,
  signal?: AbortSignal
): Promise<string | null> {
  const endpoints = [
    `https://api.jikan.moe/v4/manga/${malId}`,
    `${TENRAI_BASE_URL}/manga/${malId}`,
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetchWithTimeout(endpoint, {}, signal, 3800);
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
      if (signal?.aborted) return null;
      // Continuar con el siguiente endpoint
    }
  }
  return null;
}

/**
 * Carga las portadas reales deduplicadas: primero en un solo lote AniList y después
 * escalonado vía Jikan v4 para cualquier faltante.
 */
export async function syncTenraiCovers(
  malIds: number[],
  onCoverLoaded: (malId: number, coverUrl: string) => void,
  signal?: AbortSignal
): Promise<void> {
  const cache = readCache();
  const uniqueMissing = Array.from(
    new Set(
      malIds.filter(
        (id) =>
          typeof id === 'number' &&
          id > 0 &&
          !cache[id]?.coverUrl &&
          !STATIC_MAL_COVERS[id]
      )
    )
  );

  if (uniqueMissing.length === 0) return;

  // 0) Plan B servidor: aprovechar caché compartida en /api/catalog-covers sin consumir cuota AniList del navegador
  const serverPayload = await fetchServerCatalogCoversOnce(signal);
  if (signal?.aborted) return;

  const afterServerMissing: number[] = [];
  let wroteFromServer = false;
  for (const malId of uniqueMissing) {
    const serverHit = serverPayload?.malCovers?.[malId];
    if (serverHit) {
      cache[malId] = { coverUrl: serverHit, updatedAt: Date.now() };
      onCoverLoaded(malId, serverHit);
      wroteFromServer = true;
    } else {
      afterServerMissing.push(malId);
    }
  }
  if (wroteFromServer) {
    writeCache(cache);
  }
  if (afterServerMissing.length === 0) return;

  // 1) Consulta en lote (1 sola petición para los restantes)
  const batchHits = await fetchAniListBatchCovers(afterServerMissing, signal);
  if (signal?.aborted) return;

  const stillMissing: number[] = [];
  for (const malId of afterServerMissing) {
    const url = batchHits[malId];
    if (url) {
      cache[malId] = { coverUrl: url, updatedAt: Date.now() };
      onCoverLoaded(malId, url);
    } else {
      stillMissing.push(malId);
    }
  }

  if (Object.keys(batchHits).length > 0) {
    writeCache(cache);
  }

  // 2) Respaldo individual escalonado solo para los IDs no resueltos por AniList
  for (let i = 0; i < stillMissing.length; i++) {
    if (signal?.aborted) return;
    const malId = stillMissing[i];

    if (i > 0) {
      await new Promise((resolve) => setTimeout(resolve, 420));
    }
    if (signal?.aborted) return;

    const url = await fetchTenraiCoverById(malId, signal);
    if (url && !signal?.aborted) {
      cache[malId] = { coverUrl: url, updatedAt: Date.now() };
      writeCache(cache);
      onCoverLoaded(malId, url);
    }
  }
}
