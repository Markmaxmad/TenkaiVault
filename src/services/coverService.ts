export interface ParsedMangaQuery {
  tituloBase: string;
  numeroTomo: number | null;
}

export interface VolumeCoverResult {
  coverUrl: string;
  fallbackCoverUrl: string | null;
  source: 'mangadex' | 'google-books' | 'open-library' | 'anilist' | 'jikan' | 'fallback';
  isbn: string | null;
  bookTitle: string | null;
  canonicalTitle: string | null;
  synopsis: string | null;
}

const CACHE_PREFIX = 'tenkai_cover_cache_v3_';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días
const FETCH_TIMEOUT_MS = 4000;

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Parsea una consulta de búsqueda para extraer el título base y el número de tomo/volumen opcional.
 */
export function parseMangaQuery(rawQuery: string): ParsedMangaQuery {
  const trimmed = (rawQuery || '').trim();
  let working = trimmed;
  let numeroTomo: number | null = null;

  const explicitVol = working.match(
    /(?:\b(?:vol(?:umen)?|tomo|t\.?|n[úu]m(?:ero)?)\s*\.?\s*#?|#)\s*(\d{1,3})\b/i
  );
  if (explicitVol) {
    numeroTomo = Number(explicitVol[1]);
    working = working.replace(explicitVol[0], ' ');
  } else {
    const trailingNum = working.match(/\b(\d{1,3})\s*$/);
    if (trailingNum && working.replace(trailingNum[0], '').trim().length >= 2) {
      numeroTomo = Number(trailingNum[1]);
      working = working.replace(trailingNum[0], ' ');
    }
  }

  const tituloBase = working
    .replace(/\b(manga|comic|c[oó]mic|precio|comprar|edicion|edici[oó]n)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    tituloBase: tituloBase || trimmed,
    numeroTomo,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapCoverTitle(title: string, maxCharsPerLine = 18): string[] {
  const clean = title.trim().toUpperCase();
  if (!clean) return ['TENKAI VAULT'];
  if (clean.length <= maxCharsPerLine) return [clean];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word.length > maxCharsPerLine ? `${word.slice(0, maxCharsPerLine - 1)}…` : word;
    }
    if (lines.length >= 2) break;
  }

  if (lines.length < 2 && current) {
    lines.push(current);
  }
  return lines.slice(0, 2);
}

/**
 * Genera una URL de SVG data URI estática de respaldo con la estética oscura y acentos morados de Tenkai Vault.
 */
export function generateStaticFallbackCover(tituloBase: string, numeroTomo: number | null): string {
  const volLabel = numeroTomo !== null ? `TOMO #${numeroTomo}` : 'EDICIÓN OFICIAL';
  const titleLines = wrapCoverTitle(tituloBase);
  const titleSize = titleLines.some((l) => l.length > 14) ? 20 : 24;
  const escapedVol = escapeXml(volLabel);

  const titleSvg =
    titleLines.length === 1
      ? `<text text-anchor="middle" y="-12" fill="#FFFFFF" font-family="system-ui, -apple-system, sans-serif" font-size="${titleSize}" font-weight="900" letter-spacing="1">${escapeXml(titleLines[0])}</text>`
      : `<text text-anchor="middle" y="-26" fill="#FFFFFF" font-family="system-ui, -apple-system, sans-serif" font-size="${titleSize}" font-weight="900" letter-spacing="1">${escapeXml(titleLines[0])}</text>
         <text text-anchor="middle" y="4" fill="#FFFFFF" font-family="system-ui, -apple-system, sans-serif" font-size="${titleSize}" font-weight="900" letter-spacing="1">${escapeXml(titleLines[1])}</text>`;

  const volY = titleLines.length === 1 ? 30 : 44;

  const svgString = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600" width="400" height="600">
    <defs>
      <radialGradient id="bg" cx="30%" cy="20%" r="80%">
        <stop offset="0%" stop-color="#2D1B69"/>
        <stop offset="60%" stop-color="#0E0E1B"/>
        <stop offset="100%" stop-color="#07070D"/>
      </radialGradient>
      <linearGradient id="accent" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#A78BFA"/>
        <stop offset="100%" stop-color="#7C3AED"/>
      </linearGradient>
    </defs>
    <rect width="400" height="600" fill="url(#bg)"/>
    <rect x="24" y="24" width="352" height="552" rx="12" fill="none" stroke="rgba(167,139,250,0.28)" stroke-width="2"/>
    <rect x="0" y="0" width="16" height="600" fill="rgba(0,0,0,0.4)"/>
    <line x1="16" y1="0" x2="16" y2="600" stroke="rgba(255,255,255,0.1)" stroke-width="2"/>
    <text x="45" y="65" fill="#C4B5FD" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="700" letter-spacing="3">TENKAI VAULT</text>
    <rect x="45" y="85" width="60" height="3" fill="url(#accent)"/>
    <g transform="translate(200, 305)">
      <circle r="85" fill="rgba(124,58,237,0.16)"/>
      ${titleSvg}
      <text text-anchor="middle" y="${volY}" fill="#A78BFA" font-family="system-ui, -apple-system, sans-serif" font-size="15" font-weight="800" letter-spacing="2">${escapedVol}</text>
    </g>
    <text x="355" y="565" text-anchor="end" fill="rgba(255,255,255,0.45)" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="600" letter-spacing="1">MANGA</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
}

interface AniListMeta {
  canonicalTitle: string | null;
  candidateTitles: string[];
  coverUrl: string | null;
  synopsis: string | null;
}

async function resolveAniListMeta(query: string): Promise<AniListMeta> {
  const empty: AniListMeta = {
    canonicalTitle: null,
    candidateTitles: [],
    coverUrl: null,
    synopsis: null,
  };
  try {
    const res = await fetchWithTimeout('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query:
          'query($search:String){Media(search:$search,type:MANGA){title{romaji english native} synonyms description(asHtml:false) coverImage{extraLarge large}}}',
        variables: { search: query },
      }),
    });
    if (!res.ok) return empty;

    const json = (await res.json()) as {
      data?: {
        Media?: {
          title?: { romaji?: string; english?: string; native?: string };
          synonyms?: string[];
          description?: string;
          coverImage?: { extraLarge?: string; large?: string };
        };
      };
    };
    const media = json?.data?.Media;
    if (!media) return empty;

    const candidateTitles = [
      media.title?.romaji,
      media.title?.english,
      ...(media.synonyms || []).slice(0, 3),
    ].filter((t): t is string => typeof t === 'string' && t.trim().length > 1);

    const coverUrl = media.coverImage?.extraLarge || media.coverImage?.large || null;
    const synopsis = media.description
      ? media.description.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
      : null;

    return {
      canonicalTitle: media.title?.romaji || media.title?.english || null,
      candidateTitles: Array.from(new Set(candidateTitles)),
      coverUrl,
      synopsis,
    };
  } catch {
    return empty;
  }
}

function normalizeMatchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreMangaDexItem(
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
  ].map(normalizeMatchText);

  const mainTitles = Object.values(item.attributes?.title || {}).map(normalizeMatchText);
  const normTargets = targets.map(normalizeMatchText).filter(Boolean);

  let score = 0;

  for (const target of normTargets) {
    if (mainTitles.some((t) => t === target)) {
      score += 120;
    } else if (allTitles.some((t) => t === target)) {
      score += 90;
    } else {
      const targetWords = target.split(' ').filter((w) => w.length >= 3);
      if (
        targetWords.length > 0 &&
        allTitles.some((t) => targetWords.every((w) => t.includes(w)))
      ) {
        score += 45;
      }
    }
  }

  const joinedMain = mainTitles.join(' ');
  const askedForSpecial = normTargets.some(
    (t) =>
      t.includes('doujin') ||
      t.includes('anthology') ||
      t.includes('colored') ||
      t.includes('parody')
  );
  if (!askedForSpecial) {
    if (
      joinedMain.includes('doujin') ||
      joinedMain.includes('anthology') ||
      joinedMain.includes('fan colored') ||
      joinedMain.includes('colored') ||
      joinedMain.includes('oneshot')
    ) {
      score -= 80;
    }
  }

  if (item.attributes?.originalLanguage === 'ja') score += 20;
  if (item.attributes?.publicationDemographic) score += 10;

  return score;
}

function matchesVolumeNumber(rawVol: string | null | undefined, targetVol: number): boolean {
  if (!rawVol) return false;
  const trimmed = rawVol.trim();
  if (trimmed === String(targetVol)) return true;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed === targetVol;
}

async function resolveMangaDexCover(
  candidateTitles: string[],
  volumeNum: number | null
): Promise<{ url: string | null; isExactVolume: boolean }> {
  const uniqueTitles = Array.from(new Set(candidateTitles.map((t) => t.trim()).filter(Boolean))).slice(
    0,
    3
  );

  for (const searchTitle of uniqueTitles) {
    try {
      const searchUrl =
        `https://api.mangadex.org/manga?title=${encodeURIComponent(searchTitle)}` +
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

      const items = json?.data || [];
      if (items.length === 0) continue;

      const sorted = [...items].sort(
        (a, b) =>
          scoreMangaDexItem(b, uniqueTitles) - scoreMangaDexItem(a, uniqueTitles)
      );
      const bestMatch = sorted[0];
      const mangaId = bestMatch.id;

      const targetVol = volumeNum !== null && volumeNum > 0 ? volumeNum : 1;
      const offset = targetVol > 90 ? Math.floor((targetVol - 1) / 90) * 90 : 0;

      const coversRes = await fetchWithTimeout(
        `https://api.mangadex.org/cover?manga[]=${mangaId}&limit=100&offset=${offset}&order[volume]=asc`
      );

      if (coversRes.ok) {
        const coversJson = (await coversRes.json()) as {
          data?: Array<{
            attributes?: { volume?: string | null; locale?: string | null; fileName?: string };
          }>;
        };
        const coverList = coversJson?.data || [];
        const exactMatches = coverList.filter(
          (c) => matchesVolumeNumber(c.attributes?.volume, targetVol) && c.attributes?.fileName
        );

        if (exactMatches.length > 0) {
          const preferred =
            exactMatches.find((c) => c.attributes?.locale === 'es') ||
            exactMatches.find((c) => c.attributes?.locale === 'en') ||
            exactMatches.find((c) => c.attributes?.locale === 'ja') ||
            exactMatches[0];
          const fileName = preferred.attributes?.fileName;
          if (fileName) {
            return {
              url: `https://uploads.mangadex.org/covers/${mangaId}/${fileName}.512.jpg`,
              isExactVolume: true,
            };
          }
        }

        if (volumeNum === null && coverList[0]?.attributes?.fileName) {
          return {
            url: `https://uploads.mangadex.org/covers/${mangaId}/${coverList[0].attributes.fileName}.512.jpg`,
            isExactVolume: false,
          };
        }
      }

      const relCover = bestMatch.relationships?.find((r) => r.type === 'cover_art');
      const relFile = relCover?.attributes?.fileName;
      if (relFile) {
        return {
          url: `https://uploads.mangadex.org/covers/${mangaId}/${relFile}.512.jpg`,
          isExactVolume: false,
        };
      }
    } catch {
      // Continuar con el siguiente título candidato
    }
  }

  return { url: null, isExactVolume: false };
}

interface GoogleBooksMatch {
  url: string | null;
  fallbackZoom1Url: string | null;
  isExactVolume: boolean;
  isbn: string | null;
  bookTitle: string | null;
  rateLimited: boolean;
}

async function queryGoogleBooksCover(
  candidateTitles: string[],
  vol: number | null
): Promise<GoogleBooksMatch> {
  const empty: GoogleBooksMatch = {
    url: null,
    fallbackZoom1Url: null,
    isExactVolume: false,
    isbn: null,
    bookTitle: null,
    rateLimited: false,
  };

  const volLabel = vol !== null ? `Vol ${vol}` : 'Vol 1';
  const tomoLabel = vol !== null ? `Tomo ${vol}` : 'Tomo 1';
  const queries: string[] = [];

  for (const title of candidateTitles.slice(0, 2)) {
    queries.push(`${title} ${volLabel} manga`);
    queries.push(`${title} ${tomoLabel} manga`);
  }

  let bestPartial: GoogleBooksMatch | null = null;

  for (const q of Array.from(new Set(queries)).slice(0, 3)) {
    try {
      const res = await fetchWithTimeout(
        `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=5`
      );
      if (res.status === 429 || res.status === 403) {
        return bestPartial || { ...empty, rateLimited: true };
      }
      if (!res.ok) continue;

      const data = (await res.json()) as { items?: Array<any> };
      const items = data.items || [];
      if (items.length === 0) continue;

      const exact = findExactVolumeBook(items, candidateTitles, vol);
      if (exact) {
        const urls = extractCleanGoogleCover(exact);
        if (urls.primary) {
          return {
            url: urls.primary,
            fallbackZoom1Url: urls.zoom1Fallback,
            isExactVolume: true,
            isbn: extractIsbn(exact),
            bookTitle: exact.volumeInfo?.title || null,
            rateLimited: false,
          };
        }
      }

      if (!bestPartial) {
        const anyWithImg = findBestBookMatch(items, candidateTitles, vol);
        if (anyWithImg) {
          const urls = extractCleanGoogleCover(anyWithImg);
          if (urls.primary) {
            bestPartial = {
              url: urls.primary,
              fallbackZoom1Url: urls.zoom1Fallback,
              isExactVolume: false,
              isbn: extractIsbn(anyWithImg),
              bookTitle: anyWithImg.volumeInfo?.title || null,
              rateLimited: false,
            };
          }
        }
      }
    } catch {
      // Continuar
    }
  }

  return bestPartial || empty;
}

async function queryOpenLibraryCover(
  candidateTitles: string[],
  isbnHint: string | null
): Promise<string | null> {
  if (isbnHint) {
    return `https://covers.openlibrary.org/b/isbn/${isbnHint}-L.jpg?default=false`;
  }

  for (const title of candidateTitles.slice(0, 2)) {
    try {
      const olRes = await fetchWithTimeout(
        `https://openlibrary.org/search.json?title=${encodeURIComponent(title)}&limit=3`
      );
      if (!olRes.ok) continue;
      const olData = (await olRes.json()) as { docs?: Array<any> };
      const docs = olData.docs || [];
      for (const doc of docs) {
        if (doc.cover_i) {
          return `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`;
        }
        if (doc.isbn && Array.isArray(doc.isbn) && doc.isbn.length > 0) {
          return `https://covers.openlibrary.org/b/isbn/${doc.isbn[0]}-L.jpg?default=false`;
        }
      }
    } catch {
      // Continuar
    }
  }

  return null;
}

async function queryJikanSeriesCover(title: string): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(
      `https://api.jikan.moe/v4/manga?q=${encodeURIComponent(title)}&limit=3`
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: Array<{
        images?: {
          webp?: { large_image_url?: string; image_url?: string };
          jpg?: { large_image_url?: string; image_url?: string };
        };
      }>;
    };
    const imgs = json?.data?.[0]?.images;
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

interface CachedCoverPayload {
  coverUrl: string;
  fallbackCoverUrl?: string | null;
  source?: VolumeCoverResult['source'];
  isbn?: string | null;
  bookTitle?: string | null;
  canonicalTitle?: string | null;
  timestamp: number;
}

/**
 * Resuelve la portada oficial de un manga o tomo específico consultando en cascada:
 * Caché local -> AniList (resolución canónica) + MangaDex (tomo exacto) + Google Books + Open Library + Jikan.
 */
export async function fetchVolumeCover(
  titleBase: string,
  volumeNum: number | null
): Promise<VolumeCoverResult> {
  const parsed = parseMangaQuery(
    `${titleBase} ${volumeNum !== null ? `vol ${volumeNum}` : ''}`.trim()
  );
  const base = parsed.tituloBase || titleBase.trim();
  const vol = volumeNum !== null ? volumeNum : parsed.numeroTomo;
  const cacheKey = `${CACHE_PREFIX}${base.toLowerCase().replace(/[^a-z0-9]/g, '_')}_vol_${vol ?? 1}`;

  // Nivel 2 — Caché Persistente (localStorage) — nunca devolver data: SVG viejos
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      const item = JSON.parse(cached) as CachedCoverPayload;
      if (
        item &&
        item.coverUrl &&
        !item.coverUrl.startsWith('data:') &&
        item.timestamp &&
        Date.now() - item.timestamp < CACHE_TTL_MS
      ) {
        return {
          coverUrl: item.coverUrl,
          fallbackCoverUrl: item.fallbackCoverUrl || null,
          source: item.source || 'mangadex',
          isbn: item.isbn || null,
          bookTitle: item.bookTitle || titleBase,
          canonicalTitle: item.canonicalTitle || null,
          synopsis: null,
        };
      }
    }
  } catch {
    // Ignorar errores de localStorage
  }

  // Nivel 3 — Resolución canónica + consulta paralela multi-fuente
  const [aniMeta, initialGb] = await Promise.all([
    resolveAniListMeta(base),
    queryGoogleBooksCover([base], vol),
  ]);

  const candidateTitles = Array.from(
    new Set([base, ...aniMeta.candidateTitles].filter(Boolean))
  );

  const mdPromise = resolveMangaDexCover(candidateTitles, vol);
  const extraGbPromise =
    !initialGb.isExactVolume &&
    !initialGb.rateLimited &&
    aniMeta.candidateTitles.some((t) => normalizeMatchText(t) !== normalizeMatchText(base))
      ? queryGoogleBooksCover(aniMeta.candidateTitles, vol)
      : Promise.resolve(null);

  const [mdRes, extraGb] = await Promise.all([mdPromise, extraGbPromise]);

  const gb =
    extraGb && (extraGb.isExactVolume || (!initialGb.url && extraGb.url)) ? extraGb : initialGb;

  let jikanCover: string | null = null;
  let openLibCover: string | null = null;

  if (!mdRes.url && !gb.url && !aniMeta.coverUrl) {
    [openLibCover, jikanCover] = await Promise.all([
      queryOpenLibraryCover(candidateTitles, gb.isbn),
      queryJikanSeriesCover(aniMeta.canonicalTitle || base),
    ]);
  } else if (!mdRes.url && !gb.url) {
    openLibCover = await queryOpenLibraryCover(candidateTitles, gb.isbn);
  }

  // Selección inteligente de portada primaria y respaldo
  let coverUrl: string | null = null;
  let source: VolumeCoverResult['source'] = 'fallback';
  const fallbackCandidates: Array<string | null> = [];

  if (vol !== null) {
    if (gb.isExactVolume && gb.url) {
      coverUrl = gb.url;
      source = 'google-books';
      fallbackCandidates.push(
        mdRes.url,
        gb.fallbackZoom1Url,
        aniMeta.coverUrl,
        openLibCover,
        jikanCover
      );
    } else if (mdRes.isExactVolume && mdRes.url) {
      coverUrl = mdRes.url;
      source = 'mangadex';
      fallbackCandidates.push(gb.url, aniMeta.coverUrl, openLibCover, jikanCover);
    } else if (mdRes.url) {
      coverUrl = mdRes.url;
      source = 'mangadex';
      fallbackCandidates.push(gb.url, aniMeta.coverUrl, openLibCover, jikanCover);
    } else if (gb.url) {
      coverUrl = gb.url;
      source = 'google-books';
      fallbackCandidates.push(gb.fallbackZoom1Url, aniMeta.coverUrl, openLibCover, jikanCover);
    } else if (openLibCover) {
      coverUrl = openLibCover;
      source = 'open-library';
      fallbackCandidates.push(aniMeta.coverUrl, jikanCover);
    } else if (aniMeta.coverUrl) {
      coverUrl = aniMeta.coverUrl;
      source = 'anilist';
      fallbackCandidates.push(jikanCover);
    } else if (jikanCover) {
      coverUrl = jikanCover;
      source = 'jikan';
    }
  } else {
    if (mdRes.url) {
      coverUrl = mdRes.url;
      source = 'mangadex';
      fallbackCandidates.push(aniMeta.coverUrl, gb.url, openLibCover, jikanCover);
    } else if (aniMeta.coverUrl) {
      coverUrl = aniMeta.coverUrl;
      source = 'anilist';
      fallbackCandidates.push(gb.url, openLibCover, jikanCover);
    } else if (gb.url) {
      coverUrl = gb.url;
      source = 'google-books';
      fallbackCandidates.push(gb.fallbackZoom1Url, openLibCover, jikanCover);
    } else if (openLibCover) {
      coverUrl = openLibCover;
      source = 'open-library';
      fallbackCandidates.push(jikanCover);
    } else if (jikanCover) {
      coverUrl = jikanCover;
      source = 'jikan';
    }
  }

  const fallbackCoverUrl =
    fallbackCandidates.find((u): u is string => Boolean(u && u !== coverUrl)) || null;

  if (coverUrl && !coverUrl.startsWith('data:')) {
    try {
      const payload: CachedCoverPayload = {
        coverUrl,
        fallbackCoverUrl,
        source,
        isbn: gb.isbn,
        bookTitle: gb.bookTitle || aniMeta.canonicalTitle || base,
        canonicalTitle: aniMeta.canonicalTitle,
        timestamp: Date.now(),
      };
      localStorage.setItem(cacheKey, JSON.stringify(payload));
    } catch {
      // Ignorar errores de localStorage
    }
  }

  if (!coverUrl) {
    return {
      coverUrl: generateStaticFallbackCover(aniMeta.canonicalTitle || base, vol),
      fallbackCoverUrl: null,
      source: 'fallback',
      isbn: null,
      bookTitle: titleBase,
      canonicalTitle: aniMeta.canonicalTitle,
      synopsis: aniMeta.synopsis,
    };
  }

  return {
    coverUrl,
    fallbackCoverUrl,
    source,
    isbn: gb.isbn,
    bookTitle: gb.bookTitle || aniMeta.canonicalTitle || titleBase,
    canonicalTitle: aniMeta.canonicalTitle,
    synopsis: aniMeta.synopsis,
  };
}

/**
 * Consulta la portada en vivo con caché persistente en localStorage (30 días) y fallback estático si todo falla.
 */
export async function fetchMangaCover(
  tituloBase: string,
  numeroTomo: number | null
): Promise<string> {
  const res = await fetchVolumeCover(tituloBase, numeroTomo);
  return res.coverUrl;
}

function titleMatchesCandidate(bookTitle: string, candidates: string[]): boolean {
  const normBook = normalizeMatchText(bookTitle);
  const normCandidates = candidates.map(normalizeMatchText).filter(Boolean);
  return normCandidates.some((c) => {
    const words = c.split(' ').filter((w) => w.length >= 3);
    return words.length > 0 && words.every((w) => normBook.includes(w));
  });
}

function findExactVolumeBook(
  items: Array<any>,
  candidates: string[],
  volumeNum: number | null
): any | null {
  if (!Array.isArray(items) || volumeNum === null) return null;
  const volRegex = new RegExp(`(?:vol(?:umen)?\\.?|tomo|#|\\b)${volumeNum}\\b`, 'i');

  return (
    items.find((it) => {
      const title = it.volumeInfo?.title || '';
      const subtitle = it.volumeInfo?.subtitle || '';
      const combined = `${title} ${subtitle}`;
      return (
        Boolean(it.volumeInfo?.imageLinks) &&
        titleMatchesCandidate(combined, candidates) &&
        volRegex.test(combined)
      );
    }) || null
  );
}

function findBestBookMatch(
  items: Array<any> | undefined,
  candidates: string[],
  volumeNum: number | null
): any | null {
  if (!items || !Array.isArray(items)) return null;
  const exact = findExactVolumeBook(items, candidates, volumeNum);
  if (exact) return exact;

  return (
    items.find(
      (it) => it.volumeInfo?.imageLinks && titleMatchesCandidate(it.volumeInfo?.title || '', candidates)
    ) ||
    items.find((it) => it.volumeInfo?.imageLinks) ||
    null
  );
}

function extractIsbn(item: any): string | null {
  const ids = item?.volumeInfo?.industryIdentifiers;
  if (!Array.isArray(ids)) return null;
  const isbn13 = ids.find((i: any) => i.type === 'ISBN_13')?.identifier;
  const isbn10 = ids.find((i: any) => i.type === 'ISBN_10')?.identifier;
  return isbn13 || isbn10 || null;
}

function extractCleanGoogleCover(item: any): { primary: string | null; zoom1Fallback: string | null } {
  const links = item?.volumeInfo?.imageLinks;
  if (!links) return { primary: null, zoom1Fallback: null };
  const rawUrl =
    links.extraLarge || links.large || links.medium || links.thumbnail || links.smallThumbnail;
  if (!rawUrl || typeof rawUrl !== 'string') return { primary: null, zoom1Fallback: null };

  const httpsUrl = rawUrl.replace(/^http:\/\//i, 'https://').replace(/&edge=curl/g, '');
  const zoom2Url = httpsUrl.includes('&zoom=1') ? httpsUrl.replace(/&zoom=1/g, '&zoom=2') : httpsUrl;
  const zoom1Url = zoom2Url !== httpsUrl ? httpsUrl : null;

  return { primary: zoom2Url, zoom1Fallback: zoom1Url };
}
