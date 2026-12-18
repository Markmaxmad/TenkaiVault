import { SERIES_ALIASES, SERIES_METADATA } from '../data/mangas.js';
import { MangaItem, SeriesMetadata } from '../types/manga';
import { parseQuery } from '../services/coverService';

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
    .replace(/×/g, 'x')
    .replace(/['’`]+/g, '')
    .replace(/[!¡?¿.,:;"()\-_/\\[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const INITIALS_CONNECTORS = new Set([
  'no',
  'of',
  'the',
  'de',
  'del',
  'la',
  'las',
  'el',
  'los',
  'on',
  'in',
  'and',
  'a',
  'an',
  'to',
  'y',
]);

/**
 * Calcula siglas/iniciales de un título o alias (ej. "One-Punch Man" -> ["opm"],
 * "Attack on Titan (Shingeki no Kyojin)" -> ["aot", "snk"]).
 */
export function getInitialsVariants(raw: string): string[] {
  const results = new Set<string>();
  const withoutParens = raw.replace(/\s*\([^)]*\)/g, ' ').trim();
  const parenMatches = Array.from(raw.matchAll(/\(([^)]+)\)/g)).map((m) => m[1].trim());
  const parts = [raw, withoutParens, ...parenMatches].filter(Boolean);

  for (const part of parts) {
    const norm = normalizeText(part);
    if (!norm) continue;
    const words = norm.split(' ').filter(Boolean);
    if (words.length >= 2) {
      const fullInit = words.map((w) => w[0]).join('');
      if (fullInit.length >= 2) results.add(fullInit);

      const coreWords = words.filter((w) => !INITIALS_CONNECTORS.has(w));
      if (coreWords.length >= 2) {
        const coreInit = coreWords.map((w) => w[0]).join('');
        if (coreInit.length >= 2) results.add(coreInit);
      }
    }
  }
  return Array.from(results);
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
  const parsed = parseQuery(trimmed);

  return {
    rawQuery: trimmed,
    normalizedFull: normalizeText(trimmed),
    seriesQuery: parsed.serie || normalizeText(trimmed),
    requestedVolume: parsed.tomo,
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
  totalVolumes?: number;
  publicationStatus?: 'En publicación' | 'En emisión' | 'Finalizado' | 'En pausa';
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
  publicationStatus?: string;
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
      publicationStatus: meta?.publicationStatus,
      aliases,
      items: sortedItems,
      editions,
      availableVolumes: Array.from(volSet).sort((a, b) => a - b),
    });
  }

  return groups.sort((a, b) => b.popularity - a.popularity);
}

export interface KeywordMatchHit {
  score: number;
  matchType: 'exact' | 'alias' | 'prefix' | 'partial' | 'fuzzy';
  matchedAlias: string | null;
}

/**
 * Evalúa coincidencias por título exacto, alias, iniciales/siglas (ej. "op", "opm", "jjk", "snk"),
 * prefijos de una o varias palabras (ej. "one", "one p"), palabras clave internas (ej. "punch", "titan"),
 * compactación sin espacios ("onepunch"), metadatos y tolerancia a errores tipográficos.
 */
export function scoreCatalogKeywordMatch(
  canonicalTitle: string,
  aliases: string[],
  metaText: string,
  rawQuery: string
): KeywordMatchHit | null {
  const seriesQuery = normalizeText(rawQuery);
  if (!seriesQuery) return null;

  const queryFolded = foldRomajiVowels(seriesQuery);
  const queryNoSpaces = queryFolded.replace(/\s+/g, '');
  const rawTokens = seriesQuery.split(' ').filter(Boolean);
  const queryWords = rawTokens.filter(
    (w, idx) => (w.length >= 2 && !STOPWORDS.has(w)) || (idx === rawTokens.length - 1 && w.length >= 1)
  );
  const effectiveQueryWords = queryWords.length > 0 ? queryWords : rawTokens;

  const canonicalNorm = normalizeText(canonicalTitle);
  const canonicalFolded = foldRomajiVowels(canonicalNorm);
  const canonicalNoSpaces = canonicalFolded.replace(/\s+/g, '');

  const uniqueAliases = Array.from(new Set(aliases.filter(Boolean)));
  const aliasEntries = uniqueAliases.map((alias) => {
    const norm = normalizeText(alias);
    const folded = foldRomajiVowels(norm);
    return {
      raw: alias,
      norm,
      folded,
      noSpaces: folded.replace(/\s+/g, ''),
      initials: getInitialsVariants(alias),
    };
  });

  // 1. Coincidencia exacta con título canónico
  if (
    canonicalNorm === seriesQuery ||
    canonicalFolded === queryFolded ||
    canonicalNoSpaces === queryNoSpaces
  ) {
    return { score: 1000, matchType: 'exact', matchedAlias: null };
  }

  // 2. Coincidencia exacta con algún alias registrado (ej. "One Punch Man", "Haikyuu", "hunterxhunter")
  for (const al of aliasEntries) {
    if (al.norm === seriesQuery || al.folded === queryFolded || al.noSpaces === queryNoSpaces) {
      return {
        score: 980,
        matchType: 'alias',
        matchedAlias: al.norm !== canonicalNorm ? al.raw : null,
      };
    }
  }

  // 3. Coincidencia exacta por iniciales/siglas (ej. "op", "opm", "jjk", "snk", "aot", "hxh", "dbz")
  if (!seriesQuery.includes(' ') && seriesQuery.length >= 2) {
    const canonicalInitials = getInitialsVariants(canonicalTitle);
    if (canonicalInitials.includes(queryNoSpaces)) {
      return { score: 940, matchType: 'alias', matchedAlias: null };
    }
    for (const al of aliasEntries) {
      if (al.initials.includes(queryNoSpaces)) {
        return {
          score: 920,
          matchType: 'alias',
          matchedAlias: al.norm !== canonicalNorm ? al.raw : null,
        };
      }
    }
  }

  // 4. Coincidencia por prefijo del título o alias (ej. "one" -> One Piece & One-Punch Man, "naru", "dr")
  if (
    canonicalNorm.startsWith(seriesQuery) ||
    canonicalFolded.startsWith(queryFolded) ||
    (queryNoSpaces.length >= 2 && canonicalNoSpaces.startsWith(queryNoSpaces))
  ) {
    return { score: 820, matchType: 'prefix', matchedAlias: null };
  }
  for (const al of aliasEntries) {
    if (
      al.norm.startsWith(seriesQuery) ||
      al.folded.startsWith(queryFolded) ||
      (queryNoSpaces.length >= 2 && al.noSpaces.startsWith(queryNoSpaces))
    ) {
      return {
        score: 780,
        matchType: 'prefix',
        matchedAlias: al.norm !== canonicalNorm ? al.raw : null,
      };
    }
  }

  // 5. Coincidencia por prefijo de palabras o palabras clave en título/alias
  //    (ej. "punch" -> One-Punch Man, "one p" -> One Piece & One-Punch Man, "piece" -> One Piece)
  const candidates = [
    { raw: canonicalTitle, norm: canonicalNorm, folded: canonicalFolded, noSpaces: canonicalNoSpaces, isCanonical: true },
    ...aliasEntries.map((al) => ({ raw: al.raw, norm: al.norm, folded: al.folded, noSpaces: al.noSpaces, isCanonical: al.norm === canonicalNorm })),
  ];

  if (effectiveQueryWords.length > 0) {
    for (const cand of candidates) {
      const candidateWords = cand.norm.split(' ').filter(Boolean);
      const allWordsMatch = effectiveQueryWords.every((qw) => {
        const qwFolded = foldRomajiVowels(qw);
        return candidateWords.some((cw) => {
          const cwFolded = foldRomajiVowels(cw);
          return cw === qw || cwFolded === qwFolded || cw.startsWith(qw) || cwFolded.startsWith(qwFolded);
        });
      });
      if (allWordsMatch) {
        return {
          score: cand.isCanonical ? 700 : 660,
          matchType: 'partial',
          matchedAlias: !cand.isCanonical ? cand.raw : null,
        };
      }
    }
  }

  // 5b. Subcadena directa dentro del título/alias o sin espacios (ej. "demonslayer", "spyx", "jujutsu")
  if (queryNoSpaces.length >= 3) {
    for (const cand of candidates) {
      if (cand.norm.includes(seriesQuery) || cand.noSpaces.includes(queryNoSpaces)) {
        return {
          score: cand.isCanonical ? 610 : 580,
          matchType: 'partial',
          matchedAlias: !cand.isCanonical ? cand.raw : null,
        };
      }
    }
  }

  // 5c. Prefijo de iniciales/siglas (ej. "jo" o "op" en títulos largos)
  if (!seriesQuery.includes(' ') && queryNoSpaces.length >= 2) {
    const canonicalInitials = getInitialsVariants(canonicalTitle);
    if (canonicalInitials.some((init) => init.startsWith(queryNoSpaces))) {
      return { score: 520, matchType: 'prefix', matchedAlias: null };
    }
    for (const al of aliasEntries) {
      if (al.initials.some((init) => init.startsWith(queryNoSpaces))) {
        return {
          score: 500,
          matchType: 'prefix',
          matchedAlias: al.norm !== canonicalNorm ? al.raw : null,
        };
      }
    }
  }

  // 6. Coincidencia por palabra/prefijo en subgénero, género, autor, editorial o formato/pack
  //    (evita falsos positivos internos como "one" dentro de "shonen")
  const metaNorm = normalizeText(metaText);
  if (seriesQuery.length >= 3 && effectiveQueryWords.length > 0) {
    const metaWords = metaNorm.split(' ').filter(Boolean);
    const allMetaWordsMatch = effectiveQueryWords.every((w) => {
      const wFolded = foldRomajiVowels(w);
      return (
        w.length >= 2 &&
        metaWords.some(
          (mw) => mw.startsWith(w) || foldRomajiVowels(mw).startsWith(wFolded)
        )
      );
    });
    if (allMetaWordsMatch) {
      return { score: 340, matchType: 'partial', matchedAlias: null };
    }
  }

  // 7. Tolerancia a errores tipográficos tanto en una palabra ("nauto", "hikyu") como en varias ("slma dunk", "blue lok")
  if (seriesQuery.length >= 4) {
    const titleAndAliasNorms = [canonicalNorm, ...aliasEntries.map((a) => a.norm)];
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
    } else if (effectiveQueryWords.length >= 2) {
      for (const candidate of titleAndAliasNorms) {
        const candidateWords = candidate.split(' ').filter((w) => w.length >= 2);
        if (candidateWords.length === 0) continue;

        let matchedCount = 0;
        let totalDistance = 0;

        for (const qw of effectiveQueryWords) {
          const qwFolded = foldRomajiVowels(qw);
          let bestDist = Infinity;
          for (const cw of candidateWords) {
            const cwFolded = foldRomajiVowels(cw);
            if (cwFolded === qwFolded || cwFolded.startsWith(qwFolded)) {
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

        if (matchedCount === effectiveQueryWords.length) {
          return {
            score: 420 - totalDistance * 30,
            matchType: 'fuzzy',
            matchedAlias:
              candidate !== canonicalNorm
                ? aliasEntries.find((a) => a.norm === candidate)?.raw || null
                : null,
          };
        }
      }
    }
  }

  return null;
}

function scoreSeriesMatch(
  series: SeriesGroup,
  seriesQuery: string
): Omit<MatchedSeriesResult, 'series'> | null {
  if (!seriesQuery) return null;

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

  const metaText = `${series.author} ${series.subgenre} ${series.genre} ${
    series.genre === 'Deportes' ? 'sports spokon' : ''
  } ${series.japaneseTitle || ''} ${editionTokens}`;

  return scoreCatalogKeywordMatch(series.seriesTitle, series.aliases, metaText, seriesQuery);
}

/**
 * Ejecuta una búsqueda normalizada y jerárquica sobre una lista ya agrupada de series.
 */
export function searchSeriesGroups(
  rawQuery: string,
  groups: SeriesGroup[]
): CatalogSearchOutcome {
  const parsed = parseSearchQuery(rawQuery);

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

  const suggestions: SearchSuggestion[] = scored.slice(0, 10).map((m) => ({
    seriesId: m.series.seriesId,
    seriesTitle: m.series.seriesTitle,
    cover: m.series.cover,
    malId: m.series.malId,
    genre: m.series.genre,
    subgenre: m.series.subgenre,
    author: m.series.author,
    releaseYear: m.series.releaseYear,
    editionCount: m.series.editions.length,
    volumeCount: m.series.totalVolumes ?? m.series.availableVolumes.length,
    publicationStatus: m.series.publicationStatus,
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

/**
 * Ejecuta una búsqueda normalizada y jerárquica sobre el catálogo local.
 */
export function searchMangaCatalog(
  rawQuery: string,
  catalog: MangaItem[]
): CatalogSearchOutcome {
  return searchSeriesGroups(rawQuery, groupCatalogBySeries(catalog));
}
