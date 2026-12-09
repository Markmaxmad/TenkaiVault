import fs from 'fs';
import fsPromises from 'fs/promises';
import path from 'path';
import axios from 'axios';

export interface ResolvedIsbn13Result {
  isbn13: string | null;
  source: 'input' | 'cache' | 'registry' | 'google-books' | 'open-library' | 'none';
  matchedTitle: string | null;
}

interface IsbnCacheBucket {
  isbn13: string;
  matchedTitle: string | null;
  source: 'google-books' | 'open-library' | 'registry';
  expiresAt: number;
}

const ISBN_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 días
const MAX_ISBN_CACHE_ENTRIES = 2000;
const DISK_CACHE_DIR = path.resolve(process.cwd(), 'data');
const ISBN_DISK_CACHE_FILE = path.join(DISK_CACHE_DIR, 'isbn13-cache.json');

const ISBN_MEMORY_CACHE = new Map<string, IsbnCacheBucket>();
const IN_FLIGHT_ISBN = new Map<string, Promise<ResolvedIsbn13Result>>();

let diskHydrated = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushChain: Promise<void> = Promise.resolve();

/**
 * Registro opcional para fijar ISBN-13 verificados manualmente por serie y tomo.
 * Clave: `${slugTitulo}::${tomo}` -> ISBN-13 de 13 dígitos.
 */
export const VERIFIED_VOLUME_ISBN13_REGISTRY: Record<string, string> = {};

function normalizeKeyText(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/×/g, 'x')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeSlug(raw: string): string {
  return normalizeKeyText(raw).replace(/\s+/g, '-');
}

export function isValidIsbn13(raw: string): boolean {
  const digits = (raw || '').replace(/[^0-9]/g, '');
  if (!/^(978|979)\d{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const num = Number(digits[i]);
    sum += i % 2 === 0 ? num : num * 3;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return checkDigit === Number(digits[12]);
}

export function isbn10ToIsbn13(raw10: string): string | null {
  const clean = (raw10 || '').replace(/[^0-9Xx]/g, '').toUpperCase();
  if (!/^\d{9}[\dX]$/.test(clean)) return null;

  let sum10 = 0;
  for (let i = 0; i < 9; i += 1) {
    sum10 += Number(clean[i]) * (10 - i);
  }
  const last10 = clean[9] === 'X' ? 10 : Number(clean[9]);
  if ((sum10 + last10) % 11 !== 0) return null;

  const base12 = `978${clean.slice(0, 9)}`;
  let sum13 = 0;
  for (let i = 0; i < 12; i += 1) {
    const num = Number(base12[i]);
    sum13 += i % 2 === 0 ? num : num * 3;
  }
  const checkDigit = (10 - (sum13 % 10)) % 10;
  return `${base12}${checkDigit}`;
}

export function normalizeToIsbn13(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw.replace(/[^0-9Xx]/g, '').toUpperCase();
  if (!clean) return null;
  if (clean.length === 13 && isValidIsbn13(clean)) {
    return clean;
  }
  if (clean.length === 10) {
    return isbn10ToIsbn13(clean);
  }
  return null;
}

function hydrateIsbnDiskCacheOnce(): void {
  if (diskHydrated) return;
  diskHydrated = true;
  try {
    if (!fs.existsSync(ISBN_DISK_CACHE_FILE)) return;
    const raw = fs.readFileSync(ISBN_DISK_CACHE_FILE, 'utf8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw) as { entries?: Record<string, IsbnCacheBucket> };
    const entries = parsed?.entries;
    if (!entries || typeof entries !== 'object') return;
    for (const [k, v] of Object.entries(entries)) {
      if (v && typeof v.isbn13 === 'string' && isValidIsbn13(v.isbn13) && typeof v.expiresAt === 'number') {
        ISBN_MEMORY_CACHE.set(k, v);
      }
    }
  } catch {
    // Continuar con caché limpia si no existe archivo previo
  }
}

async function flushIsbnDiskCacheNow(): Promise<void> {
  try {
    await fsPromises.mkdir(DISK_CACHE_DIR, { recursive: true });
    const entries: Record<string, IsbnCacheBucket> = {};
    for (const [k, v] of ISBN_MEMORY_CACHE.entries()) {
      entries[k] = v;
    }
    const tmpPath = `${ISBN_DISK_CACHE_FILE}.tmp`;
    await fsPromises.writeFile(tmpPath, JSON.stringify({ version: 1, entries }), 'utf8');
    await fsPromises.rename(tmpPath, ISBN_DISK_CACHE_FILE);
  } catch {
    // Ignorar errores de disco no críticos
  }
}

function writeIsbnCache(key: string, bucket: IsbnCacheBucket): void {
  hydrateIsbnDiskCacheOnce();
  if (ISBN_MEMORY_CACHE.has(key)) {
    ISBN_MEMORY_CACHE.delete(key);
  } else if (ISBN_MEMORY_CACHE.size >= MAX_ISBN_CACHE_ENTRIES) {
    const oldest = ISBN_MEMORY_CACHE.keys().next().value;
    if (oldest) ISBN_MEMORY_CACHE.delete(oldest);
  }
  ISBN_MEMORY_CACHE.set(key, bucket);

  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushChain = flushChain.then(() => flushIsbnDiskCacheNow());
    }, 150);
  }
}

const EXCLUDED_EDITION_REGEX =
  /\b(?:box\s*set|cofre|coffret|estuche|omnibus|2\s*in\s*1|3\s*in\s*1|2\s*en\s*1|3\s*en\s*1|guide|artbook|coloring|novel)\b/i;

function scoreVolumeMatch(
  rawTitle: string,
  rawCategories: string[],
  seriesTitle: string,
  targetVolume: number
): number {
  const normCombined = normalizeKeyText(rawTitle);
  const normSeries = normalizeKeyText(seriesTitle);
  if (!normCombined || !normSeries) return -1;
  if (EXCLUDED_EDITION_REGEX.test(rawTitle)) return -1;

  const seriesWords = normSeries.split(' ').filter((w) => w.length >= 2);
  if (seriesWords.length === 0) return -1;
  if (!seriesWords.every((w) => normCombined.includes(w))) return -1;

  // Comprobar coincidencia exacta de volumen sin confundir años (2024, etc.)
  const strippedSeries = seriesWords.reduce(
    (acc, w) => acc.replace(new RegExp(`\\b${w}\\b`, 'gi'), ' '),
    normalizeKeyText(rawTitle.replace(/\b(?:19|20)\d{2}\b/g, ' '))
  );

  const volRegex = new RegExp(`\\b0*${targetVolume}\\b`);
  if (!volRegex.test(strippedSeries)) return -1;

  let score = 50;
  const catText = normalizeKeyText(rawCategories.join(' '));
  if (catText.includes('comics') || catText.includes('manga') || catText.includes('graphic')) {
    score += 25;
  }
  if (/\b(?:vol\.?|tomo|n\.º|n°|#)\s*0*\d+/i.test(rawTitle)) {
    score += 15;
  }
  return score;
}

async function lookupGoogleBooksIsbn13(
  seriesTitle: string,
  volume: number,
  editorial?: string
): Promise<{ isbn13: string; matchedTitle: string } | null> {
  const cleanTitle = seriesTitle.replace(/\([^)]*\)/g, ' ').replace(/×/g, 'x').trim();
  if (!cleanTitle) return null;

  const apiKey = process.env.GOOGLE_BOOKS_API_KEY?.trim();
  const queries = [
    `intitle:"${cleanTitle}" "${volume}" manga${editorial ? ` ${editorial}` : ''}`,
    `"${cleanTitle}" "Vol. ${volume}" manga`,
  ];

  for (const q of queries) {
    try {
      const params: Record<string, string> = {
        q,
        maxResults: '10',
        printType: 'books',
      };
      if (apiKey && !apiKey.startsWith('MY_')) {
        params.key = apiKey;
      }

      const res = await axios.get('https://www.googleapis.com/books/v1/volumes', {
        params,
        timeout: 4500,
      });

      const items = Array.isArray(res.data?.items) ? res.data.items : [];
      let best: { score: number; isbn13: string; matchedTitle: string } | null = null;

      for (const item of items) {
        const info = item?.volumeInfo;
        if (!info) continue;
        const fullTitle = `${info.title || ''} ${info.subtitle || ''}`.trim();
        const categories = Array.isArray(info.categories) ? info.categories : [];
        const matchScore = scoreVolumeMatch(fullTitle, categories, cleanTitle, volume);
        if (matchScore < 0) continue;

        const ids = Array.isArray(info.industryIdentifiers) ? info.industryIdentifiers : [];
        const raw13 = ids.find((x: any) => x?.type === 'ISBN_13')?.identifier;
        const raw10 = ids.find((x: any) => x?.type === 'ISBN_10')?.identifier;
        const isbn13 = normalizeToIsbn13(raw13) || normalizeToIsbn13(raw10);
        if (!isbn13) continue;

        let langBonus = 0;
        if (info.language === 'es') langBonus = 30;
        else if (info.language === 'en') langBonus = 15;

        const totalScore = matchScore + langBonus;
        if (!best || totalScore > best.score) {
          best = { score: totalScore, isbn13, matchedTitle: fullTitle };
        }
      }

      if (best) {
        return { isbn13: best.isbn13, matchedTitle: best.matchedTitle };
      }
    } catch {
      // Continuar con la siguiente consulta o fuente
    }
  }

  return null;
}

async function lookupOpenLibraryIsbn13(
  seriesTitle: string,
  volume: number
): Promise<{ isbn13: string; matchedTitle: string } | null> {
  const cleanTitle = seriesTitle.replace(/\([^)]*\)/g, ' ').replace(/×/g, 'x').trim();
  if (!cleanTitle) return null;

  try {
    const res = await axios.get('https://openlibrary.org/search.json', {
      params: {
        title: `${cleanTitle} ${volume}`,
        limit: 8,
        fields: 'title,isbn,language',
      },
      timeout: 4500,
      headers: {
        'User-Agent': 'TenkaiVault/1.0',
      },
    });

    const docs = Array.isArray(res.data?.docs) ? res.data.docs : [];
    for (const doc of docs) {
      const title = typeof doc?.title === 'string' ? doc.title : '';
      const score = scoreVolumeMatch(title, [], cleanTitle, volume);
      if (score < 0) continue;

      const isbnList: string[] = Array.isArray(doc?.isbn) ? doc.isbn : [];
      const exact13 = isbnList.map((c) => normalizeToIsbn13(c)).find((c): c is string => Boolean(c));
      if (exact13) {
        return { isbn13: exact13, matchedTitle: title };
      }
    }
  } catch {
    // Open Library es respaldo opcional
  }

  return null;
}

/**
 * Resuelve y valida el ISBN-13 exacto para cualquier manga y tomo.
 */
export async function resolveMangaIsbn13(options: {
  isbn?: unknown;
  seriesTitle: string;
  volume: number | null;
  editorial?: string | null;
}): Promise<ResolvedIsbn13Result> {
  const direct = normalizeToIsbn13(options.isbn);
  if (direct) {
    return {
      isbn13: direct,
      source: 'input',
      matchedTitle: options.seriesTitle || null,
    };
  }

  const cleanTitle = (options.seriesTitle || '').trim();
  const targetVolume =
    typeof options.volume === 'number' && Number.isFinite(options.volume) && options.volume >= 0
      ? Math.floor(options.volume)
      : 1;

  if (!cleanTitle) {
    return { isbn13: null, source: 'none', matchedTitle: null };
  }

  const slug = normalizeSlug(cleanTitle);
  const registryKey = `${slug}::${targetVolume}`;
  const registryHit = normalizeToIsbn13(VERIFIED_VOLUME_ISBN13_REGISTRY[registryKey]);
  if (registryHit) {
    return {
      isbn13: registryHit,
      source: 'registry',
      matchedTitle: cleanTitle,
    };
  }

  hydrateIsbnDiskCacheOnce();
  const cacheKey = `${slug}::vol-${targetVolume}`;
  const cached = ISBN_MEMORY_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      isbn13: cached.isbn13,
      source: 'cache',
      matchedTitle: cached.matchedTitle,
    };
  }

  const inFlight = IN_FLIGHT_ISBN.get(cacheKey);
  if (inFlight) return inFlight;

  const job = (async (): Promise<ResolvedIsbn13Result> => {
    const gb = await lookupGoogleBooksIsbn13(
      cleanTitle,
      targetVolume,
      options.editorial || undefined
    );
    if (gb) {
      writeIsbnCache(cacheKey, {
        isbn13: gb.isbn13,
        matchedTitle: gb.matchedTitle,
        source: 'google-books',
        expiresAt: Date.now() + ISBN_CACHE_TTL_MS,
      });
      return {
        isbn13: gb.isbn13,
        source: 'google-books',
        matchedTitle: gb.matchedTitle,
      };
    }

    const ol = await lookupOpenLibraryIsbn13(cleanTitle, targetVolume);
    if (ol) {
      writeIsbnCache(cacheKey, {
        isbn13: ol.isbn13,
        matchedTitle: ol.matchedTitle,
        source: 'open-library',
        expiresAt: Date.now() + ISBN_CACHE_TTL_MS,
      });
      return {
        isbn13: ol.isbn13,
        source: 'open-library',
        matchedTitle: ol.matchedTitle,
      };
    }

    return { isbn13: null, source: 'none', matchedTitle: null };
  })().finally(() => {
    IN_FLIGHT_ISBN.delete(cacheKey);
  });

  IN_FLIGHT_ISBN.set(cacheKey, job);
  return job;
}
