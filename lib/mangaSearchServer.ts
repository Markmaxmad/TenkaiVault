import { GoogleGenAI, Type } from '@google/genai';
import { verifyMangaCoverWithAi } from './coverVerificationServer';

export type ServerRegionCode = 'ES' | 'MX' | 'LATAM';

export interface ServerStoreOffer {
  store: string;
  priceText: string;
  priceVerified: boolean;
  shipping: string;
  inStock: boolean | null;
  buyUrl: string;
  isDirectGrounded: boolean;
}

export interface ServerMangaCard {
  id: string;
  seriesTitle: string;
  volumeNumber: number | null;
  volumeLabel: string;
  author: string;
  genre: string;
  editorialEs: string;
  totalVolumes: string;
  editionType: string;
  synopsis: string;
  updatedPriceSummary: string;
  bestPriceText: string;
  coverUrl: string | null;
  fallbackCoverUrl: string | null;
  fallbackCoverUrls?: string[];
  isSeriesCoverFallback?: boolean;
  stores: ServerStoreOffer[];
}

export interface ServerSearchPayload {
  query: string;
  summary: string;
  results: ServerMangaCard[];
  relatedQueries: string[];
  sources: { title: string; url: string }[];
  region: ServerRegionCode;
  updatedAt: string;
  poweredBy: string;
}

const REGION_CONTEXT: Record<
  ServerRegionCode,
  { label: string; currency: string; stores: string }
> = {
  ES: {
    label: 'España',
    currency: 'EUR (€)',
    stores: 'Amazon España, Casa del Libro, Norma Comics, Fnac España',
  },
  MX: {
    label: 'México',
    currency: 'MXN ($ pesos mexicanos)',
    stores: 'Amazon México, Panini México, Mercado Libre MX, Buscalibre MX',
  },
  LATAM: {
    label: 'Latinoamérica',
    currency: 'USD ($ dólares estadounidenses)',
    stores: 'Buscalibre, Amazon Global, Mercado Libre, Ivrea / Panini',
  },
};

export function sanitizeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

const PROTECTED_NUMBERED_TITLES = [
  'Kaiju No. 8',
  'Mob Psycho 100',
  '20th Century Boys',
  '07-Ghost',
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function protectServerNumberedTitles(input: string): {
  masked: string;
  restore: (str: string) => string;
} {
  let masked = input;
  const replacements: Array<{ token: string; original: string }> = [];

  PROTECTED_NUMBERED_TITLES.forEach((title, idx) => {
    const patternBody = escapeRegex(title)
      .replace(/No\\\./gi, 'No\\.?')
      .replace(/\\ /g, '\\s+')
      .replace(/-/g, '[-\\s]?');
    const regex = new RegExp(`\\b${patternBody}\\b`, 'i');
    const match = masked.match(regex);
    if (match) {
      const token = `__PROTECTED_SERIES_${idx}__`;
      replacements.push({ token, original: match[0] });
      masked = masked.replace(regex, token);
    }
  });

  return {
    masked,
    restore: (str: string) => {
      let out = str;
      for (const { token, original } of replacements) {
        out = out.replace(token, original);
      }
      return out;
    },
  };
}

/**
 * Extrae el título limpio de la serie y el número de tomo si el usuario escribió algo como
 * "manga naruto vol. 5", "Blue Lock tomo 12", "Jujutsu Kaisen 0" o "One Piece #104".
 */
export function parseSeriesAndVolume(rawQuery: string): {
  seriesHint: string;
  volumeNumber: number | null;
} {
  const { masked, restore } = protectServerNumberedTitles(rawQuery.trim());
  let working = masked;
  let volumeNumber: number | null = null;

  const volMatch = working.match(
    /(?:\b(?:vol(?:umen)?|tomo|t\.?|n[úu]m(?:ero)?|edici[oó]n)\s*\.?\s*#?|#)\s*(\d{1,3})\b/i
  );
  if (volMatch) {
    volumeNumber = Number(volMatch[1]);
    working = working.replace(volMatch[0], ' ');
  } else {
    const trailingNum = working.match(/\b(\d{1,3})\s*$/);
    if (trailingNum) {
      volumeNumber = Number(trailingNum[1]);
      working = working.replace(trailingNum[0], ' ');
    }
  }

  working = restore(working)
    .replace(
      /\b(manga|comic|c[oó]mic|precio|comprar|donde|d[oó]nde|en|espa[ñn]a|m[eé]xico|mexico|latam|barato|oferta|espa[ñn]ol)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();

  return {
    seriesHint: working || rawQuery.trim(),
    volumeNumber,
  };
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 4200): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

interface AniListServerMeta {
  canonicalTitle: string | null;
  candidateTitles: string[];
  coverUrl: string | null;
}

function normalizeServerMatchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreServerMangaDexItem(
  item: {
    attributes?: {
      title?: Record<string, string>;
      altTitles?: Array<Record<string, string>>;
      originalLanguage?: string;
      publicationDemographic?: string | null;
    };
  },
  targets: string[]
): number {
  const allTitles = [
    ...Object.values(item.attributes?.title || {}),
    ...(item.attributes?.altTitles || []).flatMap((alt) => Object.values(alt)),
  ].map(normalizeServerMatchText);

  const mainTitles = Object.values(item.attributes?.title || {}).map(normalizeServerMatchText);
  const normTargets = targets.map(normalizeServerMatchText).filter(Boolean);

  let score = 0;

  for (const target of normTargets) {
    if (mainTitles.some((t) => t === target)) {
      score += 120;
    } else if (allTitles.some((t) => t === target)) {
      score += 90;
    } else {
      const words = target.split(' ').filter((w) => w.length >= 3);
      if (words.length > 0 && allTitles.some((t) => words.every((w) => t.includes(w)))) {
        score += 45;
      }
    }
  }

  const joinedMain = mainTitles.join(' ');
  const askedForSpecial = normTargets.some(
    (t) => t.includes('doujin') || t.includes('anthology') || t.includes('colored')
  );
  if (
    !askedForSpecial &&
    (joinedMain.includes('doujin') ||
      joinedMain.includes('anthology') ||
      joinedMain.includes('fan colored') ||
      joinedMain.includes('colored') ||
      joinedMain.includes('oneshot'))
  ) {
    score -= 80;
  }

  if (item.attributes?.originalLanguage === 'ja') score += 20;
  if (item.attributes?.publicationDemographic) score += 10;

  return score;
}

const EXCLUDED_SERVER_BUNDLE_REGEX =
  /\b(box\s*set|pack|coffret|cofre|estuche|omnibus|3[-\s]*in[-\s]*1|2[-\s]*in[-\s]*1|3[-\s]*en[-\s]*1|2[-\s]*en[-\s]*1|big\s*edition|colossal|deluxe|artbook|fanbook|guidebook|light\s*novel|novela|coloring)\b/i;

function matchesServerSeriesAndVolume(
  bookTitle: string,
  candidateTitles: string[],
  targetVol: number
): boolean {
  if (!bookTitle || EXCLUDED_SERVER_BUNDLE_REGEX.test(bookTitle)) return false;

  const normBook = normalizeServerMatchText(bookTitle);
  let matchedSeriesNorm: string | null = null;

  for (const candidate of candidateTitles) {
    const normCand = normalizeServerMatchText(candidate);
    if (!normCand) continue;
    const words = normCand.split(' ').filter((w) => w.length >= 2);
    const matchesAllWords =
      words.length > 0 && words.every((w) => normBook.includes(w));
    if (normBook.includes(normCand) || matchesAllWords) {
      if (!matchedSeriesNorm || normCand.length > matchedSeriesNorm.length) {
        matchedSeriesNorm = normCand;
      }
    }
  }

  if (!matchedSeriesNorm) return false;

  const remainder = normBook.replace(matchedSeriesNorm, ' ').replace(/\s+/g, ' ').trim();
  const volRegex = new RegExp(
    `(?:\\b(?:vol|volume|tomo|t|v|no|num)\\s*0*${targetVol}\\b|^0*${targetVol}\\b|\\b0*${targetVol}\\s*(?:$|edition|edicion|japanese|manga))`,
    'i'
  );
  if (volRegex.test(remainder)) return true;

  const numMatches = remainder.match(/\b\d{1,3}\b/g);
  if (numMatches && numMatches.some((n) => Number(n) === targetVol)) {
    return true;
  }
  return false;
}

/**
 * Busca la portada exacta del volumen en MangaDex y Google Books (usando resolución canónica de AniList),
 * y obtiene portadas de AniList y Jikan como respaldo.
 */
async function resolveMangaCover(
  seriesTitle: string,
  volumeNumber: number | null
): Promise<{
  coverUrl: string | null;
  fallbackCoverUrl: string | null;
  fallbackCoverUrls: string[];
  isSeriesCoverFallback: boolean;
}> {
  const cleanTitle = seriesTitle.trim();
  if (!cleanTitle) {
    return {
      coverUrl: null,
      fallbackCoverUrl: null,
      fallbackCoverUrls: [],
      isSeriesCoverFallback: false,
    };
  }

  const aniMeta = await resolveAniListServerMeta(cleanTitle);
  const candidateTitles = Array.from(
    new Set([cleanTitle, ...aniMeta.candidateTitles].filter(Boolean))
  );

  const [mangadexRes, jikanUrl, googleBooksRes] = await Promise.all([
    resolveMangaDexCover(candidateTitles, volumeNumber),
    resolveJikanSeriesCover(aniMeta.canonicalTitle || cleanTitle),
    resolveGoogleBooksServerCover(candidateTitles, volumeNumber),
  ]);

  const exactCandidates = [...mangadexRes.exactUrls, ...googleBooksRes.exactUrls]
    .map((u) => sanitizeUrl(u))
    .filter((u): u is string => Boolean(u));

  const seriesFallbackCandidates = [
    ...mangadexRes.seriesUrls,
    aniMeta.coverUrl,
    jikanUrl,
    ...googleBooksRes.fallbackUrls,
  ]
    .map((u) => sanitizeUrl(u))
    .filter((u): u is string => Boolean(u));

  const hasSpecificVolumeRequest = volumeNumber !== null && volumeNumber >= 0;
  let verifiedExact: string | null = null;
  let verifiedSeries: string | null = null;
  const approvedFallbacks: string[] = [];

  for (const url of exactCandidates.slice(0, 3)) {
    const check = await verifyMangaCoverWithAi({
      imageUrl: url,
      seriesTitle: aniMeta.canonicalTitle || cleanTitle,
      requestedVolume: volumeNumber,
      alternateTitles: candidateTitles,
    });
    if (check.body.analyzedByAi && check.body.verdict === 'random_or_invalid') {
      continue;
    }
    if (
      !check.body.analyzedByAi ||
      check.body.verdict === 'exact_volume' ||
      !hasSpecificVolumeRequest
    ) {
      if (!verifiedExact) verifiedExact = url;
      else approvedFallbacks.push(url);
    } else {
      if (!verifiedSeries) verifiedSeries = url;
      else approvedFallbacks.push(url);
    }
    if (verifiedExact) break;
  }

  if (!verifiedExact && !verifiedSeries) {
    for (const url of seriesFallbackCandidates.slice(0, 3)) {
      const check = await verifyMangaCoverWithAi({
        imageUrl: url,
        seriesTitle: aniMeta.canonicalTitle || cleanTitle,
        requestedVolume: volumeNumber,
        alternateTitles: candidateTitles,
      });
      if (check.body.analyzedByAi && check.body.verdict === 'random_or_invalid') {
        continue;
      }
      if (!verifiedSeries) verifiedSeries = url;
      else approvedFallbacks.push(url);
      break;
    }
  }

  const remainingSafe = Array.from(
    new Set([
      ...approvedFallbacks,
      ...seriesFallbackCandidates.filter((u) => u !== verifiedExact && u !== verifiedSeries),
    ])
  );

  const primary = verifiedExact || verifiedSeries || remainingSafe[0] || null;
  const fallbackCoverUrls = remainingSafe.filter((u) => u !== primary);

  return {
    coverUrl: primary,
    fallbackCoverUrl: fallbackCoverUrls[0] || null,
    fallbackCoverUrls,
    isSeriesCoverFallback: Boolean(
      primary && hasSpecificVolumeRequest && !verifiedExact && volumeNumber !== 1
    ),
  };
}

async function resolveMangaDexCover(
  candidateTitles: string[],
  volumeNumber: number | null
): Promise<{ exactUrls: string[]; seriesUrls: string[] }> {
  const targetVol = volumeNumber !== null && volumeNumber >= 0 ? volumeNumber : 1;
  const isSpecificRequest = volumeNumber !== null && volumeNumber >= 0;
  const targetStr = String(targetVol);
  const paddedStr = targetVol < 10 ? `0${targetVol}` : targetStr;

  const extractExactFromCoverList = (coverList: Array<any>, mangaId: string): string[] => {
    const exactMatches = coverList.filter((c) => {
      const rawVol = String(c?.attributes?.volume || '').trim();
      const numVol = Number(rawVol);
      return (
        Boolean(c?.attributes?.fileName) &&
        (rawVol === targetStr ||
          rawVol === paddedStr ||
          (rawVol !== '' && Number.isFinite(numVol) && numVol === targetVol))
      );
    });
    if (exactMatches.length === 0) return [];
    const prioritized = [
      exactMatches.find((c) => c?.attributes?.locale === 'es'),
      exactMatches.find((c) => c?.attributes?.locale === 'en'),
      exactMatches.find((c) => c?.attributes?.locale === 'ja'),
      ...exactMatches,
    ].filter((c): c is NonNullable<typeof c> => Boolean(c));

    return Array.from(
      new Set(
        prioritized.flatMap((c) => {
          const fileName = c?.attributes?.fileName;
          if (!fileName) return [];
          return [
            `https://uploads.mangadex.org/covers/${mangaId}/${fileName}.512.jpg`,
            `https://uploads.mangadex.org/covers/${mangaId}/${fileName}.256.jpg`,
          ];
        })
      )
    );
  };

  for (const title of candidateTitles.slice(0, 3)) {
    try {
      const searchUrl =
        `https://api.mangadex.org/manga?title=${encodeURIComponent(title)}` +
        `&limit=8&order[relevance]=desc` +
        `&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica` +
        `&includes[]=cover_art`;
      const res = await fetchWithTimeout(searchUrl);
      if (!res.ok) continue;
      const json = (await res.json()) as {
        data?: Array<{
          id: string;
          attributes?: {
            title?: Record<string, string>;
            altTitles?: Array<Record<string, string>>;
            originalLanguage?: string;
            publicationDemographic?: string | null;
          };
          relationships?: Array<{ type: string; attributes?: { fileName?: string } }>;
        }>;
      };
      const items = json?.data;
      if (!items || items.length === 0) continue;

      const sorted = [...items].sort(
        (a, b) =>
          scoreServerMangaDexItem(b, candidateTitles) - scoreServerMangaDexItem(a, candidateTitles)
      );
      const bestMatch = sorted[0];
      const mangaId = bestMatch.id;

      let exactUrls: string[] = [];

      const page0Res = await fetchWithTimeout(
        `https://api.mangadex.org/cover?manga[]=${mangaId}&locales[]=es&locales[]=en&locales[]=ja&limit=100&offset=0&order[volume]=asc`
      );
      if (page0Res.ok) {
        const page0Json = (await page0Res.json()) as { data?: Array<any>; total?: number };
        exactUrls = extractExactFromCoverList(page0Json?.data || [], mangaId);

        const total = typeof page0Json?.total === 'number' ? page0Json.total : 0;
        if (exactUrls.length === 0 && total > 100) {
          const estOffset = Math.min(
            Math.floor((total - 1) / 100) * 100,
            Math.max(100, Math.floor((targetVol - 1) / 100) * 100)
          );
          for (const offset of Array.from(new Set([estOffset, 100, 200])).filter(
            (o) => o > 0 && o < total
          )) {
            const nextRes = await fetchWithTimeout(
              `https://api.mangadex.org/cover?manga[]=${mangaId}&locales[]=es&locales[]=en&locales[]=ja&limit=100&offset=${offset}&order[volume]=asc`
            );
            if (!nextRes.ok) continue;
            const nextJson = (await nextRes.json()) as { data?: Array<any> };
            exactUrls = extractExactFromCoverList(nextJson?.data || [], mangaId);
            if (exactUrls.length > 0) break;
          }
        }
      }

      if (exactUrls.length === 0) {
        const allLangRes = await fetchWithTimeout(
          `https://api.mangadex.org/cover?manga[]=${mangaId}&limit=100&offset=0&order[volume]=asc`
        );
        if (allLangRes.ok) {
          const allLangJson = (await allLangRes.json()) as { data?: Array<any> };
          exactUrls = extractExactFromCoverList(allLangJson?.data || [], mangaId);
        }
      }

      const relCover = bestMatch.relationships?.find((r) => r.type === 'cover_art');
      const relFile = relCover?.attributes?.fileName;
      const seriesUrls = relFile
        ? [
            `https://uploads.mangadex.org/covers/${mangaId}/${relFile}.512.jpg`,
            `https://uploads.mangadex.org/covers/${mangaId}/${relFile}.256.jpg`,
          ]
        : [];

      if (!isSpecificRequest && exactUrls.length === 0 && seriesUrls.length > 0) {
        exactUrls = seriesUrls;
      }

      if (exactUrls.length > 0 || seriesUrls.length > 0) {
        return { exactUrls, seriesUrls };
      }
    } catch {
      // Continuar con siguiente título
    }
  }
  return { exactUrls: [], seriesUrls: [] };
}

async function resolveGoogleBooksServerCover(
  candidateTitles: string[],
  volumeNumber: number | null
): Promise<{ exactUrls: string[]; fallbackUrls: string[] }> {
  const targetVol = volumeNumber !== null && volumeNumber >= 0 ? volumeNumber : 1;
  const apiKey =
    process.env.GOOGLE_BOOKS_API_KEY?.trim() ||
    process.env.VITE_GOOGLE_BOOKS_API_KEY?.trim() ||
    '';

  const exactUrls: string[] = [];
  const fallbackUrls: string[] = [];

  for (const title of candidateTitles.slice(0, 3)) {
    const clean = title.replace(/\([^)]*\)/g, '').trim();
    if (!clean) continue;

    const queries = [
      `intitle:"${clean}" ${targetVol}`,
      `${clean} Vol ${targetVol} manga`,
    ];

    for (const q of queries) {
      try {
        const params = new URLSearchParams({
          q,
          maxResults: '15',
          printType: 'books',
        });
        if (apiKey) params.set('key', apiKey);
        const res = await fetchWithTimeout(
          `https://www.googleapis.com/books/v1/volumes?${params.toString()}`
        );
        if (!res.ok) continue;
        const json = (await res.json()) as {
          items?: Array<{
            volumeInfo?: {
              title?: string;
              subtitle?: string;
              imageLinks?: {
                extraLarge?: string;
                large?: string;
                medium?: string;
                thumbnail?: string;
                smallThumbnail?: string;
              };
            };
          }>;
        };
        const items = json?.items || [];

        for (const item of items) {
          const info = item.volumeInfo;
          const imgs = info?.imageLinks;
          if (!imgs) continue;
          const rawUrl =
            imgs.extraLarge || imgs.large || imgs.medium || imgs.thumbnail || imgs.smallThumbnail;
          if (!rawUrl) continue;
          const cleanUrl = rawUrl.replace(/^http:\/\//i, 'https://').replace(/&edge=curl/g, '');
          const combinedTitle = `${info.title || ''} ${info.subtitle || ''}`.trim();

          if (matchesServerSeriesAndVolume(combinedTitle, candidateTitles, targetVol)) {
            exactUrls.push(cleanUrl);
          } else if (volumeNumber === null && !EXCLUDED_SERVER_BUNDLE_REGEX.test(combinedTitle)) {
            fallbackUrls.push(cleanUrl);
          }
        }

        if (exactUrls.length > 0) {
          return {
            exactUrls: Array.from(new Set(exactUrls)),
            fallbackUrls: Array.from(new Set(fallbackUrls)),
          };
        }
      } catch {
        // Ignorar fallo individual
      }
    }
  }

  return {
    exactUrls: Array.from(new Set(exactUrls)),
    fallbackUrls: Array.from(new Set(fallbackUrls)),
  };
}

async function resolveJikanSeriesCover(title: string): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(
      `https://api.jikan.moe/v4/manga?q=${encodeURIComponent(title)}&limit=3`
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: Array<{
        title?: string;
        images?: {
          webp?: { large_image_url?: string; image_url?: string };
          jpg?: { large_image_url?: string; image_url?: string };
        };
      }>;
    };
    const first = json?.data?.[0];
    const imgs = first?.images;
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

async function resolveAniListServerMeta(title: string): Promise<AniListServerMeta> {
  const empty: AniListServerMeta = { canonicalTitle: null, candidateTitles: [], coverUrl: null };
  try {
    const res = await fetchWithTimeout('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query:
          'query($search:String){Page(perPage:6){media(search:$search,type:MANGA,sort:[SEARCH_MATCH,POPULARITY_DESC]){format popularity title{romaji english} synonyms coverImage{extraLarge large}}}}',
        variables: { search: title },
      }),
    });
    if (!res.ok) return empty;
    const json = (await res.json()) as {
      data?: {
        Page?: {
          media?: Array<{
            format?: string;
            popularity?: number;
            title?: { romaji?: string; english?: string };
            synonyms?: string[];
            coverImage?: { extraLarge?: string; large?: string };
          }>;
        };
      };
    };
    const items = json?.data?.Page?.media || [];
    if (items.length === 0) return empty;
    const sorted = [...items].sort((a, b) => {
      const aManga = a.format === 'MANGA' ? 1 : 0;
      const bManga = b.format === 'MANGA' ? 1 : 0;
      if (bManga !== aManga) return bManga - aManga;
      return (b.popularity || 0) - (a.popularity || 0);
    });
    const media = sorted[0];
    const candidateTitles = [
      media.title?.romaji,
      media.title?.english,
      ...(media.synonyms || []).slice(0, 3),
    ].filter((t): t is string => typeof t === 'string' && t.trim().length > 1);
    return {
      canonicalTitle: media.title?.romaji || media.title?.english || null,
      candidateTitles: Array.from(new Set(candidateTitles)),
      coverUrl: media.coverImage?.extraLarge || media.coverImage?.large || null,
    };
  } catch {
    return empty;
  }
}

function buildStoreSearchUrl(
  storeName: string,
  seriesTitle: string,
  volumeNumber: number | null,
  region: ServerRegionCode
): string {
  const hasVol = volumeNumber !== null && volumeNumber >= 0;
  const q = encodeURIComponent(
    `${seriesTitle}${hasVol ? ` vol ${volumeNumber}` : ''} manga`
  );
  const lower = storeName.toLowerCase();

  if (lower.includes('amazon')) {
    if (region === 'ES') return `https://www.amazon.es/s?k=${q}&i=stripbooks`;
    if (region === 'MX') return `https://www.amazon.com.mx/s?k=${q}&i=stripbooks`;
    return `https://www.amazon.com/s?k=${q}`;
  }
  if (lower.includes('casa del libro')) {
    return `https://www.casadellibro.com/busqueda-libros?busqueda=${q}`;
  }
  if (lower.includes('norma')) {
    return `https://www.normacomics.com/catalogsearch/result/?q=${q}`;
  }
  if (lower.includes('fnac')) {
    return `https://www.fnac.es/SearchResult/ResultList.aspx?Search=${q}`;
  }
  if (lower.includes('panini')) {
    if (region === 'MX') {
      return `https://tiendapanini.com.mx/catalogsearch/result/?q=${q}`;
    }
    return `https://www.panini.es/shp_esp_es/catalogsearch/result/?q=${q}`;
  }
  if (lower.includes('mercado libre')) {
    if (region === 'MX') {
      return `https://listado.mercadolibre.com.mx/${encodeURIComponent(
        `${seriesTitle}${hasVol ? ` tomo ${volumeNumber}` : ''} manga`
      )}`;
    }
    return `https://listado.mercadolibre.com.ar/${encodeURIComponent(
      `${seriesTitle}${hasVol ? ` tomo ${volumeNumber}` : ''} manga`
    )}`;
  }
  if (lower.includes('buscalibre')) {
    if (region === 'MX') return `https://www.buscalibre.com.mx/libros/search?q=${q}`;
    return `https://www.buscalibre.com/libros/search?q=${q}`;
  }
  if (lower.includes('ivrea')) {
    return `https://www.lacomiqueria.com.ar/?s=${q}&post_type=product`;
  }
  if (lower.includes('planeta')) {
    return `https://www.planetadelibros.com/buscador?tipo=all&texto=${q}`;
  }

  return region === 'ES'
    ? `https://www.amazon.es/s?k=${q}`
    : region === 'MX'
      ? `https://www.amazon.com.mx/s?k=${q}`
      : `https://www.buscalibre.com/libros/search?q=${q}`;
}

function matchGroundedStoreUrl(
  storeName: string,
  sources: { title: string; url: string }[]
): string | null {
  const lower = storeName.toLowerCase();
  const domainHints: string[] = [];

  if (lower.includes('amazon')) domainHints.push('amazon.');
  if (lower.includes('casa del libro')) domainHints.push('casadellibro.');
  if (lower.includes('norma')) domainHints.push('normacomics.');
  if (lower.includes('fnac')) domainHints.push('fnac.');
  if (lower.includes('panini')) domainHints.push('panini');
  if (lower.includes('buscalibre')) domainHints.push('buscalibre.');
  if (lower.includes('mercado libre')) domainHints.push('mercadolibre.');
  if (lower.includes('planeta')) domainHints.push('planetadelibros.');
  if (lower.includes('ivrea')) domainHints.push('ivrea', 'lacomiqueria.');

  for (const src of sources) {
    const urlLower = src.url.toLowerCase();
    if (domainHints.some((hint) => urlLower.includes(hint))) {
      return src.url;
    }
  }
  return null;
}

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Resumen breve en español respondiendo directamente la consulta del usuario.',
    },
    results: {
      type: Type.ARRAY,
      description:
        'Lista de 1 resultado exacto si preguntó por un manga/tomo específico, o 3 a 4 recomendaciones si pidió sugerencias.',
      items: {
        type: Type.OBJECT,
        properties: {
          seriesTitle: {
            type: Type.STRING,
            description: 'Título oficial de la serie sin número de tomo (ej. Naruto, Blue Lock).',
          },
          volumeNumber: {
            type: Type.INTEGER,
            nullable: true,
            description: 'Número de tomo específico si aplica (ej. 5), o null si es consulta general.',
          },
          volumeLabel: {
            type: Type.STRING,
            description: 'Etiqueta clara del tomo, ej. Vol. 5, Tomo #12, o Serie / Tomo 1.',
          },
          author: { type: Type.STRING },
          genre: { type: Type.STRING },
          editorialEs: {
            type: Type.STRING,
            description: 'Editorial(es) oficial(es) en español para esta región.',
          },
          totalVolumes: {
            type: Type.STRING,
            description: 'Cantidad aproximada de tomos publicados en español o total de la serie.',
          },
          editionType: {
            type: Type.STRING,
            description: 'Formato o edición, ej. Tankobon, Kanzenban, Maximum, 3 en 1.',
          },
          synopsis: {
            type: Type.STRING,
            description:
              'Sinopsis extensa y atractiva en español de 3 a 4 frases completas explicando la premisa, protagonistas y conflicto; si es un tomo específico, describe los hechos clave de ese tomo sin spoilers.',
          },
          updatedPriceSummary: {
            type: Type.STRING,
            description: 'Rango de precio actualizado en la moneda regional.',
          },
          bestPriceText: {
            type: Type.STRING,
            description: 'Mejor precio estimado encontrado hoy con formato de moneda local.',
          },
          stores: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                store: { type: Type.STRING },
                priceText: {
                  type: Type.STRING,
                  description:
                    'Precio exacto SOLO si aparece confirmado en Google Search; de lo contrario "Precio no verificado — consultar en tienda".',
                },
                priceVerified: {
                  type: Type.BOOLEAN,
                  description: 'true solo si Google Search confirmó ese precio exacto en esa tienda.',
                },
                shipping: { type: Type.STRING },
                inStock: { type: Type.BOOLEAN, nullable: true },
              },
              required: ['store', 'priceText', 'priceVerified', 'shipping'],
            },
          },
        },
        required: [
          'seriesTitle',
          'volumeLabel',
          'author',
          'genre',
          'editorialEs',
          'totalVolumes',
          'editionType',
          'synopsis',
          'updatedPriceSummary',
          'bestPriceText',
          'stores',
        ],
      },
    },
    relatedQueries: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 sugerencias de búsquedas relacionadas en español.',
    },
  },
  required: ['summary', 'results', 'relatedQueries'],
};

interface RawGeminiResult {
  summary?: string;
  results?: Array<{
    seriesTitle?: string;
    volumeNumber?: number | null;
    volumeLabel?: string;
    author?: string;
    genre?: string;
    editorialEs?: string;
    totalVolumes?: string;
    editionType?: string;
    synopsis?: string;
    updatedPriceSummary?: string;
    bestPriceText?: string;
    stores?: Array<{
      store?: string;
      priceText?: string;
      priceVerified?: boolean;
      shipping?: string;
      inStock?: boolean | null;
    }>;
  }>;
  relatedQueries?: string[];
}

function parseJsonSafe(rawText: string): RawGeminiResult | null {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as RawGeminiResult;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as RawGeminiResult;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function executeMangaSearch(
  rawQuery: string,
  rawRegion: string
): Promise<{ status: number; body: Record<string, unknown> }> {
  const query = rawQuery.trim();
  if (!query || query.length < 2 || query.length > 240) {
    return {
      status: 400,
      body: { error: 'Escribe una búsqueda válida de entre 2 y 240 caracteres.' },
    };
  }

  const region: ServerRegionCode =
    rawRegion === 'MX' || rawRegion === 'LATAM' ? rawRegion : 'ES';
  const regionInfo = REGION_CONTEXT[region];

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const parsedHint = parseSeriesAndVolume(query);

  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const resolvedCover = await resolveMangaCover(parsedHint.seriesHint, parsedHint.volumeNumber);
    return {
      status: 503,
      body: {
        demoFallback: true,
        resolvedCover,
        error:
          'Clave de Google Gemini no configurada en el servidor; mostrando portada y tiendas directas.',
      },
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const systemInstruction = `Eres un complemento de búsqueda externo para Tenkai Vault (títulos fuera del catálogo principal).
REGLAS ESTRICTAS DE HONESTIDAD, IDIOMA Y PRECISIÓN:
- RESPONDE SIEMPRE EN ESPAÑOL NATURAL. Toda sinopsis ("synopsis"), resumen ("summary"), género ("genre") y nota debe redactarse en español incluso si las fuentes encontradas están en inglés o japonés.
- NO inventes precios, disponibilidad, editoriales, tomos ni enlaces.
- Solo incluye un precio en "priceText" y marca "priceVerified": true si ese precio exacto para ${regionInfo.label} (${regionInfo.currency}) aparece confirmado en los resultados de Google Search.
- Si NO encuentras un precio confirmado para una tienda o edición, escribe exactamente "Precio no verificado — consultar en tienda" y marca "priceVerified": false (e "inStock": null si no conoces disponibilidad).
- Nunca mezcles monedas ni países; responde solo en ${regionInfo.currency} para ${regionInfo.label}.
- Si pide un tomo específico (ej. "Vagabond vol. 3"), devuelve ese tomo; si pide recomendaciones, devuelve hasta 3 obras separadas.`;

    const prompt = `Consulta del usuario: "${query}"
Región: ${regionInfo.label} (${regionInfo.currency})
Tiendas de referencia: ${regionInfo.stores}
Pista detectada -> Serie: "${parsedHint.seriesHint}", Tomo: ${
      parsedHint.volumeNumber ?? 'No especificado'
    }.
Busca en Google precios vigentes hoy, editorial en español y disponibilidad.`;

    let response;
    try {
      response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          tools: [{ googleSearch: {} }],
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      });
    } catch {
      // Respaldo compatible con Google Search sin responseSchema o con gemini-2.5-flash
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `${prompt}\n\nDevuelve ÚNICAMENTE un objeto JSON válido con las claves: summary, results (seriesTitle, volumeNumber, volumeLabel, author, genre, editorialEs, totalVolumes, editionType, synopsis, updatedPriceSummary, bestPriceText, stores[{store, priceText, priceVerified, shipping, inStock}]), relatedQueries.`,
          config: {
            systemInstruction,
            tools: [{ googleSearch: {} }],
          },
        });
      } catch {
        response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: `${prompt}\n\nDevuelve ÚNICAMENTE un objeto JSON válido con las claves: summary, results (seriesTitle, volumeNumber, volumeLabel, author, genre, editorialEs, totalVolumes, editionType, synopsis, updatedPriceSummary, bestPriceText, stores[{store, priceText, priceVerified, shipping, inStock}]), relatedQueries.`,
          config: {
            systemInstruction,
            tools: [{ googleSearch: {} }],
          },
        });
      }
    }

    const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
    const rawChunks = groundingMetadata?.groundingChunks ?? [];
    const groundedQueries = Array.isArray(groundingMetadata?.webSearchQueries)
      ? groundingMetadata.webSearchQueries.filter(
          (q): q is string => typeof q === 'string' && q.trim().length > 0
        )
      : [];
    const sources: { title: string; url: string }[] = [];
    const seenUrls = new Set<string>();

    for (const chunk of rawChunks) {
      const uri = sanitizeUrl(chunk?.web?.uri);
      if (!uri || seenUrls.has(uri)) continue;
      seenUrls.add(uri);
      sources.push({
        title:
          typeof chunk?.web?.title === 'string' && chunk.web.title.trim()
            ? chunk.web.title.trim()
            : new URL(uri).hostname,
        url: uri,
      });
    }

    const parsedJson = parseJsonSafe(response.text || '');
    const rawResults =
      parsedJson?.results && parsedJson.results.length > 0
        ? parsedJson.results
        : [
            {
              seriesTitle: parsedHint.seriesHint,
              volumeNumber: parsedHint.volumeNumber,
              volumeLabel: parsedHint.volumeNumber ? `Vol. ${parsedHint.volumeNumber}` : 'Edición por confirmar',
              author: 'Consultar ficha en tienda',
              genre: 'Manga',
              editorialEs: 'Editorial por confirmar en tienda',
              totalVolumes: 'Consultar edición',
              editionType: 'Edición por confirmar',
              synopsis: (response.text || `Búsqueda externa para ${query}.`).slice(0, 600),
              updatedPriceSummary: 'Precio no verificado',
              bestPriceText: 'Consultar en tienda',
              stores: regionInfo.stores.split(',').map((s) => ({
                store: s.trim(),
                priceText: 'Precio no verificado — consultar en tienda',
                priceVerified: false,
                shipping: 'Consultar envío en tienda',
                inStock: null,
              })),
            },
          ];

    // Resolver portadas reales en paralelo para cada resultado devuelto
    const enrichedResults: ServerMangaCard[] = await Promise.all(
      rawResults.slice(0, 4).map(async (item, index) => {
        const seriesTitle = (item.seriesTitle || parsedHint.seriesHint).trim();
        const volumeNum =
          typeof item.volumeNumber === 'number' && item.volumeNumber >= 0
            ? item.volumeNumber
            : parsedHint.volumeNumber;

        const {
          coverUrl,
          fallbackCoverUrl,
          fallbackCoverUrls,
          isSeriesCoverFallback,
        } = await resolveMangaCover(seriesTitle, volumeNum);

        const defaultStores = regionInfo.stores.split(',').map((s) => s.trim());
        const storeList =
          item.stores && item.stores.length > 0
            ? item.stores
            : defaultStores.map((name) => ({
                store: name,
                priceText: 'Precio no verificado — consultar en tienda',
                priceVerified: false as boolean | undefined,
                shipping: 'Consultar envío en tienda',
                inStock: null as boolean | null | undefined,
              }));

        const stores: ServerStoreOffer[] = storeList.slice(0, 4).map((st) => {
          const storeName = (st.store || 'Librería oficial').trim();
          const directUrl = matchGroundedStoreUrl(storeName, sources);
          const verified = Boolean(st.priceVerified && st.priceText && !st.priceText.toLowerCase().includes('no verificado'));
          return {
            store: storeName,
            priceText: verified
              ? (st.priceText || '').trim()
              : 'Precio no verificado — consultar en tienda',
            priceVerified: verified,
            shipping: (st.shipping || 'Envío según condiciones de tienda').trim(),
            inStock: typeof st.inStock === 'boolean' ? st.inStock : null,
            buyUrl:
              sanitizeUrl(directUrl) ||
              buildStoreSearchUrl(storeName, seriesTitle, volumeNum, region),
            isDirectGrounded: Boolean(directUrl),
          };
        });

        const slug = `${seriesTitle}-${volumeNum ?? 'serie'}-${index}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-');

        return {
          id: `search-${slug}`,
          seriesTitle,
          volumeNumber: volumeNum,
          volumeLabel:
            item.volumeLabel?.trim() ||
            (volumeNum !== null && volumeNum >= 0 ? `Vol. ${volumeNum}` : 'Edición oficial'),
          author: item.author?.trim() || 'Autor japonés',
          genre: item.genre?.trim() || 'Manga',
          editorialEs: item.editorialEs?.trim() || 'Edición en español',
          totalVolumes: item.totalVolumes?.trim() || 'Consultar tomos',
          editionType: item.editionType?.trim() || 'Tankobon',
          synopsis: item.synopsis?.trim() || 'Sinopsis disponible en tiendas oficiales.',
          updatedPriceSummary: item.updatedPriceSummary?.trim() || item.bestPriceText || 'Consultar',
          bestPriceText: item.bestPriceText?.trim() || 'Ver tiendas',
          coverUrl,
          fallbackCoverUrl,
          fallbackCoverUrls,
          isSeriesCoverFallback,
          stores,
        };
      })
    );

    const payload: ServerSearchPayload = {
      query,
      summary:
        parsedJson?.summary?.trim() ||
        `Resultados actualizados para "${query}" en ${regionInfo.label}.`,
      results: enrichedResults,
      relatedQueries:
        parsedJson?.relatedQueries && parsedJson.relatedQueries.length > 0
          ? parsedJson.relatedQueries.slice(0, 4)
          : groundedQueries.length > 0
            ? groundedQueries.slice(0, 4)
            : [
                `${parsedHint.seriesHint} vol. ${((parsedHint.volumeNumber || 1) + 1)}`,
                `${parsedHint.seriesHint} edición española`,
                `Mangas parecidos a ${parsedHint.seriesHint}`,
              ],
      sources: sources.slice(0, 6),
      region,
      updatedAt: new Date().toISOString(),
      poweredBy: 'Google Search Grounding + Portadas en vivo',
    };

    return { status: 200, body: payload as unknown as Record<string, unknown> };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    let friendlyError = 'No se pudo consultar Google Search en este momento; mostrando tiendas directas.';
    if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
      friendlyError =
        'Límite de cuota de Google Gemini alcanzado temporalmente; mostrando portada exacta y enlaces directos a tiendas.';
    } else if (rawMsg.includes('403') || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID')) {
      friendlyError =
        'La clave de Google Gemini necesita revisión en Settings > Secrets; mostrando portada y tiendas directas.';
    }

    const resolvedCover = await resolveMangaCover(parsedHint.seriesHint, parsedHint.volumeNumber);
    return {
      status: 502,
      body: {
        demoFallback: true,
        resolvedCover,
        error: friendlyError,
      },
    };
  }
}
