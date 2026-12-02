import {
  buildGoogleBooksVolumesUrl,
  isGoogleBooksRateLimited,
  markGoogleBooksRateLimited,
} from '../lib/googleBooks';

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
  aiVerified?: boolean;
  fallbackMessage?: string | null;
  isbn: string | null;
  bookTitle: string | null;
  canonicalTitle: string | null;
  synopsis: string | null;
  seriesTitle: string;
  volumeNumber: number | null;
}

export interface CoverAiVerificationResult {
  analyzedByAi: boolean;
  isGenuineMangaCover: boolean;
  matchesSeries: boolean;
  matchesRequestedVolume: boolean;
  detectedVolumeNumber: number | null;
  verdict: 'exact_volume' | 'series_cover' | 'random_or_invalid';
  confidence: number;
  reason: string;
}

export interface FetchCoverOptions {
  signal?: AbortSignal;
  alternateTitles?: string[];
  skipAiVerification?: boolean;
}

const CACHE_KEY_PREFIX = 'tenkai_cover_v7:';
const AI_CHECK_CACHE_PREFIX = 'tenkai_ai_cover_v2:';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días
const AI_CHECK_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días
const FETCH_TIMEOUT_MS = 5000; // 5 segundos por fuente

type BackendApiStatus = 'unknown' | 'available' | 'unavailable';
let backendCoverApiStatus: BackendApiStatus = 'unknown';

export function isBackendCoverApiAvailable(): boolean {
  return backendCoverApiStatus !== 'unavailable';
}

export function markBackendCoverApiAvailable(): void {
  backendCoverApiStatus = 'available';
}

export function markBackendCoverApiUnavailable(): void {
  backendCoverApiStatus = 'unavailable';
}

const ANILIST_COOLDOWN_MS = 25 * 1000;
let aniListBlockedUntil = 0;

export function isAniListRateLimited(): boolean {
  return Date.now() < aniListBlockedUntil;
}

export function markAniListRateLimited(retryAfterSeconds?: number): void {
  const duration =
    typeof retryAfterSeconds === 'number' &&
    Number.isFinite(retryAfterSeconds) &&
    retryAfterSeconds > 0
      ? Math.min(60, retryAfterSeconds) * 1000
      : ANILIST_COOLDOWN_MS;
  aniListBlockedUntil = Math.max(aniListBlockedUntil, Date.now() + duration);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = globalThis.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function fetchAniListGraphQL<T = any>(
  query: string,
  variables?: Record<string, unknown>,
  signal?: AbortSignal,
  timeoutMs = 6000
): Promise<T | null> {
  if (isAniListRateLimited()) return null;

  const body = JSON.stringify(variables ? { query, variables } : { query });
  const delays = [0, 1400];

  for (let attempt = 0; attempt < delays.length; attempt += 1) {
    if (delays[attempt] > 0) {
      await sleep(delays[attempt], signal);
      if (isAniListRateLimited()) return null;
    }

    try {
      const res = await fetchWithTimeoutAndSignal(
        'https://graphql.anilist.co',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        },
        signal,
        timeoutMs
      );

      if (res.status === 429) {
        const retryHeader = Number(res.headers.get('retry-after'));
        if (attempt === 0) {
          if (Number.isFinite(retryHeader) && retryHeader > 0 && retryHeader <= 4) {
            await sleep(retryHeader * 1000, signal);
          }
          continue;
        }
        markAniListRateLimited(Number.isFinite(retryHeader) ? retryHeader : undefined);
        return null;
      }

      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch (err) {
      if (isExternalAbort(err, signal)) throw err;
    }
  }

  return null;
}

function isAllowedCoverProxyHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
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
    lower.endsWith('.archive.org')
  );
}

export function buildImageProxyUrl(rawUrl: string | null | undefined): string | null {
  if (!isBackendCoverApiAvailable()) return null;
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('/api/image-proxy')) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!isAllowedCoverProxyHost(parsed.hostname)) return null;
    return `/api/image-proxy?url=${encodeURIComponent(parsed.toString())}`;
  } catch {
    return null;
  }
}

function prefersProxyInBrowser(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'uploads.mangadex.org' || host.endsWith('.mangadex.org');
  } catch {
    return false;
  }
}

export function appendImageProxyFallbacks(
  urls: Array<string | null | undefined>
): string[] {
  const direct = Array.from(
    new Set(
      urls.filter(
        (u): u is string => Boolean(u && typeof u === 'string' && u.trim() && !u.trim().startsWith('data:'))
      )
    )
  );
  if (!isBackendCoverApiAvailable()) return direct;

  const prioritized: string[] = [];
  const secondaryProxies: string[] = [];
  for (const url of direct) {
    const proxyUrl = buildImageProxyUrl(url);
    if (proxyUrl && backendCoverApiStatus === 'available' && prefersProxyInBrowser(url)) {
      prioritized.push(proxyUrl, url);
    } else {
      prioritized.push(url);
      if (proxyUrl) secondaryProxies.push(proxyUrl);
    }
  }
  return Array.from(new Set([...prioritized, ...secondaryProxies]));
}

export function buildProfessionalFallbackMessage(
  requestedVolume: number | null
): string | null {
  if (requestedVolume === null || requestedVolume === 1) return null;
  return `No se encontró la portada específica del Tomo #${requestedVolume}. Se muestra la portada principal del manga como referencia.`;
}

export interface ValidateCoverImageOptions {
  fallbackCoverUrl?: string | null;
  requestedVolume?: number | null;
  seriesTitle?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface CoverValidationResult {
  isValid: boolean;
  coverUrl: string;
  isSeriesFallback: boolean;
  fallbackMessage: string | null;
  contentType: string | null;
  contentLength: number | null;
  reason: string;
}

const MIN_VALID_IMAGE_BYTES = 1200;
const HEAD_VALIDATION_TTL_MS = 30 * 60 * 1000; // 30 minutos
const headValidationCache = new Map<
  string,
  {
    isValid: boolean;
    resolvedUrl?: string;
    contentType: string | null;
    contentLength: number | null;
    reason: string;
    timestamp: number;
  }
>();

function sanitizeImageCandidateUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:')) return null;
  if (trimmed.startsWith('/api/image-proxy?')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function buildFailedValidationResult(
  options: ValidateCoverImageOptions,
  reason: string,
  contentType: string | null = null,
  contentLength: number | null = null
): CoverValidationResult {
  const safeFallback = sanitizeImageCandidateUrl(options.fallbackCoverUrl) || '';
  const hasNonFirstVolume =
    typeof options.requestedVolume === 'number' &&
    Number.isFinite(options.requestedVolume) &&
    options.requestedVolume !== 1;
  const fallbackMessage = hasNonFirstVolume
    ? buildProfessionalFallbackMessage(options.requestedVolume!)
    : safeFallback
      ? 'No se pudo validar la portada solicitada. Se muestra la portada principal del manga como referencia.'
      : 'No se pudo validar la portada solicitada en este momento.';

  return {
    isValid: false,
    coverUrl: safeFallback,
    isSeriesFallback: Boolean(safeFallback) && hasNonFirstVolume,
    fallbackMessage,
    contentType,
    contentLength,
    reason,
  };
}

async function verifyImageElementLoads(
  url: string,
  signal?: AbortSignal,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<boolean> {
  if (typeof Image === 'undefined') return false;
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  return new Promise<boolean>((resolve, reject) => {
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
      resolve(false);
    }, timeoutMs);

    signal?.addEventListener('abort', onAbort, { once: true });

    img.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(img.naturalWidth >= 100 && img.naturalHeight >= 100);
    };

    img.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(false);
    };

    img.src = url;
  });
}

async function tryValidateViaImageProxy(
  rawUrl: string,
  signal?: AbortSignal,
  timeoutMs = 4500
): Promise<{
  ok: boolean;
  proxyUrl: string | null;
  contentType: string | null;
  contentLength: number | null;
}> {
  const proxyUrl = buildImageProxyUrl(rawUrl);
  if (!proxyUrl || typeof window === 'undefined') {
    return { ok: false, proxyUrl: null, contentType: null, contentLength: null };
  }

  try {
    const res = await fetchWithTimeoutAndSignal(
      proxyUrl,
      { method: 'HEAD', redirect: 'follow' },
      signal,
      timeoutMs
    );
    const rawType = res.headers.get('content-type');
    const contentType = rawType ? rawType.split(';')[0].trim().toLowerCase() : null;
    const rawLen = res.headers.get('content-length');
    const parsedLen = rawLen !== null ? Number(rawLen) : NaN;
    const contentLength = Number.isFinite(parsedLen) && parsedLen >= 0 ? parsedLen : null;

    if (res.status === 404 && contentType?.includes('text/html')) {
      markBackendCoverApiUnavailable();
      return { ok: false, proxyUrl: null, contentType, contentLength };
    }

    if (
      res.ok &&
      contentType &&
      contentType.startsWith('image/') &&
      contentType !== 'image/svg+xml' &&
      (contentLength === null || contentLength >= MIN_VALID_IMAGE_BYTES)
    ) {
      markBackendCoverApiAvailable();
      return { ok: true, proxyUrl, contentType, contentLength };
    }
  } catch (err) {
    if (isExternalAbort(err, signal)) throw err;
  }

  return { ok: false, proxyUrl: null, contentType: null, contentLength: null };
}

/**
 * Realiza una petición HEAD a la URL de la portada para validar que responda correctamente,
 * corresponda a una imagen real (Content-Type image/* no SVG y tamaño mínimo no placeholder)
 * y no sea un enlace roto. Si el CDN bloquea CORS/HEAD o hotlinking, intenta rescate <img> y Plan B proxy.
 */
export async function validateCoverImage(
  imageUrl: string | null | undefined,
  options: ValidateCoverImageOptions = {}
): Promise<CoverValidationResult> {
  const { signal, timeoutMs = 4000 } = options;
  const cleanUrl = sanitizeImageCandidateUrl(imageUrl);

  if (!cleanUrl) {
    return buildFailedValidationResult(options, 'invalid_or_empty_url');
  }

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const cached = headValidationCache.get(cleanUrl);
  if (cached && Date.now() - cached.timestamp < HEAD_VALIDATION_TTL_MS) {
    if (cached.isValid) {
      return {
        isValid: true,
        coverUrl: cached.resolvedUrl || cleanUrl,
        isSeriesFallback: false,
        fallbackMessage: null,
        contentType: cached.contentType,
        contentLength: cached.contentLength,
        reason: cached.reason,
      };
    }
    return buildFailedValidationResult(
      options,
      cached.reason,
      cached.contentType,
      cached.contentLength
    );
  }

  const recordOutcome = (
    isValid: boolean,
    reason: string,
    contentType: string | null = null,
    contentLength: number | null = null,
    resolvedUrl: string = cleanUrl
  ): CoverValidationResult => {
    headValidationCache.set(cleanUrl, {
      isValid,
      resolvedUrl,
      contentType,
      contentLength,
      reason,
      timestamp: Date.now(),
    });
    if (isValid) {
      return {
        isValid: true,
        coverUrl: resolvedUrl,
        isSeriesFallback: false,
        fallbackMessage: null,
        contentType,
        contentLength,
        reason,
      };
    }
    return buildFailedValidationResult(options, reason, contentType, contentLength);
  };

  let skipDirectHead = false;
  try {
    const parsedHost = new URL(cleanUrl).hostname.toLowerCase();
    skipDirectHead =
      parsedHost === 'uploads.mangadex.org' ||
      parsedHost.endsWith('.mangadex.org') ||
      parsedHost === 'books.google.com' ||
      parsedHost.endsWith('.googleusercontent.com') ||
      parsedHost === 'covers.openlibrary.org' ||
      parsedHost.endsWith('.ssl-images-amazon.com') ||
      parsedHost.endsWith('.media-amazon.com');
  } catch {
    skipDirectHead = false;
  }

  if (skipDirectHead) {
    if (backendCoverApiStatus === 'available' && prefersProxyInBrowser(cleanUrl)) {
      const proxiedFirst = await tryValidateViaImageProxy(
        cleanUrl,
        signal,
        Math.min(timeoutMs, 3500)
      );
      if (proxiedFirst.ok && proxiedFirst.proxyUrl) {
        return recordOutcome(
          true,
          'verified_via_image_proxy',
          proxiedFirst.contentType,
          proxiedFirst.contentLength,
          proxiedFirst.proxyUrl
        );
      }
    }
    const imgLoaded = await verifyImageElementLoads(
      cleanUrl,
      signal,
      Math.min(timeoutMs, 3500)
    );
    if (imgLoaded) {
      return recordOutcome(true, 'verified_via_img_skip_head');
    }
    const proxied = await tryValidateViaImageProxy(
      cleanUrl,
      signal,
      Math.min(timeoutMs, 3500)
    );
    if (proxied.ok && proxied.proxyUrl) {
      return recordOutcome(
        true,
        'verified_via_image_proxy',
        proxied.contentType,
        proxied.contentLength,
        proxied.proxyUrl
      );
    }
    return recordOutcome(false, 'img_and_proxy_failed_after_skip_head');
  }

  try {
    const res = await fetchWithTimeoutAndSignal(
      cleanUrl,
      { method: 'HEAD', redirect: 'follow' },
      signal,
      timeoutMs
    );

    const rawType = res.headers.get('content-type');
    const contentType = rawType ? rawType.split(';')[0].trim().toLowerCase() : null;
    const rawLen = res.headers.get('content-length');
    const parsedLen = rawLen !== null ? Number(rawLen) : NaN;
    const contentLength = Number.isFinite(parsedLen) && parsedLen >= 0 ? parsedLen : null;

    if (res.status === 403 || res.status === 405 || res.status === 501) {
      const imgLoaded = await verifyImageElementLoads(cleanUrl, signal, timeoutMs);
      if (imgLoaded) {
        return recordOutcome(true, `verified_via_img_after_head_${res.status}`, contentType, contentLength);
      }
      const proxied = await tryValidateViaImageProxy(cleanUrl, signal, timeoutMs);
      if (proxied.ok && proxied.proxyUrl) {
        return recordOutcome(true, 'verified_via_image_proxy', proxied.contentType, proxied.contentLength, proxied.proxyUrl);
      }
      return recordOutcome(false, `http_${res.status}_img_failed`, contentType, contentLength);
    }

    if (!res.ok) {
      const proxied = await tryValidateViaImageProxy(cleanUrl, signal, timeoutMs);
      if (proxied.ok && proxied.proxyUrl) {
        return recordOutcome(true, 'verified_via_image_proxy', proxied.contentType, proxied.contentLength, proxied.proxyUrl);
      }
      return recordOutcome(false, `http_${res.status}`, contentType, contentLength);
    }

    if (contentType && (!contentType.startsWith('image/') || contentType === 'image/svg+xml')) {
      return recordOutcome(false, `invalid_content_type:${contentType}`, contentType, contentLength);
    }

    if (contentLength !== null && contentLength < MIN_VALID_IMAGE_BYTES) {
      return recordOutcome(false, `placeholder_too_small:${contentLength}`, contentType, contentLength);
    }

    const finalUrlLower = (res.url || cleanUrl).toLowerCase();
    if (
      finalUrlLower.includes('image_not_available') ||
      finalUrlLower.includes('no-cover') ||
      finalUrlLower.includes('placeholder')
    ) {
      return recordOutcome(false, 'placeholder_redirect_url', contentType, contentLength);
    }

    return recordOutcome(true, 'head_ok', contentType, contentLength);
  } catch (err) {
    if (isExternalAbort(err, signal)) throw err;

    // Algunos CDN de portadas bloquean CORS en fetch(HEAD) aunque permiten <img>
    const imgLoaded = await verifyImageElementLoads(cleanUrl, signal, timeoutMs);
    if (imgLoaded) {
      return recordOutcome(true, 'verified_via_img_after_head_cors');
    }

    const proxied = await tryValidateViaImageProxy(cleanUrl, signal, timeoutMs);
    if (proxied.ok && proxied.proxyUrl) {
      return recordOutcome(true, 'verified_via_image_proxy', proxied.contentType, proxied.contentLength, proxied.proxyUrl);
    }

    return recordOutcome(false, 'head_request_failed');
  }
}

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



const SPANISH_SERIES_ALIASES: Array<{ match: RegExp; aliases: string[] }> = [
  { match: /\b(?:attack on titan|shingeki)\b/i, aliases: ['Ataque a los Titanes', 'Shingeki no Kyojin', 'Attack on Titan'] },
  { match: /\b(?:demon slayer|kimetsu)\b/i, aliases: ['Guardianes de la noche', 'Kimetsu no Yaiba', 'Demon Slayer'] },
  { match: /\bdragon ball\b/i, aliases: ['Dragon Ball', 'Bola de Dragón'] },
  { match: /\b(?:delicious in dungeon|dungeon meshi)\b/i, aliases: ['Tragones y mazmorras', 'Dungeon Meshi', 'Delicious in Dungeon'] },
  { match: /\b(?:apothecary diaries|kusuriya)\b/i, aliases: ['Los diarios de la boticaria', 'Kusuriya no Hitorigoto', 'The Apothecary Diaries'] },
  { match: /\bfrieren\b/i, aliases: ['Frieren', 'Sousou no Frieren'] },
  { match: /\b(?:quintessential quintuplets|gotoubun)\b/i, aliases: ['Somos quintillizas', 'Las quintillizas', 'The Quintessential Quintuplets'] },
  { match: /\b(?:my dress up darling|sono bisque|sexy cosplay)\b/i, aliases: ['Sexy Cosplay Doll', 'My Dress-Up Darling', 'Sono Bisque Doll'] },
  { match: /\b(?:case closed|detective conan)\b/i, aliases: ['Detective Conan', 'Case Closed'] },
  { match: /\b(?:witch hat atelier|tongari)\b/i, aliases: ['Atelier of Witch Hat', 'Witch Hat Atelier'] },
  { match: /\bfullmetal alchemist\b/i, aliases: ['Fullmetal Alchemist'] },
  { match: /\b(?:kaguya sama|love is war)\b/i, aliases: ['Kaguya-sama: Love is War', 'Kaguya-sama'] },
  { match: /\b(?:spy x family|spy family)\b/i, aliases: ['Spy x Family'] },
  { match: /\b(?:hunter x hunter|hunter hunter)\b/i, aliases: ['Hunter x Hunter'] },
];

function getLocalizedSeriesAliases(seriesTitle: string): string[] {
  const extra: string[] = [];
  for (const entry of SPANISH_SERIES_ALIASES) {
    if (entry.match.test(seriesTitle)) {
      extra.push(...entry.aliases);
    }
  }
  return Array.from(new Set(extra));
}

const EXCLUDED_BUNDLE_REGEX =
  /\b(?:box|pack|coffret|cofre|estuche|integral|omnibus|2\s*in\s*1|3\s*in\s*1|2\s*en\s*1|3\s*en\s*1)\b/i;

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

  // Eliminamos años tipo 19xx / 20xx y primero quitamos la frase exacta de la serie UNA sola vez
  // (evita que títulos numerados como "Kaiju No. 8" dejen un "8" residual o eliminen el tomo 8).
  const withoutYears = combined.replace(/\b(?:19|20)\d{2}\b/g, ' ');
  const normWithoutYears = normalizeText(withoutYears);
  const phraseRegex = new RegExp(`\\b${escapeRegex(matchedSeries)}\\b`, 'i');

  let remainder: string;
  if (phraseRegex.test(normWithoutYears)) {
    remainder = normWithoutYears.replace(phraseRegex, ' ');
  } else {
    const escapedSeriesWords = matchedSeries
      .split(' ')
      .filter((w) => w.length >= 2 && w !== String(targetVol))
      .map((w) => escapeRegex(w));
    remainder = escapedSeriesWords.reduce(
      (acc, w) => acc.replace(new RegExp(`\\b${w}\\b`, 'gi'), ' '),
      normWithoutYears
    );
  }
  remainder = remainder.replace(/\s+/g, ' ').trim();

  // Descartar packs, box sets, coffrets, integrales, omnibus, 2 in 1 y 3 in 1
  if (EXCLUDED_BUNDLE_REGEX.test(remainder) || EXCLUDED_BUNDLE_REGEX.test(normCombined)) {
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

  if (isGoogleBooksRateLimited()) {
    return { ...empty, rateLimited: true };
  }

  try {
    const sanitizedSeries = seriesTitle
      .replace(/\([^)]*\)/g, ' ')
      .replace(/×/g, 'x')
      .replace(/\s+/g, ' ')
      .trim();
    const queryExpr = `intitle:"${sanitizedSeries || seriesTitle}" ${targetVol}`;
    const urlParams: Record<string, string> = {
      q: queryExpr,
      maxResults: '20',
    };
    if (langRestrict) urlParams.langRestrict = langRestrict;

    const url = buildGoogleBooksVolumesUrl(urlParams);
    console.debug('[coverService][GoogleBooks] Consultando:', url);

    const res = await fetchWithTimeoutAndSignal(url, {}, signal);

    if (res.status === 429 || res.status === 403) {
      markGoogleBooksRateLimited();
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
  const cleanSearch = title.replace(/\([^)]*\)/g, '').replace(/×/g, 'x').trim() || title;
  console.debug('[coverService][AniList] Consultando | search:', cleanSearch);
  try {
    const json = await fetchAniListGraphQL<{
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
    }>(
      'query($search:String){Page(perPage:6){media(search:$search,type:MANGA,sort:[SEARCH_MATCH,POPULARITY_DESC]){format popularity title{romaji english native} synonyms description(asHtml:false) coverImage{extraLarge large}}}}',
      { search: cleanSearch },
      signal,
      5500
    );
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

const mangaDexIdCache = new Map<string, string>();

async function fetchMangaDexSeriesCoverDirect(
  title: string,
  signal?: AbortSignal
): Promise<string | null> {
  const cleanTitle = title.replace(/\([^)]*\)/g, ' ').replace(/×/g, 'x').trim();
  if (!cleanTitle) return null;
  try {
    const searchUrl =
      `https://api.mangadex.org/manga?title=${encodeURIComponent(cleanTitle)}` +
      `&limit=6&order[relevance]=desc&includes[]=cover_art` +
      `&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`;
    const res = await fetchWithTimeoutAndSignal(searchUrl, {}, signal);
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: Array<any> };
    const items = json?.data || [];
    if (items.length === 0) return null;
    const sorted = [...items].sort(
      (a, b) => scoreMangaDexCandidate(b, [cleanTitle, title]) - scoreMangaDexCandidate(a, [cleanTitle, title])
    );
    const best = sorted[0];
    const rel = best?.relationships?.find((r: any) => r.type === 'cover_art');
    const fileName = rel?.attributes?.fileName;
    if (best?.id) {
      mangaDexIdCache.set(normalizeText(cleanTitle), best.id);
    }
    if (best?.id && fileName) {
      return `https://uploads.mangadex.org/covers/${best.id}/${fileName}.512.jpg`;
    }
  } catch (err) {
    if (isExternalAbort(err, signal)) throw err;
  }
  return null;
}

async function resolveMangaDexExactVolumeCover(
  candidates: string[],
  targetVol: number,
  signal?: AbortSignal
): Promise<{ coverUrl: string; fallbackUrls: string[] } | null> {
  const targetStr = String(targetVol);
  const paddedStr = targetVol >= 0 && targetVol < 10 ? `0${targetVol}` : targetStr;

  const pickBestCover = (covers: Array<any>, mangaId: string) => {
    const exactMatches = covers.filter((c) => {
      const rawVol = String(c?.attributes?.volume ?? '').trim();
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
      exactMatches.find((c) => c.attributes?.locale === 'es') ||
      exactMatches.find((c) => c.attributes?.locale === 'en') ||
      exactMatches.find((c) => c.attributes?.locale === 'ja') ||
      exactMatches[0];
    const fileName = preferred?.attributes?.fileName;
    if (!fileName) return null;

    const coverUrl = `https://uploads.mangadex.org/covers/${mangaId}/${fileName}.512.jpg`;
    const fallbackUrls = [
      `https://uploads.mangadex.org/covers/${mangaId}/${fileName}.256.jpg`,
      `https://uploads.mangadex.org/covers/${mangaId}/${fileName}`,
    ];
    console.debug(
      '[coverService][MangaDex] Elegida portada tomo exacto:',
      coverUrl,
      '| locale:',
      preferred?.attributes?.locale
    );
    return { coverUrl, fallbackUrls };
  };

  for (const title of candidates.slice(0, 3)) {
    try {
      const cleanTitle = title.replace(/\([^)]*\)/g, ' ').replace(/×/g, 'x').trim();
      if (!cleanTitle) continue;
      const normTitle = normalizeText(cleanTitle);
      let mangaId = mangaDexIdCache.get(normTitle) || '';

      if (!mangaId) {
        const searchUrl =
          `https://api.mangadex.org/manga?title=${encodeURIComponent(cleanTitle)}` +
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
        if (items.length === 0) continue;

        const sorted = [...items].sort(
          (a, b) => scoreMangaDexCandidate(b, candidates) - scoreMangaDexCandidate(a, candidates)
        );
        mangaId = sorted[0]?.id || '';
        if (!mangaId) continue;
        mangaDexIdCache.set(normTitle, mangaId);
      }

      // Consulta con locales principales primero (sin parámetro inválido volume[] que daba HTTP 400)
      const localeQuery = 'locales[]=es&locales[]=en&locales[]=ja';
      const page0Url = `https://api.mangadex.org/cover?manga[]=${mangaId}&${localeQuery}&limit=100&offset=0&order[volume]=asc`;
      const page0Res = await fetchWithTimeoutAndSignal(page0Url, {}, signal);
      if (page0Res.ok) {
        const page0Json = (await page0Res.json()) as { data?: Array<any>; total?: number };
        const matched0 = pickBestCover(page0Json?.data || [], mangaId);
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
            const nextRes = await fetchWithTimeoutAndSignal(
              `https://api.mangadex.org/cover?manga[]=${mangaId}&${localeQuery}&limit=100&offset=${offset}&order[volume]=asc`,
              {},
              signal
            );
            if (!nextRes.ok) continue;
            const nextJson = (await nextRes.json()) as { data?: Array<any> };
            const matchedNext = pickBestCover(nextJson?.data || [], mangaId);
            if (matchedNext) return matchedNext;
          }
        }
      }

      // Respaldo sin filtro de idioma si la portada solo existe en otro locale
      const allLangUrl = `https://api.mangadex.org/cover?manga[]=${mangaId}&limit=100&offset=0&order[volume]=asc`;
      const allRes = await fetchWithTimeoutAndSignal(allLangUrl, {}, signal);
      if (allRes.ok) {
        const allJson = (await allRes.json()) as { data?: Array<any>; total?: number };
        const matchedAll = pickBestCover(allJson?.data || [], mangaId);
        if (matchedAll) return matchedAll;

        const totalAll = typeof allJson?.total === 'number' ? allJson.total : 0;
        if (totalAll > 100) {
          const tailOffset = Math.floor((totalAll - 1) / 100) * 100;
          const tailRes = await fetchWithTimeoutAndSignal(
            `https://api.mangadex.org/cover?manga[]=${mangaId}&limit=100&offset=${tailOffset}&order[volume]=asc`,
            {},
            signal
          );
          if (tailRes.ok) {
            const tailJson = (await tailRes.json()) as { data?: Array<any> };
            const matchedTail = pickBestCover(tailJson?.data || [], mangaId);
            if (matchedTail) return matchedTail;
          }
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

const aiCoverMemoryCache = new Map<
  string,
  { result: CoverAiVerificationResult; timestamp: number }
>();
const inFlightAiCoverChecks = new Map<string, Promise<CoverAiVerificationResult | null>>();

function buildAiCheckCacheKey(
  imageUrl: string,
  seriesTitle: string,
  requestedVol: number | null
): string {
  return `${AI_CHECK_CACHE_PREFIX}${normalizeText(seriesTitle)}|${
    requestedVol !== null ? requestedVol : 'serie'
  }|${imageUrl}`;
}

function readAiCheckCache(key: string): CoverAiVerificationResult | null {
  const mem = aiCoverMemoryCache.get(key);
  if (mem && Date.now() - mem.timestamp < AI_CHECK_TTL_MS) {
    return mem.result;
  }
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      result?: CoverAiVerificationResult;
      timestamp?: number;
    };
    if (
      parsed?.result &&
      parsed.timestamp &&
      Date.now() - parsed.timestamp < AI_CHECK_TTL_MS
    ) {
      aiCoverMemoryCache.set(key, { result: parsed.result, timestamp: parsed.timestamp });
      return parsed.result;
    }
  } catch {
    // Ignorar errores de almacenamiento
  }
  return null;
}

function writeAiCheckCache(key: string, result: CoverAiVerificationResult): void {
  const payload = { result, timestamp: Date.now() };
  aiCoverMemoryCache.set(key, payload);
  try {
    localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignorar errores de cuota
  }
}

/**
 * Analiza internamente con Gemini Vision (`/api/verify-cover`) si una imagen candidata
 * es una portada oficial/original del manga solicitado o una imagen aleatoria/incorrecta.
 */
export async function verifyCoverWithAi(
  imageUrl: string,
  seriesTitle: string,
  requestedVolume: number | null,
  alternateTitles: string[] = [],
  signal?: AbortSignal
): Promise<CoverAiVerificationResult | null> {
  if (!imageUrl || imageUrl.startsWith('data:') || !isBackendCoverApiAvailable()) return null;
  const cacheKey = buildAiCheckCacheKey(imageUrl, seriesTitle, requestedVolume);
  const cached = readAiCheckCache(cacheKey);
  if (cached) return cached;

  const inFlight = inFlightAiCoverChecks.get(cacheKey);
  if (inFlight) return inFlight;

  const promise = (async () => {
    try {
      const res = await fetchWithTimeoutAndSignal(
        '/api/verify-cover',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageUrl,
            seriesTitle,
            requestedVolume,
            alternateTitles,
          }),
        },
        signal,
        4500
      );
      const contentType = res.headers.get('content-type') || '';
      if (res.status === 404 || res.status === 405 || !contentType.includes('application/json')) {
        markBackendCoverApiUnavailable();
        return null;
      }
      if (!res.ok) return null;
      markBackendCoverApiAvailable();
      const data = (await res.json()) as CoverAiVerificationResult;
      if (data && typeof data.verdict === 'string') {
        if (data.analyzedByAi) {
          writeAiCheckCache(cacheKey, data);
        }
        return data;
      }
      return null;
    } catch (err) {
      if (isExternalAbort(err, signal)) throw err;
      return null;
    }
  })().finally(() => {
    inFlightAiCoverChecks.delete(cacheKey);
  });

  inFlightAiCoverChecks.set(cacheKey, promise);
  return promise;
}

interface ServerCatalogCoversPayload {
  catalogCovers: Record<number, string>;
  malCovers: Record<number, string>;
}

const SERVER_CATALOG_TTL_MS = 10 * 60 * 1000;
let cachedServerCatalogPayload: { data: ServerCatalogCoversPayload; timestamp: number } | null = null;
let inFlightServerCatalogFetch: Promise<ServerCatalogCoversPayload | null> | null = null;

export async function fetchServerCatalogCoversOnce(
  signal?: AbortSignal
): Promise<ServerCatalogCoversPayload | null> {
  if (!isBackendCoverApiAvailable()) return null;
  if (
    cachedServerCatalogPayload &&
    Date.now() - cachedServerCatalogPayload.timestamp < SERVER_CATALOG_TTL_MS
  ) {
    return cachedServerCatalogPayload.data;
  }

  if (!inFlightServerCatalogFetch) {
    inFlightServerCatalogFetch = (async () => {
      try {
        const res = await fetchWithTimeoutAndSignal('/api/catalog-covers', {}, signal, 8500);
        const contentType = res.headers.get('content-type') || '';
        if (res.status === 404 || res.status === 405 || !contentType.includes('application/json')) {
          markBackendCoverApiUnavailable();
          return null;
        }
        if (!res.ok) return null;
        markBackendCoverApiAvailable();
        const json = (await res.json()) as Partial<ServerCatalogCoversPayload>;
        const payload: ServerCatalogCoversPayload = {
          catalogCovers: json?.catalogCovers || {},
          malCovers: json?.malCovers || {},
        };
        if (
          Object.keys(payload.catalogCovers).length > 0 ||
          Object.keys(payload.malCovers).length > 0
        ) {
          cachedServerCatalogPayload = { data: payload, timestamp: Date.now() };
        }
        return payload;
      } catch (err) {
        if (isExternalAbort(err, signal)) throw err;
        return null;
      }
    })().finally(() => {
      inFlightServerCatalogFetch = null;
    });
  }

  return inFlightServerCatalogFetch;
}

async function fetchServerPlanBCover(
  seriesTitle: string,
  volumeNumber: number | null,
  alternateTitles: string[],
  signal?: AbortSignal
): Promise<{
  coverUrl: string;
  fallbackUrls: string[];
  source: CoverSourceType;
  isExactVolume: boolean;
  isSeriesFallback: boolean;
  canonicalTitle: string | null;
  synopsis: string | null;
} | null> {
  if (!isBackendCoverApiAvailable()) return null;
  try {
    const params = new URLSearchParams();
    params.set('series', seriesTitle);
    if (volumeNumber !== null) params.set('vol', String(volumeNumber));
    if (alternateTitles.length > 0) params.set('alts', alternateTitles.slice(0, 5).join('|'));

    const res = await fetchWithTimeoutAndSignal(
      `/api/resolve-cover?${params.toString()}`,
      {},
      signal,
      7000
    );
    const contentType = res.headers.get('content-type') || '';
    if (res.status === 404 || res.status === 405 || !contentType.includes('application/json')) {
      markBackendCoverApiUnavailable();
      return null;
    }
    if (!res.ok) return null;
    markBackendCoverApiAvailable();
    const json = (await res.json()) as {
      coverUrl?: string;
      fallbackUrls?: string[];
      source?: string;
      isExactVolume?: boolean;
      isSeriesFallback?: boolean;
      canonicalTitle?: string | null;
      synopsis?: string | null;
    };
    if (!json?.coverUrl) return null;
    const mappedSource: CoverSourceType =
      json.source === 'mangadex' ||
      json.source === 'anilist' ||
      json.source === 'jikan' ||
      json.source === 'open-library-isbn'
        ? json.source
        : json.source === 'google-books'
          ? 'google-books-global'
          : 'fallback';
    return {
      coverUrl: json.coverUrl,
      fallbackUrls: Array.isArray(json.fallbackUrls) ? json.fallbackUrls : [],
      source: mappedSource,
      isExactVolume: Boolean(json.isExactVolume),
      isSeriesFallback: Boolean(json.isSeriesFallback),
      canonicalTitle: json.canonicalTitle || null,
      synopsis: json.synopsis || null,
    };
  } catch (err) {
    if (isExternalAbort(err, signal)) throw err;
    return null;
  }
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
 * Cadena completa con Plan B multicapa para portada exacta de tomo:
 * 1. Caché localStorage exacto ("serie|tomo")
 * 2. Metadatos de AniList + MangaDex tomo exacto (sin cuota 429)
 * 3. Google Books (ES -> Global) + Open Library por ISBN
 * 4. Plan B servidor `/api/resolve-cover` + proxy `/api/image-proxy`
 * 5. Plan B Tomo #1 / portada oficial de la serie (solo marcado como referencia cuando tomo != 1)
 */
export async function fetchVolumeCover(
  rawTitleOrQuery: string,
  explicitVolume: number | null = null,
  options: FetchCoverOptions = {}
): Promise<VolumeCoverResult> {
  const { signal, alternateTitles = [], skipAiVerification = false } = options;
  const parsed = parseQuery(rawTitleOrQuery);
  const seriesTitle = parsed.seriesTitle || rawTitleOrQuery.trim();
  const requestedVol = explicitVolume !== null ? explicitVolume : parsed.volumeNumber;
  // Permite tomo 0 (ej. Jujutsu Kaisen 0); solo usa 1 cuando requestedVol sea null
  const targetVol = requestedVol !== null ? requestedVol : 1;
  const normalizedSeries = normalizeText(seriesTitle) || 'manga';
  const cacheKey = buildCacheKey(normalizedSeries, requestedVol);

  // Caché localStorage por clave "serie|tomo"
  const cached = readCoverCache(cacheKey);
  if (cached) {
    const cleanFallbacks = appendImageProxyFallbacks([
      cached.coverUrl,
      ...(cached.fallbackUrls || []),
    ]).filter((u) => u !== cached.coverUrl);
    return {
      coverUrl: cached.coverUrl,
      fallbackUrls: cleanFallbacks,
      fallbackCoverUrl: cleanFallbacks[0] || null,
      source: cached.source,
      isExactVolume: cached.isExactVolume,
      isSeriesFallback: Boolean(cached.isSeriesFallback && requestedVol !== null && requestedVol !== 1),
      aiVerified: true,
      fallbackMessage:
        cached.isSeriesFallback && requestedVol !== null && requestedVol !== 1
          ? buildProfessionalFallbackMessage(requestedVol)
          : null,
      isbn: cached.isbn,
      bookTitle: cached.bookTitle,
      canonicalTitle: cached.canonicalTitle,
      synopsis: null,
      seriesTitle,
      volumeNumber: requestedVol,
    };
  }

  const localizedAliases = getLocalizedSeriesAliases(seriesTitle);
  const baseCandidates = Array.from(
    new Set([seriesTitle, ...localizedAliases, ...alternateTitles].filter(Boolean))
  );
  let collectedIsbn: string | null = null;
  let bookTitle: string | null = null;
  let aiSeriesFallbackUrl: string | null = null;
  let aiSeriesFallbackSource: CoverSourceType = 'anilist';
  const checkedUrls = new Set<string>();

  const evaluateCandidateUrl = async (
    candidateUrl: string,
    source: CoverSourceType,
    isSpecificVolumeCandidate: boolean
  ): Promise<{ verdict: 'exact' | 'series_fallback' | 'rejected'; url: string }> => {
    if (!candidateUrl || checkedUrls.has(candidateUrl)) {
      return { verdict: 'rejected', url: candidateUrl };
    }
    checkedUrls.add(candidateUrl);

    const headValidation = await validateCoverImage(candidateUrl, {
      requestedVolume: requestedVol,
      seriesTitle,
      signal,
    });
    if (!headValidation.isValid) {
      console.debug(
        '[coverService][HEAD] Portada descartada por validación:',
        candidateUrl,
        headValidation.reason
      );
      return { verdict: 'rejected', url: candidateUrl };
    }

    const resolvedUrl = headValidation.coverUrl || candidateUrl;

    if (skipAiVerification) {
      return {
        verdict: isSpecificVolumeCandidate ? 'exact' : 'series_fallback',
        url: resolvedUrl,
      };
    }

    // Enviar la URL original remota para que el análisis visual en servidor funcione incluso si resolvedUrl usa proxy
    const aiCheck = await verifyCoverWithAi(
      candidateUrl,
      seriesTitle,
      requestedVol,
      baseCandidates,
      signal
    );

    // Si la IA no pudo ejecutarse (sin API key, cuota saturada o GitHub Pages estático), confiar en fuentes exactas verificadas
    if (!aiCheck || !aiCheck.analyzedByAi) {
      return {
        verdict: isSpecificVolumeCandidate ? 'exact' : 'series_fallback',
        url: resolvedUrl,
      };
    }

    if (
      aiCheck.verdict === 'random_or_invalid' ||
      !aiCheck.isGenuineMangaCover ||
      !aiCheck.matchesSeries
    ) {
      console.debug(
        '[coverService][AI] Imagen descartada por no corresponder al manga:',
        candidateUrl,
        aiCheck.reason
      );
      return { verdict: 'rejected', url: resolvedUrl };
    }

    if (aiCheck.verdict === 'series_cover' && requestedVol !== null && requestedVol !== 1) {
      if (!aiSeriesFallbackUrl) {
        aiSeriesFallbackUrl = resolvedUrl;
        aiSeriesFallbackSource = source;
      }
      return { verdict: 'series_fallback', url: resolvedUrl };
    }

    return { verdict: 'exact', url: resolvedUrl };
  };

  // Consultamos AniList en paralelo o primero para enriquecer títulos alternativos y obtener portada principal de respaldo
  const aniMeta = await fetchAniListSeriesMeta(seriesTitle, signal);
  const allCandidates = Array.from(
    new Set([...baseCandidates, ...aniMeta.alternateTitles].filter(Boolean))
  );

  // 1. Prioridad rápida y exacta sin cuota: MangaDex tomo exacto
  const mdExact = await resolveMangaDexExactVolumeCover(allCandidates, targetVol, signal);
  if (mdExact) {
    const check = await evaluateCandidateUrl(mdExact.coverUrl, 'mangadex', true);
    if (check.verdict === 'exact') {
      const fallbacks = appendImageProxyFallbacks([
        mdExact.coverUrl,
        ...mdExact.fallbackUrls,
        aniMeta.coverUrl,
      ]).filter((u) => u !== check.url);
      const result: VolumeCoverResult = {
        coverUrl: check.url,
        fallbackUrls: fallbacks,
        fallbackCoverUrl: fallbacks[0] || null,
        source: 'mangadex',
        isExactVolume: true,
        isSeriesFallback: false,
        aiVerified: true,
        fallbackMessage: null,
        isbn: collectedIsbn,
        bookTitle: aniMeta.canonicalTitle || seriesTitle,
        canonicalTitle: aniMeta.canonicalTitle,
        synopsis: aniMeta.synopsis,
        seriesTitle,
        volumeNumber: requestedVol,
      };
      writeCoverCache(cacheKey, {
        coverUrl: result.coverUrl,
        fallbackUrls: fallbacks,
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

  // 2. Google Books API (ES)
  const gbEs = await queryGoogleBooksExactVolume(
    seriesTitle,
    targetVol,
    allCandidates,
    'es',
    signal
  );
  if (gbEs.isbn) collectedIsbn = gbEs.isbn;
  if (gbEs.bookTitle) bookTitle = gbEs.bookTitle;

  if (gbEs.coverUrl) {
    const check = await evaluateCandidateUrl(gbEs.coverUrl, 'google-books-es', true);
    if (check.verdict === 'exact') {
      const olFallback = collectedIsbn
        ? `https://covers.openlibrary.org/b/isbn/${collectedIsbn}-L.jpg?default=false`
        : null;
      const fallbacks = appendImageProxyFallbacks([
        gbEs.coverUrl,
        gbEs.fallbackZoom1,
        olFallback,
        aniMeta.coverUrl,
      ]).filter((u) => u !== check.url);

      const result: VolumeCoverResult = {
        coverUrl: check.url,
        fallbackUrls: fallbacks,
        fallbackCoverUrl: fallbacks[0] || null,
        source: 'google-books-es',
        isExactVolume: true,
        isSeriesFallback: false,
        aiVerified: true,
        fallbackMessage: null,
        isbn: collectedIsbn,
        bookTitle,
        canonicalTitle: aniMeta.canonicalTitle,
        synopsis: aniMeta.synopsis,
        seriesTitle,
        volumeNumber: requestedVol,
      };
      writeCoverCache(cacheKey, {
        coverUrl: result.coverUrl,
        fallbackUrls: fallbacks,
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

  // 3. Open Library por ISBN si Google Books ES encontró ISBN
  if (collectedIsbn) {
    const olCover = await verifyOpenLibraryIsbnCover(collectedIsbn, signal);
    if (olCover) {
      const check = await evaluateCandidateUrl(olCover, 'open-library-isbn', true);
      if (check.verdict === 'exact') {
        const fallbacks = appendImageProxyFallbacks([olCover, aniMeta.coverUrl]).filter(
          (u) => u !== check.url
        );
        const result: VolumeCoverResult = {
          coverUrl: check.url,
          fallbackUrls: fallbacks,
          fallbackCoverUrl: fallbacks[0] || null,
          source: 'open-library-isbn',
          isExactVolume: true,
          isSeriesFallback: false,
          aiVerified: true,
          fallbackMessage: null,
          isbn: collectedIsbn,
          bookTitle,
          canonicalTitle: aniMeta.canonicalTitle,
          synopsis: aniMeta.synopsis,
          seriesTitle,
          volumeNumber: requestedVol,
        };
        writeCoverCache(cacheKey, {
          coverUrl: result.coverUrl,
          fallbackUrls: fallbacks,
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
  }

  // 4. Segunda búsqueda en Google Books sin langRestrict y variantes en inglés/romaji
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
        const check = await evaluateCandidateUrl(gbGlobal.coverUrl, 'google-books-global', true);
        if (check.verdict === 'exact') {
          const fallbacks = appendImageProxyFallbacks([
            gbGlobal.coverUrl,
            gbGlobal.fallbackZoom1,
            collectedIsbn
              ? `https://covers.openlibrary.org/b/isbn/${collectedIsbn}-L.jpg?default=false`
              : null,
            aniMeta.coverUrl,
          ]).filter((u) => u !== check.url);

          const result: VolumeCoverResult = {
            coverUrl: check.url,
            fallbackUrls: fallbacks,
            fallbackCoverUrl: fallbacks[0] || null,
            source: 'google-books-global',
            isExactVolume: true,
            isSeriesFallback: false,
            aiVerified: true,
            fallbackMessage: null,
            isbn: collectedIsbn,
            bookTitle,
            canonicalTitle: aniMeta.canonicalTitle,
            synopsis: aniMeta.synopsis,
            seriesTitle,
            volumeNumber: requestedVol,
          };
          writeCoverCache(cacheKey, {
            coverUrl: result.coverUrl,
            fallbackUrls: fallbacks,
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

      if (gbGlobal.isbn) {
        const olGlobal = await verifyOpenLibraryIsbnCover(gbGlobal.isbn, signal);
        if (olGlobal) {
          const check = await evaluateCandidateUrl(olGlobal, 'open-library-isbn', true);
          if (check.verdict === 'exact') {
            const fallbacks = appendImageProxyFallbacks([olGlobal, aniMeta.coverUrl]).filter(
              (u) => u !== check.url
            );
            const result: VolumeCoverResult = {
              coverUrl: check.url,
              fallbackUrls: fallbacks,
              fallbackCoverUrl: fallbacks[0] || null,
              source: 'open-library-isbn',
              isExactVolume: true,
              isSeriesFallback: false,
              aiVerified: true,
              fallbackMessage: null,
              isbn: gbGlobal.isbn,
              bookTitle,
              canonicalTitle: aniMeta.canonicalTitle,
              synopsis: aniMeta.synopsis,
              seriesTitle,
              volumeNumber: requestedVol,
            };
            writeCoverCache(cacheKey, {
              coverUrl: result.coverUrl,
              fallbackUrls: fallbacks,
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
      }

      if (gbGlobal.rateLimited) break;
    }
  }

  // 5. Open Library por título + tomo
  if (!collectedIsbn) {
    const olByTitle = await searchOpenLibraryIsbnByTitle(
      seriesTitle,
      targetVol,
      allCandidates,
      signal
    );
    if (olByTitle) {
      const check = await evaluateCandidateUrl(olByTitle, 'open-library-isbn', true);
      if (check.verdict === 'exact') {
        const fallbacks = appendImageProxyFallbacks([olByTitle, aniMeta.coverUrl]).filter(
          (u) => u !== check.url
        );
        const result: VolumeCoverResult = {
          coverUrl: check.url,
          fallbackUrls: fallbacks,
          fallbackCoverUrl: fallbacks[0] || null,
          source: 'open-library-isbn',
          isExactVolume: true,
          isSeriesFallback: false,
          aiVerified: true,
          fallbackMessage: null,
          isbn: null,
          bookTitle,
          canonicalTitle: aniMeta.canonicalTitle,
          synopsis: aniMeta.synopsis,
          seriesTitle,
          volumeNumber: requestedVol,
        };
        writeCoverCache(cacheKey, {
          coverUrl: result.coverUrl,
          fallbackUrls: fallbacks,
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
  }

  // 6. Plan B servidor `/api/resolve-cover` (resuelve desde Node sin bloqueos CORS de navegador)
  const serverPlanB = await fetchServerPlanBCover(
    seriesTitle,
    requestedVol ?? targetVol,
    allCandidates,
    signal
  );
  if (serverPlanB && serverPlanB.isExactVolume && serverPlanB.coverUrl) {
    const check = await evaluateCandidateUrl(serverPlanB.coverUrl, serverPlanB.source, true);
    if (check.verdict === 'exact') {
      const fallbacks = appendImageProxyFallbacks([
        serverPlanB.coverUrl,
        ...serverPlanB.fallbackUrls,
        aniMeta.coverUrl,
      ]).filter((u) => u !== check.url);
      const result: VolumeCoverResult = {
        coverUrl: check.url,
        fallbackUrls: fallbacks,
        fallbackCoverUrl: fallbacks[0] || null,
        source: serverPlanB.source,
        isExactVolume: true,
        isSeriesFallback: false,
        aiVerified: true,
        fallbackMessage: null,
        isbn: collectedIsbn,
        bookTitle: serverPlanB.canonicalTitle || aniMeta.canonicalTitle || seriesTitle,
        canonicalTitle: serverPlanB.canonicalTitle || aniMeta.canonicalTitle,
        synopsis: serverPlanB.synopsis || aniMeta.synopsis,
        seriesTitle,
        volumeNumber: requestedVol,
      };
      writeCoverCache(cacheKey, {
        coverUrl: result.coverUrl,
        fallbackUrls: fallbacks,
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

  // 7. Plan B final de imagen: primera portada oficial de la serie (Tomo #1 / AniList / MangaDex / Jikan)
  const firstVolumeMd =
    targetVol !== 1
      ? await resolveMangaDexExactVolumeCover(allCandidates, 1, signal)
      : null;
  const mdSeriesCover =
    !firstVolumeMd && !aniMeta.coverUrl
      ? await fetchMangaDexSeriesCoverDirect(allCandidates[0] || seriesTitle, signal)
      : null;
  const jikanUrl =
    !aniMeta.coverUrl && !firstVolumeMd && !mdSeriesCover && !serverPlanB?.coverUrl
      ? await fetchJikanSeriesCover(aniMeta.canonicalTitle || seriesTitle, signal)
      : null;

  const firstCoverCandidates: Array<{ url: string; source: CoverSourceType }> = [
    ...(firstVolumeMd
      ? [{ url: firstVolumeMd.coverUrl, source: 'mangadex' as CoverSourceType }]
      : []),
    ...(aniMeta.coverUrl
      ? [{ url: aniMeta.coverUrl, source: 'anilist' as CoverSourceType }]
      : []),
    ...(serverPlanB?.coverUrl
      ? [{ url: serverPlanB.coverUrl, source: serverPlanB.source }]
      : []),
    ...(mdSeriesCover
      ? [{ url: mdSeriesCover, source: 'mangadex' as CoverSourceType }]
      : []),
    ...(aiSeriesFallbackUrl
      ? [{ url: aiSeriesFallbackUrl, source: aiSeriesFallbackSource }]
      : []),
    ...(jikanUrl ? [{ url: jikanUrl, source: 'jikan' as CoverSourceType }] : []),
  ];

  let chosenFirstCover: { url: string; resolvedUrl: string; source: CoverSourceType } | null = null;
  for (const candidate of firstCoverCandidates) {
    const check = await evaluateCandidateUrl(candidate.url, candidate.source, false);
    if (check.verdict !== 'rejected') {
      chosenFirstCover = {
        url: candidate.url,
        resolvedUrl: check.url,
        source: candidate.source,
      };
      break;
    }
  }

  if (chosenFirstCover) {
    const isFallbackNotice = requestedVol !== null && requestedVol !== 1;
    const extraFallbacks = appendImageProxyFallbacks([
      chosenFirstCover.url,
      ...firstCoverCandidates.map((c) => c.url),
      ...(serverPlanB?.fallbackUrls || []),
    ]).filter((u) => u !== chosenFirstCover!.resolvedUrl);

    const result: VolumeCoverResult = {
      coverUrl: chosenFirstCover.resolvedUrl,
      fallbackUrls: extraFallbacks,
      fallbackCoverUrl: extraFallbacks[0] || null,
      source: chosenFirstCover.source,
      isExactVolume: !isFallbackNotice,
      isSeriesFallback: isFallbackNotice,
      aiVerified: true,
      fallbackMessage: isFallbackNotice
        ? buildProfessionalFallbackMessage(requestedVol)
        : null,
      isbn: collectedIsbn,
      bookTitle: serverPlanB?.canonicalTitle || aniMeta.canonicalTitle || seriesTitle,
      canonicalTitle: serverPlanB?.canonicalTitle || aniMeta.canonicalTitle,
      synopsis: serverPlanB?.synopsis || aniMeta.synopsis,
      seriesTitle,
      volumeNumber: requestedVol,
    };

    if (!isFallbackNotice) {
      writeCoverCache(cacheKey, {
        coverUrl: result.coverUrl,
        fallbackUrls: extraFallbacks,
        source: result.source,
        isExactVolume: true,
        isSeriesFallback: false,
        isbn: result.isbn,
        bookTitle: result.bookTitle,
        canonicalTitle: result.canonicalTitle,
        timestamp: Date.now(),
      });
    }
    return result;
  }

  // 8. Plan B editorial: sin portada disponible verificada, los componentes mostrarán título limpio
  return {
    coverUrl: '',
    fallbackUrls: [],
    fallbackCoverUrl: null,
    source: 'fallback',
    isExactVolume: false,
    isSeriesFallback: false,
    aiVerified: false,
    fallbackMessage: null,
    isbn: null,
    bookTitle: seriesTitle,
    canonicalTitle: serverPlanB?.canonicalTitle || aniMeta.canonicalTitle,
    synopsis: serverPlanB?.synopsis || aniMeta.synopsis,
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

const CATALOG50_CACHE_PREFIX = 'tenkai_catalog50_cover_v2:';
const inFlightCatalogCovers = new Map<number, Promise<string>>();
const failedCatalogCovers = new Map<number, number>();
const CATALOG_FAIL_RETRY_MS = 2 * 60 * 1000; // Reintentar tras 2 minutos si hubo fallo temporal
let activeCatalogFetches = 0;
const catalogFetchQueue: Array<() => void> = [];
const MAX_CATALOG_CONCURRENCY = 4;
let inFlightCatalogBatchSync: Promise<Record<number, string>> | null = null;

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

export function getCachedCatalog50Covers(catalogIds: number[]): Record<number, string> {
  const result: Record<number, string> = {};
  for (const id of catalogIds) {
    const url = getCachedCatalogBookCover(id);
    if (url) result[id] = url;
  }
  return result;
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

function escapeGraphQlString(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ').trim();
}

/**
 * Sincroniza en lote las portadas oficiales Vol. 1 del catálogo de 50 mangas mediante:
 * 1. Plan B servidor (`/api/catalog-covers`, cacheado en Node sin 429 CORS del cliente)
 * 2. Consultas AniList GraphQL en bloques de 20 con pausa anti-429
 * 3. Plan B por ítem vía MangaDex -> Jikan para garantizar 50/50 incluso sin backend o con throttling
 */
export async function syncCatalog50Covers(
  items: CatalogCoverRequest[],
  onCoverLoaded: (catalogId: number, coverUrl: string) => void,
  signal?: AbortSignal
): Promise<Record<number, string>> {
  const resolved: Record<number, string> = {};
  const missing: CatalogCoverRequest[] = [];

  for (const item of items) {
    const cached = getCachedCatalogBookCover(item.id);
    if (cached) {
      resolved[item.id] = cached;
    } else {
      missing.push(item);
    }
  }

  if (missing.length === 0) return resolved;

  if (!inFlightCatalogBatchSync) {
    inFlightCatalogBatchSync = (async () => {
      const batchResolved: Record<number, string> = {};

      // 1) Plan B servidor: un solo endpoint caliente que evita límites CORS/429 por IP del usuario
      const serverPayload = await fetchServerCatalogCoversOnce(signal);
      const stillMissingAfterServer: CatalogCoverRequest[] = [];

      for (const item of missing) {
        const hit = serverPayload?.catalogCovers?.[item.id];
        if (hit && !hit.startsWith('data:')) {
          writeCatalogBookCache(item.id, hit);
          batchResolved[item.id] = hit;
          onCoverLoaded(item.id, hit);
        } else {
          stillMissingAfterServer.push(item);
        }
      }

      if (stillMissingAfterServer.length === 0 || signal?.aborted) {
        return batchResolved;
      }

      // 2) Consulta directa en bloques de 10 a AniList con pausa anti-429
      const CHUNK_SIZE = 10;
      const stillMissingAfterAniList: CatalogCoverRequest[] = [];

      for (let i = 0; i < stillMissingAfterServer.length; i += CHUNK_SIZE) {
        if (signal?.aborted) break;
        if (i > 0) {
          await sleep(1150, signal).catch(() => undefined);
        }
        const chunk = stillMissingAfterServer.slice(i, i + CHUNK_SIZE);
        const fields = chunk
          .map((item, idx) => {
            const cleanSearch = escapeGraphQlString(
              item.title.replace(/\s*\([^)]*\)/g, '').replace(/×/g, 'x').trim()
            );
            return `m${idx}: Media(search: "${cleanSearch}", type: MANGA, sort: [SEARCH_MATCH, POPULARITY_DESC]) { coverImage { extraLarge large } }`;
          })
          .join(' ');

        const json = await fetchAniListGraphQL<{
          data?: Record<string, { coverImage?: { extraLarge?: string; large?: string } } | null>;
        }>(`query { ${fields} }`, undefined, signal, 6500);

        const data = json?.data || {};
        chunk.forEach((item, idx) => {
          const entry = data[`m${idx}`];
          const url = entry?.coverImage?.extraLarge || entry?.coverImage?.large || '';
          if (url && !url.startsWith('data:')) {
            writeCatalogBookCache(item.id, url);
            batchResolved[item.id] = url;
            onCoverLoaded(item.id, url);
          } else {
            stillMissingAfterAniList.push(item);
          }
        });
      }

      // 3) Plan B cliente para cualquier faltante (MangaDex serie -> Jikan)
      for (const item of stillMissingAfterAniList) {
        if (signal?.aborted) break;
        const primaryTitle = item.title.replace(/\s*\([^)]*\)/g, '').trim();
        const mdCover = await fetchMangaDexSeriesCoverDirect(primaryTitle, signal);
        if (mdCover) {
          writeCatalogBookCache(item.id, mdCover);
          batchResolved[item.id] = mdCover;
          onCoverLoaded(item.id, mdCover);
          continue;
        }
        await sleep(360, signal).catch(() => undefined);
        if (signal?.aborted) break;
        const jikanCover = await fetchJikanSeriesCover(primaryTitle, signal);
        if (jikanCover) {
          writeCatalogBookCache(item.id, jikanCover);
          batchResolved[item.id] = jikanCover;
          onCoverLoaded(item.id, jikanCover);
        }
      }

      return batchResolved;
    })().finally(() => {
      inFlightCatalogBatchSync = null;
    });
  }

  const batchHits = await inFlightCatalogBatchSync;
  return { ...resolved, ...batchHits };
}

/**
 * Carga la portada del Tomo 1 para cada manga de MANGA_CATALOG usando primero el lote
 * sincronizado de AniList y como respaldo Google Books API / fetchVolumeCover.
 */
export async function fetchCatalogBookCover(
  item: CatalogCoverRequest,
  signal?: AbortSignal
): Promise<string> {
  const cached = getCachedCatalogBookCover(item.id);
  if (cached) return cached;

  if (inFlightCatalogBatchSync) {
    try {
      await inFlightCatalogBatchSync;
      const afterBatch = getCachedCatalogBookCover(item.id);
      if (afterBatch) return afterBatch;
    } catch {
      // Continuar con búsqueda individual
    }
  }

  const failedAt = failedCatalogCovers.get(item.id);
  if (failedAt && Date.now() - failedAt < CATALOG_FAIL_RETRY_MS) {
    return '';
  }

  const existing = inFlightCatalogCovers.get(item.id);
  if (existing) return existing;

  const promise = runWithCatalogQueue(async () => {
    const primaryTitle = item.title.replace(/\s*\([^)]*\)/g, '').trim();
    const altMatch = item.title.match(/\(([^)]+)\)/);
    const alternates = altMatch?.[1] ? [altMatch[1].trim()] : [];

    // 1. Respaldo rápido vía AniList / MangaDex / Jikan / Open Library con validación HEAD
    try {
      const fallbackResult = await fetchVolumeCover(primaryTitle, 1, {
        signal,
        alternateTitles: alternates,
        skipAiVerification: true,
      });
      if (fallbackResult.coverUrl && !fallbackResult.coverUrl.startsWith('data:')) {
        writeCatalogBookCache(item.id, fallbackResult.coverUrl);
        return fallbackResult.coverUrl;
      }
    } catch (err) {
      if (isExternalAbort(err, signal)) throw err;
    }

    // 2. Respaldo adicional con Google Books API validado
    if (!isGoogleBooksRateLimited()) {
      try {
        const gbUrl = buildGoogleBooksVolumesUrl({
          q: item.googleBooksQuery,
          maxResults: '5',
        });
        const res = await fetchWithTimeoutAndSignal(gbUrl, {}, signal);

        if (res.status === 429 || res.status === 403) {
          markGoogleBooksRateLimited();
        } else if (res.ok) {
          const json = (await res.json()) as { items?: Array<any> };
          const items = json?.items || [];
          const primaryPart = item.title.replace(/\([^)]*\)/g, '').replace(/×/g, 'x');
          const altPart = altMatch?.[1] || '';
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
              const hasWordMatch =
                (primaryWords.length === 0 && altWords.length === 0) || hasPrimary || hasAlt;
              return hasWordMatch && !EXCLUDED_BUNDLE_REGEX.test(text);
            }) || items.find((entry) => Boolean(entry?.volumeInfo?.imageLinks));

          if (bestMatch) {
            const { zoom2, standard } = extractCleanGoogleUrls(bestMatch);
            for (const candidate of [zoom2, standard].filter((u): u is string => Boolean(u))) {
              const check = await validateCoverImage(candidate, {
                seriesTitle: primaryTitle,
                requestedVolume: 1,
                signal,
              });
              if (check.isValid) {
                writeCatalogBookCache(item.id, candidate);
                return candidate;
              }
            }
          }
        }
      } catch (err) {
        if (isExternalAbort(err, signal)) throw err;
      }
    }

    if (!signal?.aborted) {
      failedCatalogCovers.set(item.id, Date.now());
    }
    return '';
  }).finally(() => {
    inFlightCatalogCovers.delete(item.id);
  });

  inFlightCatalogCovers.set(item.id, promise);
  return promise;
}

