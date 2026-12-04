const TRANSLATION_CACHE_PREFIX = 'tenkai_es_syn_v1:';
const inFlightTranslations = new Map<string, Promise<string>>();

const ENGLISH_STOPWORDS = new Set([
  'the',
  'and',
  'that',
  'this',
  'with',
  'from',
  'into',
  'after',
  'before',
  'when',
  'where',
  'while',
  'who',
  'whom',
  'whose',
  'which',
  'his',
  'her',
  'their',
  'they',
  'them',
  'he',
  'she',
  'him',
  'have',
  'has',
  'had',
  'are',
  'was',
  'were',
  'been',
  'being',
  'will',
  'would',
  'could',
  'should',
  'must',
  'only',
  'also',
  'however',
  'story',
  'world',
  'young',
  'high',
  'school',
  'student',
  'life',
  'becomes',
  'become',
  'finds',
  'find',
  'follows',
  'years',
  'afterwards',
  'boy',
  'girl',
  'man',
  'woman',
  'people',
  'against',
  'between',
  'through',
  'during',
  'without',
  'about',
  'because',
  'one',
  'two',
  'three',
  'first',
  'new',
]);

const SPANISH_MARKERS = new Set([
  'el',
  'la',
  'los',
  'las',
  'un',
  'una',
  'unos',
  'unas',
  'del',
  'al',
  'con',
  'para',
  'por',
  'pero',
  'sobre',
  'entre',
  'tras',
  'hacia',
  'desde',
  'hasta',
  'aunque',
  'cuando',
  'donde',
  'quien',
  'cuyo',
  'cuya',
  'historia',
  'mundo',
  'joven',
  'vida',
  'escuela',
  'instituto',
  'después',
  'durante',
  'mientras',
  'porque',
  'también',
  'además',
  'sin',
  'embargo',
  'años',
  'tomo',
  'manga',
]);

function simpleHash(raw: string): string {
  let h = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Detecta si un texto (por ejemplo, una sinopsis obtenida de AniList, Jikan o Google Books)
 * está escrito en inglés y requiere traducción al español.
 */
export function isLikelyEnglishText(raw: string | null | undefined): boolean {
  const text = (raw || '').trim();
  if (!text || text.length < 18) return false;

  // Si contiene caracteres propios del español (ñ, áéíóú, ¿, ¡), normalmente ya está en español
  if (/[ñáéíóúü¿¡]/i.test(text)) {
    const spanishAccentedHits = (text.match(/[ñáéíóúü¿¡]/gi) || []).length;
    if (spanishAccentedHits >= 2) return false;
  }

  const words = text
    .toLowerCase()
    .replace(/[^a-zñáéíóúü\s]/gi, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length < 5) return false;

  let enHits = 0;
  let esHits = 0;
  for (const w of words) {
    if (ENGLISH_STOPWORDS.has(w)) enHits += 1;
    if (SPANISH_MARKERS.has(w)) esHits += 1;
  }

  return enHits >= 3 && enHits > esHits * 1.3;
}

function readTranslationCache(text: string): string | null {
  try {
    const key = `${TRANSLATION_CACHE_PREFIX}${simpleHash(text)}`;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeTranslationCache(original: string, translated: string): void {
  try {
    const key = `${TRANSLATION_CACHE_PREFIX}${simpleHash(original)}`;
    localStorage.setItem(key, translated);
  } catch {
    // Ignorar errores de almacenamiento
  }
}

/**
 * Traduce cualquier descripción o sinopsis al español usando el endpoint del servidor
 * (`/api/translate-es`) y respaldo automático si la vista corre sin servidor backend.
 */
export async function translateSynopsisToSpanish(
  rawText: string,
  signal?: AbortSignal
): Promise<string> {
  const clean = (rawText || '').replace(/\s+/g, ' ').trim();
  if (!clean || !isLikelyEnglishText(clean)) {
    return clean;
  }

  const cached = readTranslationCache(clean);
  if (cached && !isLikelyEnglishText(cached)) {
    return cached;
  }

  const cacheKey = simpleHash(clean);
  const existing = inFlightTranslations.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<string> => {
    try {
      const serverRes = await fetch('/api/translate-es', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: clean }),
        signal,
      });

      if (serverRes.ok) {
        const payload = (await serverRes.json()) as { translatedText?: string };
        const translated = payload?.translatedText?.trim();
        if (translated && !isLikelyEnglishText(translated)) {
          writeTranslationCache(clean, translated);
          return translated;
        }
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw err;
      }
    }

    // Respaldo directo para despliegues estáticos
    try {
      const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=es&dt=t&q=${encodeURIComponent(
        clean.slice(0, 1500)
      )}`;
      const res = await fetch(gtxUrl, { signal });
      if (res.ok) {
        const json = (await res.json()) as [Array<[string, string]>];
        const joined = Array.isArray(json?.[0])
          ? json[0].map((seg) => seg?.[0] || '').join('').trim()
          : '';
        if (joined && !isLikelyEnglishText(joined)) {
          writeTranslationCache(clean, joined);
          return joined;
        }
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw err;
      }
    }

    return clean;
  })().finally(() => {
    inFlightTranslations.delete(cacheKey);
  });

  inFlightTranslations.set(cacheKey, task);
  return task;
}
