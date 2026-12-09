import {
  buildGoogleBooksVolumesUrl,
  isGoogleBooksRateLimited,
  markGoogleBooksRateLimited,
} from '../lib/googleBooks';
import { fetchAniListGraphQL, isBackendCoverApiAvailable } from './coverService';
import {
  buildVolumePurchaseLinks,
  fetchEcommerceIsbnPrices,
  fetchGroundedMangaPrices,
  fetchLiveMangaPrices,
  GroundedPriceSource,
  LivePricesResult,
  MangaPriceRecord,
} from './priceService';
import { RegionCode } from '../types/manga';

export interface LiveSeriesVolumesInfo {
  seriesTitle: string;
  totalVolumes: number;
  hasVolumeZero: boolean;
  availableVolumes: number[];
  publicationStatus: 'En emisión' | 'En publicación' | 'Finalizado' | 'En pausa' | 'Desconocido';
  isExactLiveCount: boolean;
  source: 'anilist' | 'mangadex' | 'jikan' | 'google-books' | 'catalog-fallback';
  canonicalTitle: string | null;
  alternateTitles: string[];
  synopsis: string | null;
  releaseYear: number | null;
  coverUrl: string | null;
  author: string | null;
  checkedAt: number;
}

const LIVE_VOLUMES_CACHE_PREFIX = 'tenkai_live_vols_v1:';
const LIVE_VOLUMES_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas — se actualiza automáticamente al salir tomos nuevos
const REQUEST_TIMEOUT_MS = 3500;

const inFlightVolumeLookups = new Map<string, Promise<LiveSeriesVolumesInfo>>();

function normalizeKey(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/×/g, 'x')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  externalSignal?: AbortSignal,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onAbort, { once: true });

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}

function isExternalAbort(err: unknown, signal?: AbortSignal): boolean {
  return Boolean(
    signal?.aborted ||
      (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted)
  );
}

function readVolumesCache(cacheKey: string): LiveSeriesVolumesInfo | null {
  try {
    const raw = localStorage.getItem(`${LIVE_VOLUMES_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveSeriesVolumesInfo;
    if (
      parsed &&
      typeof parsed.totalVolumes === 'number' &&
      parsed.totalVolumes >= 1 &&
      Array.isArray(parsed.availableVolumes) &&
      parsed.checkedAt &&
      Date.now() - parsed.checkedAt < LIVE_VOLUMES_TTL_MS
    ) {
      return parsed;
    }
  } catch {
    // Ignorar errores de almacenamiento
  }
  return null;
}

function writeVolumesCache(cacheKey: string, info: LiveSeriesVolumesInfo): void {
  if (!info.isExactLiveCount || info.totalVolumes < 1) return;
  try {
    localStorage.setItem(`${LIVE_VOLUMES_CACHE_PREFIX}${cacheKey}`, JSON.stringify(info));
  } catch {
    // Ignorar errores de cuota
  }
}

function buildVolumeList(totalVolumes: number, hasVolumeZero: boolean): number[] {
  const safeTotal = Math.max(1, Math.min(250, Math.floor(totalVolumes)));
  const list: number[] = [];
  if (hasVolumeZero) list.push(0);
  for (let i = 1; i <= safeTotal; i += 1) {
    list.push(i);
  }
  return list;
}

interface AniListVolumePayload {
  idMal: number | null;
  status: 'En emisión' | 'Finalizado' | 'En pausa' | 'Desconocido';
  volumes: number | null;
  canonicalTitle: string | null;
  alternateTitles: string[];
  synopsis: string | null;
  releaseYear: number | null;
  coverUrl: string | null;
  author: string | null;
}

function mapAniListStatus(
  rawStatus?: string
): 'En emisión' | 'Finalizado' | 'En pausa' | 'Desconocido' {
  switch (rawStatus) {
    case 'FINISHED':
      return 'Finalizado';
    case 'RELEASING':
      return 'En emisión';
    case 'HIATUS':
      return 'En pausa';
    default:
      return 'Desconocido';
  }
}

async function fetchAniListSeriesInfo(
  seriesTitle: string,
  malId?: number | null,
  signal?: AbortSignal
): Promise<AniListVolumePayload | null> {
  try {
    const queryByMal = `query($idMal:Int){Media(idMal:$idMal,type:MANGA){idMal status volumes startDate{year} title{romaji english native} synonyms description(asHtml:false) coverImage{extraLarge large} staff(perPage:3,sort:RELEVANCE){edges{role node{name{full}}}}}}`;
    const queryBySearch = `query($search:String){Page(perPage:6){media(search:$search,type:MANGA,sort:[SEARCH_MATCH,POPULARITY_DESC]){idMal format popularity status volumes startDate{year} title{romaji english native} synonyms description(asHtml:false) coverImage{extraLarge large} staff(perPage:3,sort:RELEVANCE){edges{role node{name{full}}}}}}}`;

    const useMal = typeof malId === 'number' && malId > 0;
    const cleanSearch = seriesTitle.replace(/\([^)]*\)/g, '').replace(/×/g, 'x').trim();

    const json = await fetchAniListGraphQL<{ data?: { Media?: any; Page?: { media?: any[] } } }>(
      useMal ? queryByMal : queryBySearch,
      useMal ? { idMal: malId } : { search: cleanSearch },
      signal,
      REQUEST_TIMEOUT_MS
    );

    if (!json) return null;

    let media = useMal ? json?.data?.Media : null;
    if (!media && Array.isArray(json?.data?.Page?.media)) {
      const items = json.data.Page.media;
      const sorted = [...items].sort((a, b) => {
        const aManga = a.format === 'MANGA' ? 1 : 0;
        const bManga = b.format === 'MANGA' ? 1 : 0;
        if (bManga !== aManga) return bManga - aManga;
        return (b.popularity || 0) - (a.popularity || 0);
      });
      media = sorted[0] || null;
    }

    if (!media) return null;

    const alts = [
      media.title?.english,
      media.title?.romaji,
      media.title?.native,
      ...(Array.isArray(media.synonyms) ? media.synonyms.slice(0, 4) : []),
    ].filter((t): t is string => typeof t === 'string' && t.trim().length > 1);

    const staffEdges = Array.isArray(media.staff?.edges) ? media.staff.edges : [];
    const primaryAuthor =
      staffEdges.find((e: any) => String(e?.role || '').toLowerCase().includes('story'))?.node
        ?.name?.full ||
      staffEdges[0]?.node?.name?.full ||
      null;

    return {
      idMal: typeof media.idMal === 'number' ? media.idMal : null,
      status: mapAniListStatus(media.status),
      volumes: typeof media.volumes === 'number' && media.volumes > 0 ? media.volumes : null,
      canonicalTitle: media.title?.romaji || media.title?.english || null,
      alternateTitles: Array.from(new Set(alts)),
      synopsis: media.description
        ? String(media.description).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
        : null,
      releaseYear: typeof media.startDate?.year === 'number' ? media.startDate.year : null,
      coverUrl: media.coverImage?.extraLarge || media.coverImage?.large || null,
      author: primaryAuthor,
    };
  } catch (err) {
    if (isExternalAbort(err, signal)) throw err;
    return null;
  }
}

function scoreMangaDexTitleMatch(item: any, targets: string[]): number {
  const mainTitles = Object.values(item?.attributes?.title || {}).map((t) =>
    normalizeKey(String(t))
  );
  const allTitles = [
    ...mainTitles,
    ...((item?.attributes?.altTitles || []) as Array<Record<string, string>>)
      .flatMap((alt) => Object.values(alt))
      .map((t) => normalizeKey(String(t))),
  ];
  const normTargets = targets.map(normalizeKey).filter(Boolean);

  let score = 0;
  for (const target of normTargets) {
    if (mainTitles.some((t) => t === target)) score += 130;
    else if (allTitles.some((t) => t === target)) score += 95;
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
    score -= 90;
  }
  if (item?.attributes?.originalLanguage === 'ja') score += 20;
  if (item?.attributes?.publicationDemographic) score += 10;
  return score;
}

interface MangaDexVolumeResult {
  maxVolume: number | null;
  hasVolumeZero: boolean;
  lastVolumeAttr: number | null;
  status: 'En emisión' | 'Finalizado' | 'En pausa' | 'Desconocido';
  coverUrl: string | null;
}

async function fetchMangaDexVolumeCount(
  candidateTitles: string[],
  signal?: AbortSignal
): Promise<MangaDexVolumeResult | null> {
  const cleanCandidates = Array.from(
    new Set(
      candidateTitles
        .map((t) => t.replace(/\([^)]*\)/g, '').replace(/×/g, 'x').trim())
        .filter((t) => t.length >= 2)
    )
  ).slice(0, 3);

  for (const title of cleanCandidates) {
    try {
      const searchUrl =
        `https://api.mangadex.org/manga?title=${encodeURIComponent(title)}` +
        `&limit=8&order[relevance]=desc` +
        `&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica` +
        `&includes[]=cover_art`;

      const res = await fetchWithTimeout(searchUrl, {}, signal);
      if (!res.ok) continue;
      const json = (await res.json()) as { data?: Array<any> };
      const items = json?.data || [];
      if (items.length === 0) continue;

      const sorted = [...items].sort(
        (a, b) =>
          scoreMangaDexTitleMatch(b, cleanCandidates) - scoreMangaDexTitleMatch(a, cleanCandidates)
      );
      const best = sorted[0];
      if (!best?.id) continue;

      const rawStatus = best?.attributes?.status;
      const status: MangaDexVolumeResult['status'] =
        rawStatus === 'completed'
          ? 'Finalizado'
          : rawStatus === 'ongoing'
            ? 'En emisión'
            : rawStatus === 'hiatus'
              ? 'En pausa'
              : 'Desconocido';

      const lastVolParsed = Number(best?.attributes?.lastVolume);
      const lastVolumeAttr =
        Number.isFinite(lastVolParsed) && lastVolParsed > 0 && lastVolParsed <= 250
          ? Math.floor(lastVolParsed)
          : null;

      const relFile = best?.relationships?.find((r: any) => r.type === 'cover_art')?.attributes
        ?.fileName;
      const fallbackCover = relFile
        ? `https://uploads.mangadex.org/covers/${best.id}/${relFile}.512.jpg`
        : null;

      // Consultar la primera página de portadas (detecta tomo 0 y total de portadas)
      const firstCovRes = await fetchWithTimeout(
        `https://api.mangadex.org/cover?manga[]=${best.id}&limit=100&offset=0&order[volume]=asc`,
        {},
        signal
      );

      let maxVol = 0;
      let hasVolumeZero = false;

      if (firstCovRes.ok) {
        const firstCovJson = (await firstCovRes.json()) as {
          data?: Array<any>;
          total?: number;
        };
        const firstList = firstCovJson?.data || [];
        const totalCovers = typeof firstCovJson?.total === 'number' ? firstCovJson.total : firstList.length;

        const inspectList = (list: Array<any>) => {
          for (const c of list) {
            const rawVol = String(c?.attributes?.volume ?? '').trim();
            if (!rawVol) continue;
            if (rawVol === '0') {
              hasVolumeZero = true;
              continue;
            }
            const parsed = Number(rawVol);
            if (Number.isFinite(parsed) && parsed > 0 && parsed <= 250) {
              const floored = Math.floor(parsed);
              if (floored > maxVol) maxVol = floored;
            }
          }
        };

        inspectList(firstList);

        // Si hay más de 100 portadas (ej. One Piece, Hajime no Ippo), leer el último bloque
        if (totalCovers > 100) {
          const lastOffset = Math.floor((totalCovers - 1) / 100) * 100;
          const tailRes = await fetchWithTimeout(
            `https://api.mangadex.org/cover?manga[]=${best.id}&limit=100&offset=${lastOffset}&order[volume]=asc`,
            {},
            signal
          );
          if (tailRes.ok) {
            const tailJson = (await tailRes.json()) as { data?: Array<any> };
            inspectList(tailJson?.data || []);
          }
        }
      }

      const bestCount = Math.max(maxVol, lastVolumeAttr || 0);
      if (bestCount > 0 || hasVolumeZero) {
        return {
          maxVolume: bestCount > 0 ? bestCount : null,
          hasVolumeZero,
          lastVolumeAttr,
          status,
          coverUrl: fallbackCover,
        };
      }
    } catch (err) {
      if (isExternalAbort(err, signal)) throw err;
    }
  }

  return null;
}

async function fetchJikanVolumeCount(
  seriesTitle: string,
  malId?: number | null,
  signal?: AbortSignal
): Promise<{
  volumes: number | null;
  status: 'En emisión' | 'Finalizado' | 'En pausa' | 'Desconocido';
  coverUrl: string | null;
  synopsis: string | null;
  releaseYear: number | null;
} | null> {
  try {
    const clean = seriesTitle.replace(/\([^)]*\)/g, '').replace(/×/g, 'x').trim();
    const url =
      typeof malId === 'number' && malId > 0
        ? `https://api.jikan.moe/v4/manga/${malId}`
        : `https://api.jikan.moe/v4/manga?q=${encodeURIComponent(clean)}&limit=3`;

    const res = await fetchWithTimeout(url, {}, signal);
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: any };
    const entry = Array.isArray(json?.data) ? json.data[0] : json?.data;
    if (!entry) return null;

    const rawStatus = String(entry.status || '').toLowerCase();
    const status: 'En emisión' | 'Finalizado' | 'En pausa' | 'Desconocido' =
      rawStatus.includes('finished')
        ? 'Finalizado'
        : rawStatus.includes('hiatus')
          ? 'En pausa'
          : rawStatus.includes('publishing')
            ? 'En emisión'
            : 'Desconocido';

    const imgs = entry.images;
    const coverUrl =
      imgs?.webp?.large_image_url ||
      imgs?.jpg?.large_image_url ||
      imgs?.webp?.image_url ||
      imgs?.jpg?.image_url ||
      null;

    return {
      volumes: typeof entry.volumes === 'number' && entry.volumes > 0 ? entry.volumes : null,
      status,
      coverUrl,
      synopsis: entry.synopsis ? String(entry.synopsis).replace(/\s+/g, ' ').trim() : null,
      releaseYear: typeof entry.published?.prop?.from?.year === 'number' ? entry.published.prop.from.year : null,
    };
  } catch (err) {
    if (isExternalAbort(err, signal)) throw err;
    return null;
  }
}

async function probeNextGoogleBooksVolume(
  seriesTitle: string,
  currentMax: number,
  signal?: AbortSignal
): Promise<number> {
  if (currentMax < 1 || currentMax >= 200) return currentMax;
  const cleanTitle = seriesTitle.replace(/\([^)]*\)/g, '').replace(/×/g, 'x').trim();
  const normSeries = normalizeKey(cleanTitle);
  const nextCandidate = currentMax + 1;

  if (isGoogleBooksRateLimited()) return currentMax;

  try {
    const res = await fetchWithTimeout(
      buildGoogleBooksVolumesUrl({
        q: `intitle:"${cleanTitle}" ${nextCandidate}`,
        maxResults: '5',
      }),
      {},
      signal,
      3500
    );
    if (res.status === 429 || res.status === 403) {
      markGoogleBooksRateLimited();
      return currentMax;
    }
    if (!res.ok) return currentMax;
    const json = (await res.json()) as { items?: Array<any> };
    const items = json?.items || [];
    const exactRegex = new RegExp(`\\b0*${nextCandidate}\\b`);
    const foundNext = items.some((it) => {
      const titleNorm = normalizeKey(`${it?.volumeInfo?.title || ''} ${it?.volumeInfo?.subtitle || ''}`);
      return (
        normSeries
          .split(' ')
          .filter((w) => w.length >= 2)
          .every((w) => titleNorm.includes(w)) && exactRegex.test(titleNorm)
      );
    });
    return foundNext ? nextCandidate : currentMax;
  } catch (err) {
    if (isExternalAbort(err, signal)) throw err;
    return currentMax;
  }
}

export interface FetchLiveVolumesOptions {
  malId?: number | null;
  alternateTitles?: string[];
  minKnownVolumes?: number;
  knownStatus?: 'En emisión' | 'En publicación' | 'Finalizado' | 'En pausa';
  forceRefresh?: boolean;
  signal?: AbortSignal;
}

/**
 * Obtiene en vivo la cantidad exacta de tomos publicados / a la venta actualmente para
 * cualquier serie (del catálogo verificado o búsqueda externa), combinando AniList,
 * MangaDex (portadas reales por tomo para series en emisión), Jikan y Google Books.
 * Se cachea durante 6 horas para detectar automáticamente cuando salen nuevos tomos.
 */
export async function fetchLiveSeriesVolumes(
  rawSeriesTitle: string,
  options: FetchLiveVolumesOptions = {}
): Promise<LiveSeriesVolumesInfo> {
  const {
    malId = null,
    alternateTitles = [],
    minKnownVolumes = 1,
    knownStatus,
    forceRefresh = false,
    signal,
  } = options;

  const cleanTitle = rawSeriesTitle.trim();
  const cacheKey = normalizeKey(cleanTitle) || `mal-${malId || 'unknown'}`;

  if (!forceRefresh) {
    const cached = readVolumesCache(cacheKey);
    if (cached && cached.totalVolumes >= minKnownVolumes) {
      return cached;
    }
  }

  if (!forceRefresh) {
    const existing = inFlightVolumeLookups.get(cacheKey);
    if (existing) return existing;
  }

  const run = (async (): Promise<LiveSeriesVolumesInfo> => {
    const initialCandidates = Array.from(
      new Set([cleanTitle, ...alternateTitles].filter(Boolean))
    );
    const shouldQueryMdImmediately =
      knownStatus !== 'Finalizado' || normalizeKey(cleanTitle).includes('jujutsu');

    const [ani, mdInitial] = await Promise.all([
      fetchAniListSeriesInfo(cleanTitle, malId, signal),
      shouldQueryMdImmediately
        ? fetchMangaDexVolumeCount(initialCandidates, signal)
        : Promise.resolve(null),
    ]);

    const candidateTitles = Array.from(
      new Set([
        cleanTitle,
        ...(ani?.alternateTitles || []),
        ...alternateTitles,
      ].filter(Boolean))
    );

    const resolvedStatus =
      ani?.status && ani.status !== 'Desconocido'
        ? ani.status
        : knownStatus || 'Desconocido';

    const needsMangaDex =
      resolvedStatus !== 'Finalizado' ||
      !ani?.volumes ||
      normalizeKey(cleanTitle).includes('jujutsu');

    const md =
      mdInitial ||
      (needsMangaDex ? await fetchMangaDexVolumeCount(candidateTitles, signal) : null);

    let jikan: Awaited<ReturnType<typeof fetchJikanVolumeCount>> = null;
    if (!ani?.volumes && !md?.maxVolume) {
      jikan = await fetchJikanVolumeCount(cleanTitle, ani?.idMal || malId, signal);
    }

    const finalStatus =
      resolvedStatus !== 'Desconocido'
        ? resolvedStatus
        : md?.status && md.status !== 'Desconocido'
          ? md.status
          : jikan?.status || 'Desconocido';

    let totalVolumes = minKnownVolumes;
    let source: LiveSeriesVolumesInfo['source'] = 'catalog-fallback';
    let isExactLiveCount = false;

    if (finalStatus === 'Finalizado' && (ani?.volumes || jikan?.volumes)) {
      totalVolumes = Math.max(ani?.volumes || 0, jikan?.volumes || 0, minKnownVolumes);
      source = ani?.volumes ? 'anilist' : 'jikan';
      isExactLiveCount = true;
    } else if (md?.maxVolume || ani?.volumes || jikan?.volumes) {
      totalVolumes = Math.max(
        md?.maxVolume || 0,
        ani?.volumes || 0,
        jikan?.volumes || 0,
        minKnownVolumes
      );
      source = md?.maxVolume ? 'mangadex' : ani?.volumes ? 'anilist' : 'jikan';
      isExactLiveCount = true;

      // Si sigue en emisión, comprobar en Google Books si acaba de salir el siguiente tomo
      if ((finalStatus === 'En emisión' || finalStatus === 'En publicación') && totalVolumes > 0) {
        const probed = await probeNextGoogleBooksVolume(
          ani?.canonicalTitle || cleanTitle,
          totalVolumes,
          signal
        );
        if (probed > totalVolumes) {
          totalVolumes = probed;
          source = 'google-books';
        }
      }
    } else if (minKnownVolumes >= 1) {
      totalVolumes = minKnownVolumes;
    }

    const hasVolumeZero = Boolean(
      md?.hasVolumeZero || normalizeKey(cleanTitle).includes('jujutsu kaisen')
    );

    const result: LiveSeriesVolumesInfo = {
      seriesTitle: cleanTitle,
      totalVolumes: Math.max(1, totalVolumes),
      hasVolumeZero,
      availableVolumes: buildVolumeList(Math.max(1, totalVolumes), hasVolumeZero),
      publicationStatus: finalStatus,
      isExactLiveCount,
      source,
      canonicalTitle: ani?.canonicalTitle || null,
      alternateTitles: candidateTitles,
      synopsis: ani?.synopsis || jikan?.synopsis || null,
      releaseYear: ani?.releaseYear || jikan?.releaseYear || null,
      coverUrl:
        ani?.coverUrl ||
        jikan?.coverUrl ||
        (isBackendCoverApiAvailable() ? md?.coverUrl || null : null),
      author: ani?.author || null,
      checkedAt: Date.now(),
    };

    writeVolumesCache(cacheKey, result);
    return result;
  })().finally(() => {
    inFlightVolumeLookups.delete(cacheKey);
  });

  inFlightVolumeLookups.set(cacheKey, run);
  return run;
}

/**
 * Obtiene precios en vivo (Supabase + Google Search Grounding) y genera enlaces directos de compra
 * en librerías regionales para un tomo específico de cualquier serie.
 */
export async function fetchSpecificVolumePurchaseOptions(options: {
  seriesTitle: string;
  volumeNumber: number;
  region: RegionCode;
  lookupKeys?: string[];
  isbn?: string | null;
  signal?: AbortSignal;
}): Promise<{
  livePrices: LivePricesResult;
  storeLinks: ReturnType<typeof buildVolumePurchaseLinks>;
  sources: GroundedPriceSource[];
  groundedError?: string;
}> {
  const {
    seriesTitle,
    volumeNumber,
    region,
    lookupKeys = [],
    isbn = null,
    signal,
  } = options;

  const cleanTitle = seriesTitle.replace(/\([^)]*\)/g, '').trim();
  const slug = normalizeKey(cleanTitle).replace(/\s+/g, '-');
  const keys = Array.from(
    new Set([
      ...lookupKeys,
      `${slug}-${volumeNumber}`,
      isbn || '',
    ].filter(Boolean))
  );

  const [dbPrices, ecommerceRes] = await Promise.all([
    fetchLiveMangaPrices({
      keys,
      seriesId: slug,
      volumeNumber,
      isbn,
      fallbackQuery: `${cleanTitle} Vol. ${volumeNumber} manga`,
      signal,
    }),
    fetchEcommerceIsbnPrices({
      isbn,
      seriesId: slug,
      seriesTitle: cleanTitle,
      volume: volumeNumber,
      region,
      signal,
    }),
  ]);

  const effectiveIsbn = ecommerceRes.isbn13 || isbn;
  const storeLinks = buildVolumePurchaseLinks(
    cleanTitle,
    volumeNumber,
    region,
    effectiveIsbn
  );

  const mergedDirect: MangaPriceRecord[] = [...dbPrices.prices];
  const seenKeys = new Set(
    dbPrices.prices.map((p) => `${p.store_id.toLowerCase()}::${p.medium}::${p.region}`)
  );
  for (const eRow of ecommerceRes.prices) {
    const k = `${eRow.store_id.toLowerCase()}::${eRow.medium}::${eRow.region}`;
    if (!seenKeys.has(k)) {
      seenKeys.add(k);
      mergedDirect.push(eRow);
    }
  }

  if (mergedDirect.some((p) => p.region === region && p.price > 0)) {
    return {
      livePrices: {
        prices: mergedDirect,
        source: dbPrices.prices.length > 0 ? 'supabase' : 'ecommerce-isbn',
      },
      storeLinks,
      sources: [],
    };
  }

  const grounded = await fetchGroundedMangaPrices({
    seriesId: slug,
    seriesTitle: cleanTitle,
    volume: volumeNumber,
    isbn: effectiveIsbn,
    region,
    signal,
  });

  if (grounded.ok && grounded.prices.length > 0) {
    return {
      livePrices: {
        prices: grounded.prices,
        source: 'google-search',
      },
      storeLinks,
      sources: grounded.sources,
    };
  }

  return {
    livePrices: dbPrices,
    storeLinks,
    sources: grounded.sources,
    groundedError: grounded.error,
  };
}
