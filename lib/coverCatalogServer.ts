import { MANGA_CATALOG } from '../src/data/mangaCatalog.ts';
import { MANGAS } from '../src/data/mangas.js';
import {
  STATIC_CATALOG_COVERS,
  STATIC_MAL_COVERS,
} from '../src/data/verifiedSeriesCovers.ts';

export interface ServerResolvedVolumeCover {
  coverUrl: string;
  fallbackUrls: string[];
  source:
    | 'mangadex'
    | 'itunes-books'
    | 'google-books'
    | 'open-library-isbn'
    | 'anilist'
    | 'jikan'
    | 'fallback';
  isExactVolume: boolean;
  isSeriesFallback: boolean;
  isbn: string | null;
  canonicalTitle: string | null;
  synopsis: string | null;
}

interface CatalogCoversCacheState {
  catalogCovers: Record<number, string>;
  malCovers: Record<number, string>;
  expiresAt: number;
}

const CATALOG_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const VOLUME_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_VOLUME_CACHE_ENTRIES = 600;
const PROXY_CACHE_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_PROXY_CACHE_ENTRIES = 150;
const MAX_CACHED_PROXY_BYTES = 700 * 1024;
const MIN_IMAGE_BYTES = 1200;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const proxiedImageCache = new Map<
  string,
  { contentType: string; buffer: Buffer; expiresAt: number }
>();

let catalogCache: CatalogCoversCacheState | null = null;
let inFlightCatalogWarm: Promise<{
  catalogCovers: Record<number, string>;
  malCovers: Record<number, string>;
}> | null = null;

const volumeCoverCache = new Map<
  string,
  { data: ServerResolvedVolumeCover; expiresAt: number }
>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escapeGraphQl(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ').trim();
}

function normalizeMatchText(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 5500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isAllowedImageHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(lower)
  ) {
    return false;
  }

  return (
    lower === 'uploads.mangadex.org' ||
    lower.endsWith('.mangadex.org') ||
    lower === 's4.anilist.co' ||
    lower.endsWith('.anilist.co') ||
    lower === 'cdn.myanimelist.net' ||
    lower.endsWith('.cdn.myanimelist.net') ||
    lower === 'books.google.com' ||
    lower.endsWith('.googleusercontent.com') ||
    lower === 'covers.openlibrary.org' ||
    lower.endsWith('.archive.org') ||
    lower.endsWith('.mzstatic.com')
  );
}

export function sanitizeAllowedImageProxyUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!isAllowedImageHost(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function proxySafeCoverImage(rawUrl: string): Promise<{
  status: number;
  contentType?: string;
  buffer?: Buffer;
  error?: string;
}> {
  const safeUrl = sanitizeAllowedImageProxyUrl(rawUrl);
  if (!safeUrl) {
    return { status: 400, error: 'URL de portada no permitida.' };
  }

  const cachedImg = proxiedImageCache.get(safeUrl);
  if (cachedImg && cachedImg.expiresAt > Date.now()) {
    return {
      status: 200,
      contentType: cachedImg.contentType,
      buffer: cachedImg.buffer,
    };
  }

  try {
    const res = await fetchWithTimeout(
      safeUrl,
      {
        headers: {
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
          'User-Agent': 'TenkaiVault/1.0 (+https://tenkaivault.app)',
        },
        redirect: 'follow',
      },
      6500
    );

    if (!res.ok) {
      return { status: res.status === 404 ? 404 : 502, error: `Upstream HTTP ${res.status}` };
    }

    const finalUrl = res.url || safeUrl;
    if (!sanitizeAllowedImageProxyUrl(finalUrl)) {
      return { status: 403, error: 'Redirección de imagen no permitida.' };
    }

    const finalLower = finalUrl.toLowerCase();
    if (
      finalLower.includes('image_not_available') ||
      finalLower.includes('no-cover') ||
      finalLower.includes('placeholder')
    ) {
      return { status: 404, error: 'Imagen placeholder descartada.' };
    }

    const rawType = (res.headers.get('content-type') || '').toLowerCase();
    const contentType = rawType.split(';')[0].trim();
    if (!contentType.startsWith('image/') || contentType.includes('svg')) {
      return { status: 415, error: 'El recurso no es una imagen válida.' };
    }

    const arrBuf = await res.arrayBuffer();
    if (arrBuf.byteLength < MIN_IMAGE_BYTES) {
      return { status: 404, error: 'Imagen demasiado pequeña (placeholder).' };
    }
    if (arrBuf.byteLength > MAX_IMAGE_BYTES) {
      return { status: 413, error: 'Imagen excede el tamaño máximo.' };
    }

    const buffer = Buffer.from(arrBuf);
    if (buffer.byteLength <= MAX_CACHED_PROXY_BYTES) {
      if (proxiedImageCache.size >= MAX_PROXY_CACHE_ENTRIES) {
        const oldest = proxiedImageCache.keys().next().value;
        if (oldest) proxiedImageCache.delete(oldest);
      }
      proxiedImageCache.set(safeUrl, {
        contentType,
        buffer,
        expiresAt: Date.now() + PROXY_CACHE_TTL_MS,
      });
    }

    return {
      status: 200,
      contentType,
      buffer,
    };
  } catch {
    return { status: 504, error: 'No se pudo descargar la imagen.' };
  }
}

async function fetchAniListWithBackoff(
  query: string,
  variables?: Record<string, unknown>
): Promise<any | null> {
  const delays = [0, 1400, 3000];
  for (let attempt = 0; attempt < delays.length; attempt += 1) {
    if (delays[attempt] > 0) await sleep(delays[attempt]);
    try {
      const res = await fetchWithTimeout(
        'https://graphql.anilist.co',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(variables ? { query, variables } : { query }),
        },
        6500
      );
      if (res.status === 429) {
        const retryAfter = Number(res.headers.get('retry-after'));
        if (Number.isFinite(retryAfter) && retryAfter > 0 && retryAfter <= 8) {
          await sleep(retryAfter * 1000);
        }
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      // Retry next attempt
    }
  }
  return null;
}

async function fetchMangaDexSeriesCover(title: string): Promise<string | null> {
  const clean = title.replace(/\s*\([^)]*\)/g, '').replace(/×/g, 'x').trim();
  if (!clean) return null;
  try {
    const res = await fetchWithTimeout(
      `https://api.mangadex.org/manga?title=${encodeURIComponent(clean)}&limit=5&order[relevance]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&includes[]=cover_art`,
      {},
      5000
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: Array<any> };
    const items = json?.data || [];
    for (const item of items) {
      const rel = item?.relationships?.find((r: any) => r.type === 'cover_art');
      const fn = rel?.attributes?.fileName;
      if (item?.id && fn) {
        return `https://uploads.mangadex.org/covers/${item.id}/${fn}.512.jpg`;
      }
    }
  } catch {
    // Ignore
  }
  return null;
}

async function fetchJikanFallbackCover(title: string, malId?: number): Promise<string | null> {
  try {
    const clean = title.replace(/\s*\([^)]*\)/g, '').replace(/×/g, 'x').trim();
    const url =
      malId && malId > 0
        ? `https://api.jikan.moe/v4/manga/${malId}`
        : `https://api.jikan.moe/v4/manga?q=${encodeURIComponent(clean)}&limit=1`;
    const res = await fetchWithTimeout(url, {}, 5000);
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: any };
    const entry = Array.isArray(json?.data) ? json.data[0] : json?.data;
    const imgs = entry?.images;
    return (
      imgs?.webp?.large_image_url ||
      imgs?.jpg?.large_image_url ||
      imgs?.webp?.image_url ||
      imgs?.jpg?.image_url ||
      null
    );
  } catch {
    return null;
  }
}

export async function getCatalogCoversPayload(): Promise<{
  catalogCovers: Record<number, string>;
  malCovers: Record<number, string>;
}> {
  if (catalogCache && catalogCache.expiresAt > Date.now()) {
    return {
      catalogCovers: catalogCache.catalogCovers,
      malCovers: catalogCache.malCovers,
    };
  }

  if (inFlightCatalogWarm) {
    return inFlightCatalogWarm;
  }

  inFlightCatalogWarm = (async () => {
    const catalogCovers: Record<number, string> = {
      ...STATIC_CATALOG_COVERS,
      ...(catalogCache?.catalogCovers || {}),
    };
    const malCovers: Record<number, string> = {
      ...STATIC_MAL_COVERS,
      ...(catalogCache?.malCovers || {}),
    };

    // 1. Curated MANGAS malIds via 1 AniList query
    const uniqueMalIds = Array.from(
      new Set(
        (MANGAS as Array<{ malId?: number }>)
          .map((m) => m.malId)
          .filter((id): id is number => typeof id === 'number' && id > 0 && !malCovers[id])
      )
    );

    if (uniqueMalIds.length > 0) {
      const json = await fetchAniListWithBackoff(
        'query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:MANGA){idMal coverImage{extraLarge large}}}}',
        { ids: uniqueMalIds.slice(0, 50) }
      );
      const items = json?.data?.Page?.media || [];
      for (const item of items) {
        const url = item?.coverImage?.extraLarge || item?.coverImage?.large;
        if (typeof item?.idMal === 'number' && url) {
          malCovers[item.idMal] = url;
        }
      }
    }

    // 2. 50 catalog items via AniList aliased chunks (chunks of 10 + gentle pacing prevent 429s)
    const missingCatalog = MANGA_CATALOG.filter((item) => !catalogCovers[item.id]);
    const CHUNK_SIZE = 10;
    for (let i = 0; i < missingCatalog.length; i += CHUNK_SIZE) {
      if (i > 0 || uniqueMalIds.length > 0) {
        await sleep(1150);
      }
      const chunk = missingCatalog.slice(i, i + CHUNK_SIZE);
      const fields = chunk
        .map((item, idx) => {
          const cleanSearch = escapeGraphQl(
            item.title.replace(/\s*\([^)]*\)/g, '').replace(/×/g, 'x').trim()
          );
          return `m${idx}: Media(search: "${cleanSearch}", type: MANGA, sort: [SEARCH_MATCH, POPULARITY_DESC]) { coverImage { extraLarge large } }`;
        })
        .join(' ');
      const json = await fetchAniListWithBackoff(`query { ${fields} }`);
      const data = json?.data || {};
      chunk.forEach((item, idx) => {
        const entry = data[`m${idx}`];
        const url = entry?.coverImage?.extraLarge || entry?.coverImage?.large || '';
        if (url && !url.startsWith('data:')) {
          catalogCovers[item.id] = url;
        }
      });
    }

    // 3. Server Plan B for any missing catalog covers via MangaDex -> Jikan
    const stillMissing = MANGA_CATALOG.filter((item) => !catalogCovers[item.id]);
    for (const item of stillMissing) {
      const mdUrl = await fetchMangaDexSeriesCover(item.title);
      if (mdUrl) {
        catalogCovers[item.id] = mdUrl;
        continue;
      }
      await sleep(380);
      const jkUrl = await fetchJikanFallbackCover(item.title);
      if (jkUrl) {
        catalogCovers[item.id] = jkUrl;
      }
    }

    // 4. Server Plan B for any missing malId covers via Jikan
    for (const malId of uniqueMalIds) {
      if (malCovers[malId]) continue;
      await sleep(380);
      const jkUrl = await fetchJikanFallbackCover('', malId);
      if (jkUrl) malCovers[malId] = jkUrl;
    }

    catalogCache = {
      catalogCovers,
      malCovers,
      expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
    };

    return { catalogCovers, malCovers };
  })().finally(() => {
    inFlightCatalogWarm = null;
  });

  return inFlightCatalogWarm;
}

function scoreMangaDexCandidate(item: any, targets: string[]): number {
  const mainTitles = Object.values(item?.attributes?.title || {}).map((t) =>
    normalizeMatchText(String(t))
  );
  const allTitles = [
    ...mainTitles,
    ...((item?.attributes?.altTitles || []) as Array<Record<string, string>>)
      .flatMap((alt) => Object.values(alt))
      .map((t) => normalizeMatchText(String(t))),
  ];
  const normTargets = targets.map(normalizeMatchText).filter(Boolean);
  let score = 0;

  for (const target of normTargets) {
    if (mainTitles.some((t) => t === target)) score += 120;
    else if (allTitles.some((t) => t === target)) score += 90;
    else {
      const words = target.split(' ').filter((w) => w.length >= 3);
      if (words.length > 0 && allTitles.some((t) => words.every((w) => t.includes(w)))) {
        score += 45;
      }
    }
  }
  const joined = mainTitles.join(' ');
  if (
    joined.includes('doujin') ||
    joined.includes('anthology') ||
    joined.includes('fan colored') ||
    joined.includes('oneshot')
  ) {
    score -= 80;
  }
  if (item?.attributes?.originalLanguage === 'ja') score += 20;
  if (item?.attributes?.publicationDemographic) score += 10;
  return score;
}

function pickExactMangaDexVolume(
  covers: Array<any>,
  mangaId: string,
  targetVol: number
): { coverUrl: string; fallbackUrls: string[] } | null {
  const targetStr = String(targetVol);
  const paddedStr = targetVol >= 0 && targetVol < 10 ? `0${targetVol}` : targetStr;

  const exactMatches = covers.filter((c) => {
    const rawVol = String(c?.attributes?.volume || '').trim();
    const numVol = Number(rawVol);
    return (
      Boolean(c?.attributes?.fileName) &&
      (rawVol === targetStr ||
        rawVol === paddedStr ||
        (rawVol !== '' && Number.isFinite(numVol) && numVol === targetVol))
    );
  });
  if (exactMatches.length === 0) return null;

  const preferred =
    exactMatches.find((c) => c?.attributes?.locale === 'es') ||
    exactMatches.find((c) => c?.attributes?.locale === 'en') ||
    exactMatches.find((c) => c?.attributes?.locale === 'ja') ||
    exactMatches[0];

  const fileName = preferred?.attributes?.fileName;
  if (!fileName) return null;

  return {
    coverUrl: `https://uploads.mangadex.org/covers/${mangaId}/${fileName}.512.jpg`,
    fallbackUrls: [
      `https://uploads.mangadex.org/covers/${mangaId}/${fileName}.256.jpg`,
      `https://uploads.mangadex.org/covers/${mangaId}/${fileName}`,
    ],
  };
}

async function resolveServerMangaDexExactVolume(
  candidates: string[],
  targetVol: number
): Promise<{ coverUrl: string; fallbackUrls: string[] } | null> {
  for (const title of candidates.slice(0, 3)) {
    const cleanTitle = title.replace(/\([^)]*\)/g, ' ').replace(/×/g, 'x').trim();
    if (!cleanTitle) continue;
    try {
      const searchRes = await fetchWithTimeout(
        `https://api.mangadex.org/manga?title=${encodeURIComponent(cleanTitle)}&limit=6&order[relevance]=desc&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`,
        {},
        5000
      );
      if (!searchRes.ok) continue;
      const searchJson = (await searchRes.json()) as { data?: Array<any> };
      const items = searchJson?.data || [];
      if (items.length === 0) continue;

      const sorted = [...items].sort(
        (a, b) => scoreMangaDexCandidate(b, candidates) - scoreMangaDexCandidate(a, candidates)
      );
      const mangaId = sorted[0]?.id;
      if (!mangaId) continue;

      // Consulta con locales principales primero para obtener más tomos por página sin parámetro inválido volume[]
      const page0Res = await fetchWithTimeout(
        `https://api.mangadex.org/cover?manga[]=${mangaId}&locales[]=es&locales[]=en&locales[]=ja&limit=100&offset=0&order[volume]=asc`,
        {},
        5000
      );

      if (page0Res.ok) {
        const page0Json = (await page0Res.json()) as { data?: Array<any>; total?: number };
        const matched0 = pickExactMangaDexVolume(page0Json?.data || [], mangaId, targetVol);
        if (matched0) return matched0;

        const total = typeof page0Json?.total === 'number' ? page0Json.total : 0;
        if (total > 100) {
          const estOffset = Math.min(
            Math.floor((total - 1) / 100) * 100,
            Math.max(100, Math.floor((targetVol - 1) / 100) * 100)
          );
          const candidateOffsets = Array.from(new Set([estOffset, 100, 200])).filter(
            (off) => off > 0 && off < total
          );
          for (const offset of candidateOffsets.slice(0, 2)) {
            const nextRes = await fetchWithTimeout(
              `https://api.mangadex.org/cover?manga[]=${mangaId}&locales[]=es&locales[]=en&locales[]=ja&limit=100&offset=${offset}&order[volume]=asc`,
              {},
              5000
            );
            if (!nextRes.ok) continue;
            const nextJson = (await nextRes.json()) as { data?: Array<any> };
            const matchedNext = pickExactMangaDexVolume(nextJson?.data || [], mangaId, targetVol);
            if (matchedNext) return matchedNext;
          }
        }
      }

      // Respaldo sin filtro de idioma si la portada solo existe en otro locale
      const allLangRes = await fetchWithTimeout(
        `https://api.mangadex.org/cover?manga[]=${mangaId}&limit=100&offset=0&order[volume]=asc`,
        {},
        5000
      );
      if (allLangRes.ok) {
        const allLangJson = (await allLangRes.json()) as { data?: Array<any> };
        const matchedAll = pickExactMangaDexVolume(allLangJson?.data || [], mangaId, targetVol);
        if (matchedAll) return matchedAll;
      }
    } catch {
      // Continue next candidate
    }
  }
  return null;
}

const EXCLUDED_BUNDLE_REGEX =
  /\b(?:box|pack|coffret|cofre|estuche|integral|omnibus|2\s*in\s*1|3\s*in\s*1|2\s*en\s*1|3\s*en\s*1)\b/i;

function matchesSeriesAndVolumeServer(
  rawTitle: string,
  candidates: string[],
  targetVol: number
): boolean {
  const normCombined = normalizeMatchText(rawTitle);
  if (!normCombined || EXCLUDED_BUNDLE_REGEX.test(normCombined)) return false;

  let matchedSeries = '';
  for (const cand of candidates) {
    const normCand = normalizeMatchText(cand);
    if (!normCand) continue;
    const words = normCand.split(' ').filter((w) => w.length >= 2);
    if (words.length > 0 && words.every((w) => normCombined.includes(w))) {
      matchedSeries = normCand;
      break;
    }
  }
  if (!matchedSeries) return false;

  const withoutYears = rawTitle.replace(/\b(?:19|20)\d{2}\b/g, ' ');
  const normWithoutYears = normalizeMatchText(withoutYears);
  const seriesWords = matchedSeries
    .split(' ')
    .filter((w) => w.length >= 2 && w !== String(targetVol));
  const remainder = seriesWords.reduce(
    (acc, w) => acc.replace(new RegExp(`\\b${w}\\b`, 'gi'), ' '),
    normWithoutYears
  );
  return new RegExp(`\\b0*${targetVol}\\b`).test(remainder);
}

async function resolveServerItunesExactVolume(
  candidates: string[],
  targetVol: number
): Promise<{ coverUrl: string; fallbackUrls: string[] } | null> {
  const cleanTitle = (candidates[0] || '').replace(/\([^)]*\)/g, ' ').replace(/×/g, 'x').trim();
  if (!cleanTitle) return null;
  try {
    const res = await fetchWithTimeout(
      `https://itunes.apple.com/search?term=${encodeURIComponent(`${cleanTitle} Vol ${targetVol}`)}&entity=ebook&limit=8`,
      {},
      3500
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { results?: Array<{ trackName?: string; collectionName?: string; artworkUrl100?: string }> };
    const hit = (json?.results || []).find(
      (r) =>
        r?.artworkUrl100 &&
        matchesSeriesAndVolumeServer(
          `${r.trackName || ''} ${r.collectionName || ''}`,
          candidates,
          targetVol
        )
    );
    if (!hit?.artworkUrl100) return null;
    const hiRes = hit.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x0w.');
    const medRes = hit.artworkUrl100.replace(/\/\d+x\d+bb\./, '/400x0w.');
    return {
      coverUrl: hiRes,
      fallbackUrls: medRes !== hiRes ? [medRes] : [],
    };
  } catch {
    return null;
  }
}

export async function resolveVolumeCoverServer(params: {
  seriesTitle: string;
  volumeNumber: number | null;
  alternateTitles?: string[];
}): Promise<ServerResolvedVolumeCover> {
  const seriesTitle = params.seriesTitle.trim();
  const requestedVol =
    typeof params.volumeNumber === 'number' &&
    Number.isFinite(params.volumeNumber) &&
    params.volumeNumber >= 0
      ? Math.floor(params.volumeNumber)
      : null;
  const targetVol = requestedVol !== null ? requestedVol : 1;

  const cacheKey = `${normalizeMatchText(seriesTitle)}|${requestedVol ?? 'serie'}`;
  const cached = volumeCoverCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const writeVolumeCache = (data: ServerResolvedVolumeCover) => {
    if (volumeCoverCache.size >= MAX_VOLUME_CACHE_ENTRIES) {
      const oldest = volumeCoverCache.keys().next().value;
      if (oldest) volumeCoverCache.delete(oldest);
    }
    volumeCoverCache.set(cacheKey, {
      data,
      expiresAt: Date.now() + VOLUME_CACHE_TTL_MS,
    });
  };

  // Consultar AniList metadata, MangaDex exacto e iTunes Books en paralelo para máxima velocidad
  const cleanSearch = seriesTitle.replace(/\([^)]*\)/g, '').replace(/×/g, 'x').trim();
  const initialCandidates = Array.from(
    new Set([seriesTitle, ...(params.alternateTitles || [])].filter(Boolean))
  );

  const [aniJson, mdInitial, itunesInitial] = await Promise.all([
    fetchAniListWithBackoff(
      'query($search:String){Page(perPage:5){media(search:$search,type:MANGA,sort:[SEARCH_MATCH,POPULARITY_DESC]){format popularity title{romaji english native} synonyms description(asHtml:false) coverImage{extraLarge large}}}}',
      { search: cleanSearch || seriesTitle }
    ),
    resolveServerMangaDexExactVolume(initialCandidates, targetVol),
    resolveServerItunesExactVolume(initialCandidates, targetVol),
  ]);

  const aniList = (aniJson?.data?.Page?.media || []) as Array<any>;
  const sortedAni = [...aniList].sort((a, b) => {
    const aM = a.format === 'MANGA' ? 1 : 0;
    const bM = b.format === 'MANGA' ? 1 : 0;
    if (bM !== aM) return bM - aM;
    return (b.popularity || 0) - (a.popularity || 0);
  });
  const aniMedia = sortedAni[0];
  const aniCover = aniMedia?.coverImage?.extraLarge || aniMedia?.coverImage?.large || null;
  const aniTitle = aniMedia?.title?.romaji || aniMedia?.title?.english || null;
  const aniSynopsis = aniMedia?.description
    ? String(aniMedia.description).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
    : null;
  const aniAlts = [
    aniMedia?.title?.english,
    aniMedia?.title?.romaji,
    ...(Array.isArray(aniMedia?.synonyms) ? aniMedia.synonyms.slice(0, 3) : []),
  ].filter((t): t is string => typeof t === 'string' && t.trim().length > 1);

  const candidates = Array.from(
    new Set([seriesTitle, ...(params.alternateTitles || []), ...aniAlts].filter(Boolean))
  );

  const mdExact =
    mdInitial ||
    (itunesInitial ? null : await resolveServerMangaDexExactVolume(candidates, targetVol));

  if (mdExact) {
    const result: ServerResolvedVolumeCover = {
      coverUrl: mdExact.coverUrl,
      fallbackUrls: [
        ...mdExact.fallbackUrls,
        ...(itunesInitial ? [itunesInitial.coverUrl] : []),
        ...(aniCover ? [aniCover] : []),
      ],
      source: 'mangadex',
      isExactVolume: true,
      isSeriesFallback: false,
      isbn: null,
      canonicalTitle: aniTitle,
      synopsis: aniSynopsis,
    };
    writeVolumeCache(result);
    return result;
  }

  if (itunesInitial) {
    const result: ServerResolvedVolumeCover = {
      coverUrl: itunesInitial.coverUrl,
      fallbackUrls: [...itunesInitial.fallbackUrls, ...(aniCover ? [aniCover] : [])],
      source: 'itunes-books',
      isExactVolume: true,
      isSeriesFallback: false,
      isbn: null,
      canonicalTitle: aniTitle,
      synopsis: aniSynopsis,
    };
    writeVolumeCache(result);
    return result;
  }

  // 2. Plan B: Tomo #1 / portada principal de la serie
  const mdVol1 =
    targetVol !== 1 ? await resolveServerMangaDexExactVolume(candidates, 1) : null;
  const jikanCover =
    !mdVol1 && !aniCover ? await fetchJikanFallbackCover(aniTitle || seriesTitle) : null;
  const fallbackPool = [mdVol1?.coverUrl, aniCover, jikanCover].filter(
    (u): u is string => Boolean(u)
  );

  if (fallbackPool.length > 0) {
    const isSeriesFallback = requestedVol !== null && requestedVol !== 1;
    const result: ServerResolvedVolumeCover = {
      coverUrl: fallbackPool[0],
      fallbackUrls: fallbackPool.slice(1),
      source: mdVol1 ? 'mangadex' : aniCover ? 'anilist' : 'jikan',
      isExactVolume: !isSeriesFallback,
      isSeriesFallback,
      isbn: null,
      canonicalTitle: aniTitle,
      synopsis: aniSynopsis,
    };
    if (!isSeriesFallback) {
      writeVolumeCache(result);
    }
    return result;
  }

  return {
    coverUrl: '',
    fallbackUrls: [],
    source: 'fallback',
    isExactVolume: false,
    isSeriesFallback: false,
    isbn: null,
    canonicalTitle: aniTitle,
    synopsis: aniSynopsis,
  };
}
