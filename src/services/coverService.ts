export interface ParsedMangaQuery {
  serie: string;
  tomo: number | null;
  seriesTitle: string;
  volumeNumber: number | null;
  normalizedSeries: string;
  /** Alias de compatibilidad */
  tituloBase: string;
  /** Alias de compatibilidad */
  numeroTomo: number | null;
}

export type CoverSourceType =
  | 'google-books-es'
  | 'open-library-isbn'
  | 'google-books-global'
  | 'mangadex'
  | 'anilist'
  | 'jikan'
  | 'fallback';

export interface VolumeCoverResult {
  coverUrl: string;
  fallbackUrls: string[];
  fallbackCoverUrl: string | null;
  source: CoverSourceType;
  isExactVolume: boolean;
  isSeriesFallback: boolean;
  isbn: string | null;
  bookTitle: string | null;
  canonicalTitle: string | null;
  synopsis: string | null;
  seriesTitle: string;
  volumeNumber: number | null;
}

export interface FetchCoverOptions {
  signal?: AbortSignal;
  alternateTitles?: string[];
}

const CACHE_KEY_PREFIX = 'tenkai_cover_v4:';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días
const FETCH_TIMEOUT_MS = 5000; // 5 segundos por fuente

function normalizeText(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[!¡?¿.,:;'"()\-_/\\[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Combina una señal externa opcional (cancelación al escribir) con un timeout de 5 segundos.
 */
async function fetchWithTimeoutAndSignal(
  url: string,
  init: RequestInit = {},
  externalSignal?: AbortSignal,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Response> {
  if (externalSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

function isExternalAbort(err: unknown, externalSignal?: AbortSignal): boolean {
  return Boolean(
    externalSignal?.aborted ||
      (err instanceof DOMException && err.name === 'AbortError' && externalSignal?.aborted)
  );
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

function protectNumberedTitles(input: string): {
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
      masked = masked.replace(match[0], token);
    }
  });

  return {
    masked,
    restore: (str: string) =>
      replacements.reduce((acc, r) => acc.replace(r.token, r.original), str),
  };
}

/**
 * PASO 2 — Interpreta una búsqueda para separar el título de la serie y el número de tomo.
 * Prioriza "tomo|vol|volumen|#" sobre "n.º/no.", protege títulos con números propios
 * ("Kaiju No. 8", "Mob Psycho 100", "20th Century Boys", "07-Ghost") y permite tomo 0.
 */
export function parseQuery(texto: string): ParsedMangaQuery {
  const trimmed = (texto || '').replace(/\s+/g, ' ').trim();
  const { masked, restore } = protectNumberedTitles(trimmed);
  let working = masked;
  let volumeNumber: number | null = null;

  // 1) Prioridad alta: tomo, vol, vol., volumen, t., #
  const primaryVol = working.match(
    /(?:\b(?:vol(?:umen)?|tomo|t)\s*\.?\s*#?|#)\s*0*(\d{1,3})\b/i
  );

  if (primaryVol) {
    volumeNumber = parseInt(primaryVol[1], 10);
    working = working.replace(primaryVol[0], ' ');
  } else {
    // 2) Prioridad media: n.º, nº, no., num, numero
    const secondaryVol = working.match(
      /\b(?:n(?:\s*\.?\s*[ºo°]|um(?:ero)?)|no)\s*\.?\s*0*(\d{1,3})\b/i
    );
    if (secondaryVol) {
      volumeNumber = parseInt(secondaryVol[1], 10);
      working = working.replace(secondaryVol[0], ' ');
    } else {
      // 3) Número suelto al final: "Blue Lock 2", "Blue Lock 02", "Jujutsu Kaisen 0"
      const trailingNum = working.match(/(?:^|\s)0*(\d{1,3})\s*$/);
      if (trailingNum && working.replace(trailingNum[0], '').trim().length >= 2) {
        volumeNumber = parseInt(trailingNum[1], 10);
        working = working.replace(trailingNum[0], ' ');
      }
    }
  }

  const restored = restore(working);
  const seriesTitle = restored
    .replace(/\b(manga|c[oó]mic|comics|precio|comprar|edici[oó]n|edicion)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const finalSeries = seriesTitle || trimmed;
  const normalizedSeries = normalizeText(finalSeries);

  return {
    serie: normalizedSeries,
    tomo: volumeNumber,
    seriesTitle: finalSeries,
    volumeNumber,
    normalizedSeries,
    tituloBase: finalSeries,
    numeroTomo: volumeNumber,
  };
}

/** Alias de compatibilidad para integraciones existentes */
export const parseMangaQuery = parseQuery;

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
 * PASO 3.5 — Placeholder SVG elegante con título y número de tomo si todo falla.
 */
export function generateStaticFallbackCover(
  tituloBase: string,
  numeroTomo: number | null
): string {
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

const EXCLUDED_BUNDLE_REGEX =
  /\b(?:box|pack|coffret|integral|omnibus|2\s*in\s*1|3\s*in\s*1)\b/i;

/**
 * Valida que el título del libro contenga la serie y el número de tomo EXACTO
 * usando regex con límites de palabra (evita que "2" coincida con "12", "20" o años "2022")
 * y descarta packs/cofres/omnibus/integrales.
 */
function matchesSeriesAndExactVolume(
  rawTitle: string,
  rawSubtitle: string | undefined,
  seriesCandidates: string[],
  targetVol: number
): boolean {
  const combined = `${rawTitle || ''} ${rawSubtitle || ''}`.trim();
  const normCombined = normalizeText(combined);
  if (!normCombined) return false;

  let matchedSeries = '';
  for (const cand of seriesCandidates) {
    const normCand = normalizeText(cand);
    if (!normCand) continue;
    const words = normCand.split(' ').filter((w) => w.length >= 2);
    if (words.length > 0 && words.every((w) => normCombined.includes(w))) {
      matchedSeries = normCand;
      break;
    }
  }
  if (!matchedSeries) return false;

  // Eliminamos años tipo 19xx / 20xx y el nombre de la serie para validar el resto del título
  const withoutYears = combined.replace(/\b(?:19|20)\d{2}\b/g, ' ');
  const escapedSeriesWords = matchedSeries
    .split(' ')
    .filter((w) => w.length >= 2)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const remainder = escapedSeriesWords
    .reduce(
      (acc, w) => acc.replace(new RegExp(`\\b${w}\\b`, 'gi'), ' '),
      normalizeText(withoutYears)
    )
    .replace(/\s+/g, ' ')
    .trim();

  // Descartar packs, box sets, coffrets, integrales, omnibus, 2 in 1 y 3 in 1
  if (EXCLUDED_BUNDLE_REGEX.test(remainder)) {
    return false;
  }

  // Coincidencia estricta con límites de palabra: "2" NO coincide con "12" ni "20"
  const exactRegex = new RegExp(`\\b0*${targetVol}\\b`);
  return exactRegex.test(remainder);
}

function extractIsbn(item: any): string | null {
  const ids = item?.volumeInfo?.industryIdentifiers;
  if (!Array.isArray(ids)) return null;
  const isbn13 = ids.find((i: any) => i.type === 'ISBN_13')?.identifier;
  const isbn10 = ids.find((i: any) => i.type === 'ISBN_10')?.identifier;
  return isbn13 || isbn10 || null;
}

function extractCleanGoogleUrls(item: any): { zoom2: string | null; standard: string | null } {
  const links = item?.volumeInfo?.imageLinks;
  if (!links) return { zoom2: null, standard: null };
  const rawUrl =
    links.thumbnail ||
    links.smallThumbnail ||
    links.medium ||
    links.large ||
    links.extraLarge;
  if (!rawUrl || typeof rawUrl !== 'string') return { zoom2: null, standard: null };

  const httpsClean = rawUrl.replace(/^http:\/\//i, 'https://').replace(/&edge=curl/gi, '');
  const zoom2 = /zoom=\d+/i.test(httpsClean)
    ? httpsClean.replace(/zoom=\d+/gi, 'zoom=2')
    : `${httpsClean}${httpsClean.includes('?') ? '&' : '?'}zoom=2`;

  return {
    zoom2,
    standard: zoom2 !== httpsClean ? httpsClean : null,
  };
}

interface GoogleBooksSearchHit {
  coverUrl: string | null;
  fallbackZoom1: string | null;
  isbn: string | null;
  bookTitle: string | null;
  rateLimited: boolean;
}

async function queryGoogleBooksExactVolume(
  seriesTitle: string,
  targetVol: number,
  seriesCandidates: string[],
  langRestrict: 'es' | null,
  signal?: AbortSignal
): Promise<GoogleBooksSearchHit> {
  const empty: GoogleBooksSearchHit = {
    coverUrl: null,
    fallbackZoom1: null,
    isbn: null,
    bookTitle: null,
    rateLimited: false,
  };

  try {
    const sanitizedSeries = seriesTitle
      .replace(/\([^)]*\)/g, ' ')
      .replace(/×/g, 'x')
      .replace(/\s+/g, ' ')
      .trim();
    const queryExpr = `intitle:"${sanitizedSeries || seriesTitle}" ${targetVol}`;
    const params = new URLSearchParams({
      q: queryExpr,
      maxResults: '10',
    });
    if (langRestrict) params.set('langRestrict', langRestrict);

    const url = `https://www.googleapis.com/books/v1/volumes?${params.toString()}`;
    console.debug('[coverService][GoogleBooks] Consultando:', url);

    const res = await fetchWithTimeoutAndSignal(url, {}, signal);

    if (res.status === 429 || res.status === 403) {
      console.debug('[coverService][GoogleBooks] Rate limited:', res.status, url);
      return { ...empty, rateLimited: true };
    }
    if (!res.ok) {
      console.debug('[coverService][GoogleBooks] Error HTTP:', res.status, url);
      return empty;
    }

    const json = (await res.json()) as { items?: Array<any> };
    const items = json?.items || [];
    console.debug(
      `[coverService][GoogleBooks${langRestrict ? '-es' : '-global'}] Resultados:`,
      items.length,
      '| query:',
      queryExpr
    );
    if (items.length === 0) return empty;

    const exactWithImg = items.find((it) => {
      const info = it?.volumeInfo;
      return (
        info?.imageLinks &&
        matchesSeriesAndExactVolume(info.title || '', info.subtitle, seriesCandidates, targetVol)
      );
    });

    if (exactWithImg) {
      const { zoom2, standard } = extractCleanGoogleUrls(exactWithImg);
      console.debug(
        '[coverService][GoogleBooks] Elegido con portada:',
        exactWithImg.volumeInfo?.title,
        '| tomo:',
        targetVol,
        '| url:',
        zoom2
      );
      return {
        coverUrl: zoom2,
        fallbackZoom1: standard,
        isbn: extractIsbn(exactWithImg),
        bookTitle: exactWithImg.volumeInfo?.title || null,
        rateLimited: false,
      };
    }

    const exactWithoutImg = items.find((it) => {
      const info = it?.volumeInfo;
      return (
        extractIsbn(it) &&
        matchesSeriesAndExactVolume(info?.title || '', info?.subtitle, seriesCandidates, targetVol)
      );
    });

    if (exactWithoutImg) {
      const isbn = extractIsbn(exactWithoutImg);
      console.debug(
        '[coverService][GoogleBooks] Coincidencia exacta sin imageLinks; ISBN recuperado:',
        isbn,
        '| título:',
        exactWithoutImg.volumeInfo?.title
      );
      return {
        coverUrl: null,
        fallbackZoom1: null,
        isbn,
        bookTitle: exactWithoutImg.volumeInfo?.title || null,
        rateLimited: false,
      };
    }

    console.debug(
      '[coverService][GoogleBooks] Ningún resultado cumplió serie+tomo exacto o no tenía portada/ISBN:',
      items.map((it) => it?.volumeInfo?.title).filter(Boolean)
    );
    return empty;
  } catch (err) {
    if (isExternalAbort(err, signal)) throw err;
    console.debug('[coverService][GoogleBooks] Fallo de red/timeout:', err);
    return empty;
  }
}

async function verifyOpenLibraryIsbnCover(
  isbn: string,
  signal?: AbortSignal
): Promise<string | null> {
  const cleanIsbn = isbn.replace(/[^0-9Xx]/g, '');
  if (!cleanIsbn) return null;
  const olUrl = `https://covers.openlibrary.org/b/isbn/${cleanIsbn}-L.jpg?default=false`;
  console.debug('[coverService][OpenLibrary-ISBN] Verificando:', olUrl);

  if (typeof Image === 'undefined') {
    try {
      const res = await fetchWithTimeoutAndSignal(olUrl, { method: 'GET' }, signal);
      console.debug('[coverService][OpenLibrary-ISBN] Respuesta Node:', res.status, olUrl);
      return res.ok ? olUrl : null;
    } catch (err) {
      if (isExternalAbort(err, signal)) throw err;
      return null;
    }
  }

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  return new Promise<string | null>((resolve, reject) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    let settled = false;

    const cleanup = () => {
      globalThis.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      img.onload = null;
      img.onerror = null;
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      img.src = '';
      reject(new DOMException('Aborted', 'AbortError'));
    };

    const timer = globalThis.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      img.src = '';
      console.debug('[coverService][OpenLibrary-ISBN] Timeout 5s:', olUrl);
      resolve(null);
    }, FETCH_TIMEOUT_MS);

    signal?.addEventListener('abort', onAbort, { once: true });

    img.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (img.naturalWidth >= 100 && img.naturalHeight >= 100) {
        console.debug(
          '[coverService][OpenLibrary-ISBN] Imagen válida:',
          olUrl,
          `${img.naturalWidth}x${img.naturalHeight}`
        );
        resolve(olUrl);
      } else {
        console.debug(
          '[coverService][OpenLibrary-ISBN] Descartada por tamaño pequeño:',
          olUrl,
          `${img.naturalWidth}x${img.naturalHeight}`
        );
        resolve(null);
      }
    };

    img.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      console.debug('[coverService][OpenLibrary-ISBN] No disponible (onerror):', olUrl);
      resolve(null);
    };

    img.src = olUrl;
  });
}

async function searchOpenLibraryIsbnByTitle(
  seriesTitle: string,
  targetVol: number,
  seriesCandidates: string[],
  signal?: AbortSignal
): Promise<string | null> {
  const searchUrl = `https://openlibrary.org/search.json?title=${encodeURIComponent(
    `${seriesTitle} ${targetVol}`
  )}&limit=6`;
  console.debug('[coverService][OpenLibrary-Search] Consultando:', searchUrl);

  try {
    const res = await fetchWithTimeoutAndSignal(searchUrl, {}, signal);
    if (!res.ok) {
      console.debug('[coverService][OpenLibrary-Search] Error HTTP:', res.status);
      return null;
    }
    const json = (await res.json()) as { docs?: Array<any> };
    const docs = json.docs || [];
    console.debug('[coverService][OpenLibrary-Search] Resultados:', docs.length);

    for (const doc of docs) {
      if (
        doc.isbn?.length &&
        matchesSeriesAndExactVolume(doc.title || '', doc.subtitle, seriesCandidates, targetVol)
      ) {
        console.debug(
          '[coverService][OpenLibrary-Search] Candidato exacto:',
          doc.title,
          '| ISBNs:',
          doc.isbn.slice(0, 2)
        );
        for (const candidateIsbn of doc.isbn.slice(0, 2)) {
          const verified = await verifyOpenLibraryIsbnCover(candidateIsbn, signal);
          if (verified) return verified;
        }
      }
    }
    return null;
  } catch (err) {
    if (isExternalAbort(err, signal)) throw err;
    console.debug('[coverService][OpenLibrary-Search] Fallo de red/timeout:', err);
    return null;
  }
}

interface SeriesMetaLookup {
  canonicalTitle: string | null;
  alternateTitles: string[];
  coverUrl: string | null;
  synopsis: string | null;
  source: 'anilist' | 'jikan' | null;
}

async function fetchAniListSeriesMeta(
  title: string,
  signal?: AbortSignal
): Promise<SeriesMetaLookup> {
  const empty: SeriesMetaLookup = {
    canonicalTitle: null,
    alternateTitles: [],
    coverUrl: null,
    synopsis: null,
    source: null,
  };
  const anilistUrl = 'https://graphql.anilist.co';
  console.debug('[coverService][AniList] Consultando:', anilistUrl, '| search:', title);
  try {
    const res = await fetchWithTimeoutAndSignal(
      anilistUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query:
            'query($search:String){Page(perPage:6){media(search:$search,type:MANGA,sort:[SEARCH_MATCH,POPULARITY_DESC]){format popularity title{romaji english native} synonyms description(asHtml:false) coverImage{extraLarge large}}}}',
          variables: { search: title },
        }),
      },
      signal
    );
    if (!res.ok) {
      console.debug('[coverService][AniList] Error HTTP:', res.status);
      return empty;
    }
    const json = (await res.json()) as {
      data?: {
        Page?: {
          media?: Array<{
            format?: string;
            popularity?: number;
            title?: { romaji?: string; english?: string; native?: string };
            synonyms?: string[];
            description?: string;
            coverImage?: { extraLarge?: string; large?: string };
          }>;
        };
      };
    };
    const items = json?.data?.Page?.media || [];
    console.debug('[coverService][AniList] Resultados:', items.length);
    if (items.length === 0) return empty;

    // Priorizar siempre manga serializado (format === 'MANGA') con mayor popularidad sobre one-shots o spin-offs
    const sorted = [...items].sort((a, b) => {
      const aManga = a.format === 'MANGA' ? 1 : 0;
      const bManga = b.format === 'MANGA' ? 1 : 0;
      if (bManga !== aManga) return bManga - aManga;
      return (b.popularity || 0) - (a.popularity || 0);
    });
    const media = sorted[0];

    const alts = [
      media.title?.english,
      media.title?.romaji,
      media.title?.native,
      ...(media.synonyms || []).slice(0, 3),
    ].filter((t): t is string => typeof t === 'string' && t.trim().length > 1);

    const coverUrl = media.coverImage?.extraLarge || media.coverImage?.large || null;
    console.debug(
      '[coverService][AniList] Elegido:',
      media.title?.romaji || media.title?.english,
      '| format:',
      media.format,
      '| coverUrl:',
      coverUrl
    );
    const synopsis = media.description
      ? media.description.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
      : null;

    return {
      canonicalTitle: media.title?.romaji || media.title?.english || null,
      alternateTitles: Array.from(new Set(alts)),
      coverUrl,
      synopsis,
      source: coverUrl ? 'anilist' : null,
    };
  } catch (err) {
    if (isExternalAbort(err, signal)) throw err;
    console.debug('[coverService][AniList] Fallo de red/timeout:', err);
    return empty;
  }
}

function scoreMangaDexCandidate(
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
  const mainTitles = Object.values(item.attributes?.title || {}).map(normalizeText);
  const allTitles = [
    ...mainTitles,
    ...(item.attributes?.altTitles || []).flatMap((alt) => Object.values(alt)).map(normalizeText),
  ];
  const normTargets = targets.map(normalizeText).filter(Boolean);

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
  if (item.attributes?.originalLanguage === 'ja') score += 20;
  if (item.attributes?.publicationDemographic) score += 10;
  return score;
}

async function resolveMangaDexExactVolumeCover(
  candidates: string[],
  targetVol: number,
  signal?: AbortSignal
): Promise<string | null> {
  for (const title of candidates.slice(0, 2)) {
    try {
      const searchUrl =
        `https://api.mangadex.org/manga?title=${encodeURIComponent(title)}` +
        `&limit=6&order[relevance]=desc` +
        `&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`;
      console.debug('[coverService][MangaDex] Consultando serie:', searchUrl);
      const res = await fetchWithTimeoutAndSignal(searchUrl, {}, signal);
      if (!res.ok) {
        console.debug('[coverService][MangaDex] Error HTTP serie:', res.status);
        continue;
      }
      const json = (await res.json()) as { data?: Array<any> };
      const items = json?.data || [];
      console.debug('[coverService][MangaDex] Series encontradas:', items.length);
      if (items.length === 0) continue;

      const sorted = [...items].sort(
        (a, b) => scoreMangaDexCandidate(b, candidates) - scoreMangaDexCandidate(a, candidates)
      );
      const mangaId = sorted[0]?.id;
      if (!mangaId) continue;

      const offset = targetVol > 90 ? Math.floor((targetVol - 1) / 90) * 90 : 0;
      const coverListUrl = `https://api.mangadex.org/cover?manga[]=${mangaId}&limit=100&offset=${offset}&order[volume]=asc`;
      console.debug('[coverService][MangaDex] Consultando portadas:', coverListUrl);
      const covRes = await fetchWithTimeoutAndSignal(coverListUrl, {}, signal);
      if (!covRes.ok) continue;
      const covJson = (await covRes.json()) as { data?: Array<any> };
      const allCovers = covJson?.data || [];
      const exactMatches = allCovers.filter((c) => {
        const rawVol = (c?.attributes?.volume || '').trim();
        const numVol = Number(rawVol);
        return (
          Boolean(c?.attributes?.fileName) &&
          (rawVol === String(targetVol) || (rawVol !== '' && Number.isFinite(numVol) && numVol === targetVol))
        );
      });
      console.debug(
        `[coverService][MangaDex] Portadas totales: ${allCovers.length} | coincidencias tomo ${targetVol}: ${exactMatches.length}`
      );
      if (exactMatches.length > 0) {
        const preferred =
          exactMatches.find((c) => c.attributes?.locale === 'es') ||
          exactMatches.find((c) => c.attributes?.locale === 'en') ||
          exactMatches.find((c) => c.attributes?.locale === 'ja') ||
          exactMatches[0];
        const fileName = preferred?.attributes?.fileName;
        if (fileName) {
          const finalUrl = `https://uploads.mangadex.org/covers/${mangaId}/${fileName}.512.jpg`;
          console.debug(
            '[coverService][MangaDex] Elegida portada tomo exacto:',
            finalUrl,
            '| locale:',
            preferred?.attributes?.locale
          );
          return finalUrl;
        }
      }
    } catch (err) {
      if (isExternalAbort(err, signal)) throw err;
      console.debug('[coverService][MangaDex] Fallo de red/timeout:', err);
    }
  }
  return null;
}

async function fetchJikanSeriesCover(title: string, signal?: AbortSignal): Promise<string | null> {
  const jikanUrl = `https://api.jikan.moe/v4/manga?q=${encodeURIComponent(title)}&limit=2`;
  console.debug('[coverService][Jikan] Consultando:', jikanUrl);
  try {
    const res = await fetchWithTimeoutAndSignal(jikanUrl, {}, signal);
    if (!res.ok) {
      console.debug('[coverService][Jikan] Error HTTP:', res.status);
      return null;
    }
    const json = (await res.json()) as {
      data?: Array<{
        title?: string;
        images?: {
          webp?: { large_image_url?: string; image_url?: string };
          jpg?: { large_image_url?: string; image_url?: string };
        };
      }>;
    };
    const list = json?.data || [];
    console.debug('[coverService][Jikan] Resultados:', list.length);
    const imgs = list[0]?.images;
    const chosen =
      imgs?.webp?.large_image_url ||
      imgs?.jpg?.large_image_url ||
      imgs?.webp?.image_url ||
      imgs?.jpg?.image_url ||
      null;
    console.debug('[coverService][Jikan] Elegido:', list[0]?.title, '| url:', chosen);
    return chosen;
  } catch (err) {
    if (isExternalAbort(err, signal)) throw err;
    console.debug('[coverService][Jikan] Fallo de red/timeout:', err);
    return null;
  }
}

interface CachedEntry {
  coverUrl: string;
  fallbackUrls?: string[];
  source: CoverSourceType;
  isExactVolume: boolean;
  isSeriesFallback: boolean;
  isbn: string | null;
  bookTitle: string | null;
  canonicalTitle: string | null;
  timestamp: number;
}

function buildCacheKey(normalizedSeries: string, vol: number | null): string {
  return `${CACHE_KEY_PREFIX}${normalizedSeries}|${vol !== null ? vol : 'serie'}`;
}

function readCoverCache(key: string): CachedEntry | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedEntry;
    if (
      parsed &&
      parsed.isExactVolume === true &&
      parsed.coverUrl &&
      !parsed.coverUrl.startsWith('data:') &&
      parsed.timestamp &&
      Date.now() - parsed.timestamp < CACHE_TTL_MS
    ) {
      console.debug('[coverService][Cache] Hit exacto:', key, '->', parsed.coverUrl);
      return parsed;
    }
  } catch {
    // Ignorar errores de almacenamiento
  }
  return null;
}

function writeCoverCache(key: string, entry: CachedEntry): void {
  if (!entry.isExactVolume || !entry.coverUrl || entry.coverUrl.startsWith('data:')) {
    console.debug('[coverService][Cache] Omitido (no es tomo exacto o es placeholder):', key);
    return;
  }
  try {
    localStorage.setItem(key, JSON.stringify(entry));
    console.debug('[coverService][Cache] Guardado tomo exacto:', key, '->', entry.coverUrl);
  } catch {
    // Ignorar errores de cuota
  }
}

/**
 * PASO 3 — Cadena completa de fuentes con fallback para portada exacta de tomo:
 * 1. Google Books API (`langRestrict=es` + `intitle:"{serie}" {tomo}` + regex tomo exacto)
 * 2. Open Library por ISBN (`covers.openlibrary.org/b/isbn/{ISBN}-L.jpg?default=false`)
 * 3. Segunda búsqueda en Google Books sin `langRestrict`, o con título en inglés/japonés (+ respaldo tomo exacto MangaDex)
 * 4. Portada general de la serie (AniList o Jikan) marcada visualmente como `isSeriesFallback: true` (no se cachea)
 * 5. Placeholder SVG estático con título y número de tomo (no se cachea)
 */
export async function fetchVolumeCover(
  rawTitleOrQuery: string,
  explicitVolume: number | null = null,
  options: FetchCoverOptions = {}
): Promise<VolumeCoverResult> {
  const { signal, alternateTitles = [] } = options;
  const parsed = parseQuery(rawTitleOrQuery);
  const seriesTitle = parsed.seriesTitle || rawTitleOrQuery.trim();
  const requestedVol = explicitVolume !== null ? explicitVolume : parsed.volumeNumber;
  // Permite tomo 0 (ej. Jujutsu Kaisen 0); solo usa 1 cuando requestedVol sea null
  const targetVol = requestedVol !== null ? requestedVol : 1;
  const normalizedSeries = normalizeText(seriesTitle) || 'manga';
  const cacheKey = buildCacheKey(normalizedSeries, requestedVol);
  const placeholderUrl = generateStaticFallbackCover(seriesTitle, requestedVol);

  // Caché localStorage por clave "serie|tomo"
  const cached = readCoverCache(cacheKey);
  if (cached) {
    return {
      coverUrl: cached.coverUrl,
      fallbackUrls: [...(cached.fallbackUrls || []), placeholderUrl],
      fallbackCoverUrl: cached.fallbackUrls?.[0] || placeholderUrl,
      source: cached.source,
      isExactVolume: cached.isExactVolume,
      isSeriesFallback: cached.isSeriesFallback,
      isbn: cached.isbn,
      bookTitle: cached.bookTitle,
      canonicalTitle: cached.canonicalTitle,
      synopsis: null,
      seriesTitle,
      volumeNumber: requestedVol,
    };
  }

  const baseCandidates = Array.from(new Set([seriesTitle, ...alternateTitles].filter(Boolean)));
  let collectedIsbn: string | null = null;
  let bookTitle: string | null = null;

  // 1. Google Books API (ES)
  const gbEs = await queryGoogleBooksExactVolume(
    normalizedSeries,
    targetVol,
    baseCandidates,
    'es',
    signal
  );
  if (gbEs.isbn) collectedIsbn = gbEs.isbn;
  if (gbEs.bookTitle) bookTitle = gbEs.bookTitle;

  if (gbEs.coverUrl) {
    const olFallback = collectedIsbn
      ? `https://covers.openlibrary.org/b/isbn/${collectedIsbn}-L.jpg?default=false`
      : null;
    const fallbacks = [gbEs.fallbackZoom1, olFallback, placeholderUrl].filter(
      (u): u is string => Boolean(u && u !== gbEs.coverUrl)
    );

    const result: VolumeCoverResult = {
      coverUrl: gbEs.coverUrl,
      fallbackUrls: fallbacks,
      fallbackCoverUrl: fallbacks[0] || null,
      source: 'google-books-es',
      isExactVolume: true,
      isSeriesFallback: false,
      isbn: collectedIsbn,
      bookTitle,
      canonicalTitle: null,
      synopsis: null,
      seriesTitle,
      volumeNumber: requestedVol,
    };
    writeCoverCache(cacheKey, {
      coverUrl: result.coverUrl,
      fallbackUrls: fallbacks.filter((u) => !u.startsWith('data:')),
      source: result.source,
      isExactVolume: true,
      isSeriesFallback: false,
      isbn: result.isbn,
      bookTitle: result.bookTitle,
      canonicalTitle: null,
      timestamp: Date.now(),
    });
    return result;
  }

  // 2. Open Library por ISBN (si Paso 1 encontró ISBN o coincidencia en Open Library)
  if (collectedIsbn) {
    const olCover = await verifyOpenLibraryIsbnCover(collectedIsbn, signal);
    if (olCover) {
      const result: VolumeCoverResult = {
        coverUrl: olCover,
        fallbackUrls: [placeholderUrl],
        fallbackCoverUrl: placeholderUrl,
        source: 'open-library-isbn',
        isExactVolume: true,
        isSeriesFallback: false,
        isbn: collectedIsbn,
        bookTitle,
        canonicalTitle: null,
        synopsis: null,
        seriesTitle,
        volumeNumber: requestedVol,
      };
      writeCoverCache(cacheKey, {
        coverUrl: result.coverUrl,
        fallbackUrls: [],
        source: result.source,
        isExactVolume: true,
        isSeriesFallback: false,
        isbn: result.isbn,
        bookTitle: result.bookTitle,
        canonicalTitle: null,
        timestamp: Date.now(),
      });
      return result;
    }
  }

  // Consultamos AniList para tener variantes en inglés/romaji/japonés + portada general de respaldo (Paso 4)
  const aniMeta = await fetchAniListSeriesMeta(seriesTitle, signal);
  const allCandidates = Array.from(
    new Set([...baseCandidates, ...aniMeta.alternateTitles].filter(Boolean))
  );

  // 3. Segunda búsqueda en Google Books sin langRestrict, y/o con serie en inglés/japonés
  if (!gbEs.rateLimited) {
    for (const variant of allCandidates.slice(0, 3)) {
      const gbGlobal = await queryGoogleBooksExactVolume(
        variant,
        targetVol,
        allCandidates,
        null,
        signal
      );
      if (gbGlobal.isbn && !collectedIsbn) collectedIsbn = gbGlobal.isbn;
      if (gbGlobal.bookTitle && !bookTitle) bookTitle = gbGlobal.bookTitle;

      if (gbGlobal.coverUrl) {
        const seriesFallback = aniMeta.coverUrl;
        const fallbacks = [
          gbGlobal.fallbackZoom1,
          collectedIsbn
            ? `https://covers.openlibrary.org/b/isbn/${collectedIsbn}-L.jpg?default=false`
            : null,
          seriesFallback,
          placeholderUrl,
        ].filter((u): u is string => Boolean(u && u !== gbGlobal.coverUrl));

        const result: VolumeCoverResult = {
          coverUrl: gbGlobal.coverUrl,
          fallbackUrls: fallbacks,
          fallbackCoverUrl: fallbacks[0] || null,
          source: 'google-books-global',
          isExactVolume: true,
          isSeriesFallback: false,
          isbn: collectedIsbn,
          bookTitle,
          canonicalTitle: aniMeta.canonicalTitle,
          synopsis: aniMeta.synopsis,
          seriesTitle,
          volumeNumber: requestedVol,
        };
        writeCoverCache(cacheKey, {
          coverUrl: result.coverUrl,
          fallbackUrls: fallbacks.filter((u) => !u.startsWith('data:')),
          source: result.source,
          isExactVolume: true,
          isSeriesFallback: false,
          isbn: result.isbn,
          bookTitle: result.bookTitle,
          canonicalTitle: result.canonicalTitle,
          timestamp: Date.now(),
        });
        return result;
      }

      if (gbGlobal.isbn) {
        const olGlobal = await verifyOpenLibraryIsbnCover(gbGlobal.isbn, signal);
        if (olGlobal) {
          const fallbacks = [aniMeta.coverUrl, placeholderUrl].filter(
            (u): u is string => Boolean(u && u !== olGlobal)
          );
          const result: VolumeCoverResult = {
            coverUrl: olGlobal,
            fallbackUrls: fallbacks,
            fallbackCoverUrl: fallbacks[0] || null,
            source: 'open-library-isbn',
            isExactVolume: true,
            isSeriesFallback: false,
            isbn: gbGlobal.isbn,
            bookTitle,
            canonicalTitle: aniMeta.canonicalTitle,
            synopsis: aniMeta.synopsis,
            seriesTitle,
            volumeNumber: requestedVol,
          };
          writeCoverCache(cacheKey, {
            coverUrl: result.coverUrl,
            fallbackUrls: fallbacks.filter((u) => !u.startsWith('data:')),
            source: result.source,
            isExactVolume: true,
            isSeriesFallback: false,
            isbn: result.isbn,
            bookTitle: result.bookTitle,
            canonicalTitle: result.canonicalTitle,
            timestamp: Date.now(),
          });
          return result;
        }
      }

      if (gbGlobal.rateLimited) break;
    }
  }

  // Intento adicional en Open Library por título+tomo para recuperar ISBN si Google Books no dio ISBN
  if (!collectedIsbn) {
    const olByTitle = await searchOpenLibraryIsbnByTitle(
      seriesTitle,
      targetVol,
      allCandidates,
      signal
    );
    if (olByTitle) {
      const fallbacks = [aniMeta.coverUrl, placeholderUrl].filter(
        (u): u is string => Boolean(u && u !== olByTitle)
      );
      const result: VolumeCoverResult = {
        coverUrl: olByTitle,
        fallbackUrls: fallbacks,
        fallbackCoverUrl: fallbacks[0] || null,
        source: 'open-library-isbn',
        isExactVolume: true,
        isSeriesFallback: false,
        isbn: null,
        bookTitle,
        canonicalTitle: aniMeta.canonicalTitle,
        synopsis: aniMeta.synopsis,
        seriesTitle,
        volumeNumber: requestedVol,
      };
      writeCoverCache(cacheKey, {
        coverUrl: result.coverUrl,
        fallbackUrls: fallbacks.filter((u) => !u.startsWith('data:')),
        source: result.source,
        isExactVolume: true,
        isSeriesFallback: false,
        isbn: null,
        bookTitle: result.bookTitle,
        canonicalTitle: result.canonicalTitle,
        timestamp: Date.now(),
      });
      return result;
    }
  }

  // Respaldo de tomo exacto en MangaDex antes de caer a portada general de la serie (útil cuando Google Books limita cuota 429)
  const mdExactUrl = await resolveMangaDexExactVolumeCover(allCandidates, targetVol, signal);
  if (mdExactUrl) {
    const fallbacks = [aniMeta.coverUrl, placeholderUrl].filter(
      (u): u is string => Boolean(u && u !== mdExactUrl)
    );
    const result: VolumeCoverResult = {
      coverUrl: mdExactUrl,
      fallbackUrls: fallbacks,
      fallbackCoverUrl: fallbacks[0] || null,
      source: 'mangadex',
      isExactVolume: true,
      isSeriesFallback: false,
      isbn: collectedIsbn,
      bookTitle: aniMeta.canonicalTitle || seriesTitle,
      canonicalTitle: aniMeta.canonicalTitle,
      synopsis: aniMeta.synopsis,
      seriesTitle,
      volumeNumber: requestedVol,
    };
    writeCoverCache(cacheKey, {
      coverUrl: result.coverUrl,
      fallbackUrls: fallbacks.filter((u) => !u.startsWith('data:')),
      source: result.source,
      isExactVolume: true,
      isSeriesFallback: false,
      isbn: result.isbn,
      bookTitle: result.bookTitle,
      canonicalTitle: result.canonicalTitle,
      timestamp: Date.now(),
    });
    return result;
  }

  // 4. Portada general de la serie (AniList o Jikan) marcada visualmente si se pidió un tomo específico
  const jikanUrl = !aniMeta.coverUrl
    ? await fetchJikanSeriesCover(aniMeta.canonicalTitle || seriesTitle, signal)
    : null;
  const generalCover = aniMeta.coverUrl || jikanUrl;
  const generalSource: CoverSourceType = aniMeta.coverUrl ? 'anilist' : jikanUrl ? 'jikan' : 'fallback';

  if (generalCover) {
    const isFallbackWarning = requestedVol !== null;
    console.debug(
      `[coverService][${generalSource}] Devolviendo portada general de serie (no se cachea):`,
      generalCover,
      '| isSeriesFallback:',
      isFallbackWarning
    );
    return {
      coverUrl: generalCover,
      fallbackUrls: [placeholderUrl],
      fallbackCoverUrl: placeholderUrl,
      source: generalSource,
      isExactVolume: false,
      isSeriesFallback: isFallbackWarning,
      isbn: collectedIsbn,
      bookTitle: aniMeta.canonicalTitle || seriesTitle,
      canonicalTitle: aniMeta.canonicalTitle,
      synopsis: aniMeta.synopsis,
      seriesTitle,
      volumeNumber: requestedVol,
    };
  }

  // 5. Imagen placeholder bonita con el título y el número de tomo si todo falla (no se cachea)
  console.debug('[coverService][Fallback] Usando placeholder SVG para:', seriesTitle, 'tomo:', requestedVol);
  return {
    coverUrl: placeholderUrl,
    fallbackUrls: [],
    fallbackCoverUrl: null,
    source: 'fallback',
    isExactVolume: false,
    isSeriesFallback: false,
    isbn: null,
    bookTitle: seriesTitle,
    canonicalTitle: aniMeta.canonicalTitle,
    synopsis: aniMeta.synopsis,
    seriesTitle,
    volumeNumber: requestedVol,
  };
}

/**
 * Helper con debounce de 400 ms y AbortController para búsquedas en tiempo real.
 */
export function createDebouncedVolumeCoverFetcher(delayMs = 400) {
  let timer: ReturnType<typeof globalThis.setTimeout> | null = null;
  let activeController: AbortController | null = null;

  return {
    fetch(
      rawTitleOrQuery: string,
      explicitVolume: number | null = null,
      options: Omit<FetchCoverOptions, 'signal'> = {}
    ): Promise<VolumeCoverResult | null> {
      if (timer) globalThis.clearTimeout(timer);
      activeController?.abort();

      const controller = new AbortController();
      activeController = controller;

      return new Promise((resolve, reject) => {
        timer = globalThis.setTimeout(async () => {
          try {
            const res = await fetchVolumeCover(rawTitleOrQuery, explicitVolume, {
              ...options,
              signal: controller.signal,
            });
            resolve(controller.signal.aborted ? null : res);
          } catch (err) {
            if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
              resolve(null);
              return;
            }
            reject(err);
          }
        }, delayMs);
      });
    },
    cancel() {
      if (timer) globalThis.clearTimeout(timer);
      activeController?.abort();
    },
  };
}

/**
 * Alias de compatibilidad: devuelve directamente la URL resuelta.
 */
export async function fetchMangaCover(
  tituloBase: string,
  numeroTomo: number | null,
  options?: FetchCoverOptions
): Promise<string> {
  const res = await fetchVolumeCover(tituloBase, numeroTomo, options);
  return res.coverUrl;
}

const CATALOG50_CACHE_PREFIX = 'tenkai_catalog50_cover_v1:';
const inFlightCatalogCovers = new Map<number, Promise<string>>();
let activeCatalogFetches = 0;
const catalogFetchQueue: Array<() => void> = [];
const MAX_CATALOG_CONCURRENCY = 3;

function runWithCatalogQueue<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const execute = () => {
      activeCatalogFetches += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeCatalogFetches = Math.max(0, activeCatalogFetches - 1);
          const next = catalogFetchQueue.shift();
          if (next) next();
        });
    };

    if (activeCatalogFetches < MAX_CATALOG_CONCURRENCY) {
      execute();
    } else {
      catalogFetchQueue.push(execute);
    }
  });
}

export function getCachedCatalogBookCover(catalogId: number): string | null {
  try {
    const raw = localStorage.getItem(`${CATALOG50_CACHE_PREFIX}${catalogId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { coverUrl?: string; timestamp?: number };
    if (
      parsed?.coverUrl &&
      !parsed.coverUrl.startsWith('data:') &&
      parsed.timestamp &&
      Date.now() - parsed.timestamp < CACHE_TTL_MS
    ) {
      return parsed.coverUrl;
    }
  } catch {
    // Ignorar errores de localStorage
  }
  return null;
}

function writeCatalogBookCache(catalogId: number, coverUrl: string): void {
  if (!coverUrl || coverUrl.startsWith('data:')) return;
  try {
    localStorage.setItem(
      `${CATALOG50_CACHE_PREFIX}${catalogId}`,
      JSON.stringify({ coverUrl, timestamp: Date.now() })
    );
  } catch {
    // Ignorar errores de cuota
  }
}

export interface CatalogCoverRequest {
  id: number;
  title: string;
  googleBooksQuery: string;
}

/**
 * Carga la portada del Tomo 1 para cada manga de MANGA_CATALOG usando Google Books API
 * con caché en localStorage, control de concurrencia y respaldo automático.
 */
export async function fetchCatalogBookCover(
  item: CatalogCoverRequest,
  signal?: AbortSignal
): Promise<string> {
  const cached = getCachedCatalogBookCover(item.id);
  if (cached) return cached;

  const existing = inFlightCatalogCovers.get(item.id);
  if (existing) return existing;

  const promise = runWithCatalogQueue(async () => {
    const fallbackSvg = generateStaticFallbackCover(item.title, 1);

    try {
      const apiKey =
        typeof import.meta !== 'undefined' &&
        (import.meta as unknown as { env?: Record<string, string | undefined> }).env
          ?.VITE_GOOGLE_BOOKS_API_KEY;

      const params = new URLSearchParams({
        q: item.googleBooksQuery,
        maxResults: '5',
      });
      if (apiKey) params.set('key', apiKey);

      const gbUrl = `https://www.googleapis.com/books/v1/volumes?${params.toString()}`;
      const res = await fetchWithTimeoutAndSignal(gbUrl, {}, signal);

      if (res.ok) {
        const json = (await res.json()) as { items?: Array<any> };
        const items = json?.items || [];
        const primaryPart = item.title.replace(/\([^)]*\)/g, '').replace(/×/g, 'x');
        const altPart = item.title.match(/\(([^)]+)\)/)?.[1] || '';
        const primaryWords = normalizeText(primaryPart)
          .split(' ')
          .filter((w) => w.length >= 3);
        const altWords = normalizeText(altPart)
          .split(' ')
          .filter((w) => w.length >= 3);

        const bestMatch =
          items.find((entry) => {
            const info = entry?.volumeInfo;
            if (!info?.imageLinks) return false;
            const text = normalizeText(`${info.title || ''} ${info.subtitle || ''}`);
            const hasPrimary =
              primaryWords.length > 0 && primaryWords.some((w) => text.includes(w));
            const hasAlt = altWords.length > 0 && altWords.some((w) => text.includes(w));
            const hasWordMatch = (primaryWords.length === 0 && altWords.length === 0) || hasPrimary || hasAlt;
            return hasWordMatch && !EXCLUDED_BUNDLE_REGEX.test(text);
          }) || items.find((entry) => Boolean(entry?.volumeInfo?.imageLinks));

        if (bestMatch) {
          const { zoom2, standard } = extractCleanGoogleUrls(bestMatch);
          const chosen = zoom2 || standard;
          if (chosen) {
            writeCatalogBookCache(item.id, chosen);
            return chosen;
          }
        }
      }
    } catch (err) {
      if (isExternalAbort(err, signal)) throw err;
    }

    // Respaldo automático con fetchVolumeCover si Google Books devuelve 429 o sin portada
    try {
      const primaryTitle = item.title.replace(/\s*\([^)]*\)/g, '').trim();
      const altMatch = item.title.match(/\(([^)]+)\)/);
      const alternates = altMatch?.[1] ? [altMatch[1].trim()] : [];
      const fallbackResult = await fetchVolumeCover(primaryTitle, 1, {
        signal,
        alternateTitles: alternates,
      });
      if (fallbackResult.coverUrl && !fallbackResult.coverUrl.startsWith('data:')) {
        writeCatalogBookCache(item.id, fallbackResult.coverUrl);
        return fallbackResult.coverUrl;
      }
    } catch (err) {
      if (isExternalAbort(err, signal)) throw err;
    }

    return fallbackSvg;
  }).finally(() => {
    inFlightCatalogCovers.delete(item.id);
  });

  inFlightCatalogCovers.set(item.id, promise);
  return promise;
}

