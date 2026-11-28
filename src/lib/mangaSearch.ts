import { SERIES_ALIASES, SERIES_METADATA } from '../data/mangas.js';
import { MangaItem, SeriesMetadata } from '../types/manga';

const STOPWORDS = new Set([
  'el',
  'la',
  'los',
  'las',
  'de',
  'del',
  'en',
  'y',
  'o',
  'no',
  'a',
  'un',
  'una',
  'manga',
  'tomo',
  'vol',
  'volumen',
  'edicion',
]);

/**
 * Normaliza cadenas eliminando tildes, signos de puntuación, mayúsculas y espacios repetidos.
 */
export function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[!¡?¿.,:;'"()\-_/\\[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compacta vocales dobles romanizadas (ej. "haikyuu" -> "haikyu") para tolerar
 * variantes ortográficas japonesas habituales sin duplicar entradas.
 */
function foldRomajiVowels(normalized: string): string {
  return normalized.replace(/([aeiou])\1+/g, '$1');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

export interface ParsedQuery {
  rawQuery: string;
  normalizedFull: string;
  seriesQuery: string;
  requestedVolume: number | null;
}

/**
 * Separa el nombre de la serie de un número de tomo opcional
 * (ej. "Naruto vol. 5", "Haikyuu tomo 1", "Blue Lock 12").
 */
export function parseSearchQuery(rawQuery: string): ParsedQuery {
  const trimmed = rawQuery.trim();
  let working = trimmed;
  let requestedVolume: number | null = null;

  const explicitVol = working.match(
    /(?:\b(?:vol(?:umen)?|tomo|t\.?|n[úu]m(?:ero)?)\s*\.?\s*#?|#)\s*(\d{1,3})\b/i
  );
  if (explicitVol) {
    requestedVolume = Number(explicitVol[1]);
    working = working.replace(explicitVol[0], ' ');
  } else {
    const trailingNum = working.match(/\b(\d{1,3})\s*$/);
    if (trailingNum && working.replace(trailingNum[0], '').trim().length >= 2) {
      requestedVolume = Number(trailingNum[1]);
      working = working.replace(trailingNum[0], ' ');
    }
  }

  const seriesQuery = normalizeText(
    working.replace(/\b(manga|comic|precio|comprar|edicion)\b/gi, ' ')
  );

  return {
    rawQuery: trimmed,
    normalizedFull: normalizeText(trimmed),
    seriesQuery: seriesQuery || normalizeText(trimmed),
    requestedVolume,
  };
}

export interface SeriesEditionGroup {
  editionName: string;
  editorial: string;
  format: string;
  items: MangaItem[];
}

export interface SeriesGroup {
  seriesId: string;
  seriesTitle: string;
  japaneseTitle: string;
  author: string;
  genre: string;
  subgenre: string;
  malId: number;
  cover: string;
  popularity: number;
  releaseYear: number | null;
  aliases: string[];
  items: MangaItem[];
  editions: SeriesEditionGroup[];
  availableVolumes: number[];
}

export interface MatchedSeriesResult {
  series: SeriesGroup;
  score: number;
  matchType: 'exact' | 'alias' | 'prefix' | 'partial' | 'fuzzy';
  matchedAlias: string | null;
}

export interface SearchSuggestion {
  seriesId: string;
  seriesTitle: string;
  cover: string;
  malId: number;
  genre: string;
  subgenre: string;
  author: string;
  releaseYear: number | null;
  editionCount: number;
  volumeCount: number;
  resultCount: number;
  matchedAlias: string | null;
  matchType: MatchedSeriesResult['matchType'];
}

export interface CatalogSearchOutcome {
  status: 'empty' | 'exact_series' | 'ambiguous' | 'no_match';
  parsed: ParsedQuery;
  matches: MatchedSeriesResult[];
  suggestions: SearchSuggestion[];
}

const ALIAS_DICT = SERIES_ALIASES as Record<string, string[]>;
const METADATA_DICT = SERIES_METADATA as Record<string, SeriesMetadata>;

/**
 * Agrupa los tomos y ediciones del catálogo por `seriesId`.
 */
export function groupCatalogBySeries(catalog: MangaItem[]): SeriesGroup[] {
  const map = new Map<string, MangaItem[]>();
  for (const item of catalog) {
    const key = item.seriesId || item.id;
    const bucket = map.get(key);
    if (bucket) {
      bucket.push(item);
    } else {
      map.set(key, [item]);
    }
  }

  const groups: SeriesGroup[] = [];
  for (const [seriesId, items] of map.entries()) {
    const sortedItems = [...items].sort((a, b) => a.volumeNumber - b.volumeNumber);
    const primary = sortedItems[0];

    const editionMap = new Map<string, MangaItem[]>();
    const volSet = new Set<number>();

    for (const item of sortedItems) {
      volSet.add(item.volumeNumber);
      const edKey = item.editionName || item.format;
      const list = editionMap.get(edKey);
      if (list) list.push(item);
      else editionMap.set(edKey, [item]);
    }

    const editions: SeriesEditionGroup[] = Array.from(editionMap.entries()).map(
      ([editionName, edItems]) => ({
        editionName,
        editorial: edItems[0].editorial,
        format: edItems[0].format,
        items: edItems.sort((a, b) => a.volumeNumber - b.volumeNumber),
      })
    );

    const aliases = ALIAS_DICT[seriesId] || [primary.seriesTitle || primary.title];
    const meta = METADATA_DICT[seriesId];

    groups.push({
      seriesId,
      seriesTitle: primary.seriesTitle || primary.title,
      japaneseTitle: primary.japaneseTitle,
      author: primary.author,
      genre: primary.genre,
      subgenre: primary.subgenre,
      malId: primary.malId,
      cover: sortedItems.find((i) => i.cover)?.cover || primary.cover,
      popularity: Math.max(...sortedItems.map((i) => i.popularity)),
      releaseYear: meta?.releaseYear ?? null,
      aliases,
      items: sortedItems,
      editions,
      availableVolumes: Array.from(volSet).sort((a, b) => a - b),
    });
  }

  return groups.sort((a, b) => b.popularity - a.popularity);
}

function scoreSeriesMatch(
  series: SeriesGroup,
  seriesQuery: string
): Omit<MatchedSeriesResult, 'series'> | null {
  if (!seriesQuery) return null;

  const queryFolded = foldRomajiVowels(seriesQuery);
  const queryWords = seriesQuery
    .split(' ')
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));

  const canonicalNorm = normalizeText(series.seriesTitle);
  const canonicalFolded = foldRomajiVowels(canonicalNorm);
  const queryNoSpaces = queryFolded.replace(/\s+/g, '');

  // 1. Coincidencia exacta con título canónico
  if (
    canonicalNorm === seriesQuery ||
    canonicalFolded === queryFolded ||
    canonicalFolded.replace(/\s+/g, '') === queryNoSpaces
  ) {
    return { score: 1000, matchType: 'exact', matchedAlias: null };
  }

  // 2. Coincidencia exacta con algún alias registrado (ej. "Haikyuu" -> "Haikyu!!", "hunterxhunter" -> "Hunter x Hunter")
  for (const alias of series.aliases) {
    const aliasNorm = normalizeText(alias);
    const aliasFolded = foldRomajiVowels(aliasNorm);
    if (
      aliasNorm === seriesQuery ||
      aliasFolded === queryFolded ||
      aliasFolded.replace(/\s+/g, '') === queryNoSpaces
    ) {
      return {
        score: 980,
        matchType: 'alias',
        matchedAlias: aliasNorm !== canonicalNorm ? alias : null,
      };
    }
  }

  // 3. Coincidencia por prefijo (mientras escribe: "haik", "naru", "slam")
  if (canonicalNorm.startsWith(seriesQuery) || canonicalFolded.startsWith(queryFolded)) {
    return { score: 780, matchType: 'prefix', matchedAlias: null };
  }
  for (const alias of series.aliases) {
    const aliasNorm = normalizeText(alias);
    const aliasFolded = foldRomajiVowels(aliasNorm);
    if (aliasNorm.startsWith(seriesQuery) || aliasFolded.startsWith(queryFolded)) {
      return {
        score: 740,
        matchType: 'prefix',
        matchedAlias: aliasNorm !== canonicalNorm ? alias : null,
      };
    }
  }

  // 4. Coincidencia de palabras significativas dentro del título o alias
  const titleAndAliasNorms = [canonicalNorm, ...series.aliases.map(normalizeText)];
  if (queryWords.length > 0) {
    for (const candidate of titleAndAliasNorms) {
      const candidateWords = candidate.split(' ');
      const allWordsMatch = queryWords.every((qw) =>
        candidateWords.some(
          (cw) =>
            cw === qw ||
            foldRomajiVowels(cw) === foldRomajiVowels(qw) ||
            (qw.length >= 3 && cw.startsWith(qw))
        )
      );
      if (allWordsMatch) {
        return {
          score: 560,
          matchType: 'partial',
          matchedAlias: candidate !== canonicalNorm ? series.aliases.find((a) => normalizeText(a) === candidate) || null : null,
        };
      }
    }
  }

  // 5. Coincidencia por subgénero, género, autor, editorial o formato/pack (ej. "voleibol", "deportes", "box set", "kanzenban")
  const editionTokens = series.editions
    .map((ed) => {
      const lowerEd = `${ed.editionName} ${ed.format}`.toLowerCase();
      const isSpecialPack =
        lowerEd.includes('3 en 1') ||
        lowerEd.includes('2 en 1') ||
        lowerEd.includes('kanzenban') ||
        lowerEd.includes('maximum') ||
        lowerEd.includes('remix') ||
        lowerEd.includes('cartone') ||
        lowerEd.includes('cartoné');
      return `${ed.editionName} ${ed.editorial} ${ed.format} ${isSpecialPack ? 'box set pack especial' : ''}`;
    })
    .join(' ');

  const metaNorm = normalizeText(
    `${series.author} ${series.subgenre} ${series.genre} ${series.genre === 'Deportes' ? 'sports spokon' : ''} ${editionTokens}`
  );
  if (
    seriesQuery.length >= 3 &&
    (metaNorm.includes(seriesQuery) ||
      (queryWords.length > 0 && queryWords.every((w) => w.length >= 3 && metaNorm.includes(w))))
  ) {
    return { score: 340, matchType: 'partial', matchedAlias: null };
  }

  // 6. Tolerancia a errores tipográficos tanto en una palabra ("nauto", "hikyu") como en varias ("slma dunk", "blue lok")
  if (seriesQuery.length >= 4) {
    const candidateTokens = titleAndAliasNorms.flatMap((t) =>
      [t, ...t.split(' ')].filter((w) => w.length >= 3)
    );

    if (!seriesQuery.includes(' ')) {
      for (const token of candidateTokens) {
        const dist = levenshtein(queryFolded, foldRomajiVowels(token));
        const maxAllowed = token.length >= 7 ? 2 : 1;
        if (dist <= maxAllowed) {
          return { score: 240 - dist * 20, matchType: 'fuzzy', matchedAlias: null };
        }
      }
    } else if (queryWords.length >= 2) {
      for (const candidate of titleAndAliasNorms) {
        const candidateWords = candidate.split(' ').filter((w) => w.length >= 2);
        if (candidateWords.length === 0) continue;

        let matchedCount = 0;
        let totalDistance = 0;

        for (const qw of queryWords) {
          const qwFolded = foldRomajiVowels(qw);
          let bestDist = Infinity;
          for (const cw of candidateWords) {
            const cwFolded = foldRomajiVowels(cw);
            if (cwFolded === qwFolded || (qwFolded.length >= 3 && cwFolded.startsWith(qwFolded))) {
              bestDist = 0;
              break;
            }
            const d = levenshtein(qwFolded, cwFolded);
            if (d < bestDist) bestDist = d;
          }
          const maxAllowed = qw.length >= 7 ? 2 : 1;
          if (bestDist <= maxAllowed) {
            matchedCount += 1;
            totalDistance += bestDist;
          }
        }

        if (matchedCount === queryWords.length) {
          return {
            score: 420 - totalDistance * 30,
            matchType: 'fuzzy',
            matchedAlias:
              candidate !== canonicalNorm
                ? series.aliases.find((a) => normalizeText(a) === candidate) || null
                : null,
          };
        }
      }
    }
  }

  return null;
}

/**
 * Ejecuta una búsqueda normalizada y jerárquica sobre el catálogo local.
 */
export function searchMangaCatalog(
  rawQuery: string,
  catalog: MangaItem[]
): CatalogSearchOutcome {
  const parsed = parseSearchQuery(rawQuery);
  const groups = groupCatalogBySeries(catalog);

  if (!parsed.normalizedFull) {
    return {
      status: 'empty',
      parsed,
      matches: [],
      suggestions: [],
    };
  }

  const scored: MatchedSeriesResult[] = [];
  for (const series of groups) {
    const hit = scoreSeriesMatch(series, parsed.seriesQuery);
    if (hit) {
      scored.push({
        series,
        ...hit,
      });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.series.popularity - a.series.popularity;
  });

  const suggestions: SearchSuggestion[] = scored.slice(0, 6).map((m) => ({
    seriesId: m.series.seriesId,
    seriesTitle: m.series.seriesTitle,
    cover: m.series.cover,
    malId: m.series.malId,
    genre: m.series.genre,
    subgenre: m.series.subgenre,
    author: m.series.author,
    releaseYear: m.series.releaseYear,
    editionCount: m.series.editions.length,
    volumeCount: m.series.availableVolumes.length,
    resultCount: m.series.items.length,
    matchedAlias: m.matchedAlias,
    matchType: m.matchType,
  }));

  if (scored.length === 0) {
    return {
      status: 'no_match',
      parsed,
      matches: [],
      suggestions: [],
    };
  }

  const top = scored[0];
  const second = scored[1];

  const isClearSeries =
    top.score >= 950 ||
    (top.score >= 550 && (!second || top.score - second.score >= 180));

  return {
    status: isClearSeries ? 'exact_series' : 'ambiguous',
    parsed,
    matches: scored,
    suggestions,
  };
}
