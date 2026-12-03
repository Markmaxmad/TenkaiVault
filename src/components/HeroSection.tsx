import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Search } from 'lucide-react';
import { CatalogMangaItem, MANGA_CATALOG } from '../data/mangaCatalog';
import {
  fetchCatalogBookCover,
  getCachedCatalogBookCover,
} from '../services/coverService';
import { ImageWithFallback } from './ImageWithFallback';
import { useSubtle3DTilt } from '../lib/useSubtle3DTilt';
import { MangaItem, RegionCode } from '../types/manga';

interface HeroSectionProps {
  mangas: MangaItem[];
  liveCovers: Record<number, string>;
  liveCatalogCovers?: Record<number, string>;
  region: RegionCode;
  onSelectManga: (manga: MangaItem) => void;
  onSelectCatalogItem?: (item: CatalogMangaItem) => void;
  onQuickFilter: (
    action: 'deportes' | 'shonen' | 'comedia-romantica' | 'seinen' | 'ofertas' | 'filtro' | 'guias'
  ) => void;
  onQuickSearch: (queryText: string) => void;
  onFocusSearch?: () => void;
}

const SAMPLE_PROMPTS = [
  'Hunter x Hunter',
  'Kaguya-sama: Love is War',
  'Horimiya',
  'Naruto',
  'Haikyu!!',
  'Berserk',
];

const MARQUEE_HISTORY_KEY = 'tenkai_last_marquee_keys';

type MarqueePoolEntry =
  | {
      key: string;
      kind: 'local';
      title: string;
      categoryLabel: string;
      manga: MangaItem;
      catalogMatch?: CatalogMangaItem;
    }
  | {
      key: string;
      kind: 'catalog';
      title: string;
      categoryLabel: string;
      catalogItem: CatalogMangaItem;
    };

function normalizeTitleKey(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[×x]/gi, 'x')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function shuffleArray<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildRandomizedMarqueeRows(mangas: MangaItem[]): {
  rowOne: MarqueePoolEntry[];
  rowTwo: MarqueePoolEntry[];
} {
  const bySeries = new Map<string, MangaItem>();
  for (const m of mangas) {
    const existing = bySeries.get(m.seriesId);
    if (!existing || (existing.volumeNumber !== 1 && m.volumeNumber === 1)) {
      bySeries.set(m.seriesId, m);
    }
  }

  const catalogByNormTitle = new Map<string, CatalogMangaItem>();
  for (const c of MANGA_CATALOG) {
    catalogByNormTitle.set(normalizeTitleKey(c.title), c);
  }

  const pool: MarqueePoolEntry[] = [];
  const usedNormTitles = new Set<string>();

  for (const manga of bySeries.values()) {
    const norm = normalizeTitleKey(manga.seriesTitle || manga.title);
    usedNormTitles.add(norm);
    pool.push({
      key: `local-${manga.seriesId}`,
      kind: 'local',
      title: manga.seriesTitle || manga.title,
      categoryLabel: manga.genre,
      manga,
      catalogMatch: catalogByNormTitle.get(norm),
    });
  }

  for (const item of MANGA_CATALOG) {
    const norm = normalizeTitleKey(item.title);
    if (usedNormTitles.has(norm)) continue;
    usedNormTitles.add(norm);
    pool.push({
      key: `cat-${item.id}`,
      kind: 'catalog',
      title: item.title,
      categoryLabel: item.category,
      catalogItem: item,
    });
  }

  let previousKeys = new Set<string>();
  try {
    const raw = sessionStorage.getItem(MARQUEE_HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        previousKeys = new Set(parsed.filter((v): v is string => typeof v === 'string'));
      }
    }
  } catch {
    // Ignorar errores de sessionStorage
  }

  const shuffled = shuffleArray(pool);
  const freshFirst = shuffled.filter((entry) => !previousKeys.has(entry.key));
  const recycled = shuffled.filter((entry) => previousKeys.has(entry.key));
  const ordered = [...freshFirst, ...recycled];

  const rowSize = 9;
  const rowOne = ordered.slice(0, rowSize);
  const rowTwo = ordered.slice(rowSize, rowSize * 2);

  try {
    const nextKeys = [...rowOne, ...rowTwo].map((e) => e.key);
    sessionStorage.setItem(MARQUEE_HISTORY_KEY, JSON.stringify(nextKeys));
  } catch {
    // Ignorar errores de sessionStorage
  }

  return { rowOne, rowTwo };
}

const MARQUEE_PHRASE_BY_KEY: Record<string, string> = {
  'one piece': 'Más vendido · +600M',
  naruto: 'Más vendido · +250M',
  'kimetsu no yaiba': 'Más vendido · +220M',
  'kimetsu no yaiba demon slayer': 'Más vendido · +220M',
  'slam dunk': 'Mejor manga deportivo',
  'jujutsu kaisen': 'Más vendido · +150M',
  'attack on titan': 'Más vendido · +140M',
  'attack on titan shingeki no kyojin': 'Más vendido · +140M',
  bleach: 'Más vendido · +130M',
  berserk: 'Mejor manga Seinen',
  'vinland saga': 'Mejor Seinen histórico',
  'hunter x hunter': 'Mejor Shōnen clásico',
  'my hero academia': 'Más vendido · +100M',
  'hajime no ippo': 'Mejor manga de boxeo',
  'captain tsubasa': 'Clásico más vendido',
  'tokyo revengers': 'Más vendido · +80M',
  haikyu: 'Mejor manga de voleibol',
  'blue lock': 'Más vendido en Deportes',
  'dragon ball super': 'Top ventas mundial',
  'chainsaw man': 'Top ventas Oricon',
  dandadan: 'Mejor estreno reciente',
  'frieren beyond journey s end': 'Mejor manga de fantasía',
  'kaguya sama love is war': 'Mejor comedia romántica',
  'kaguya sama': 'Mejor comedia romántica',
  horimiya: 'Romance más querido',
  'komi san no puede comunicarse': 'Más vendido en Romance',
  'komi can t communicate': 'Más vendido en Romance',
  'sono bisque doll': 'Favorito del público',
  'my dress up darling': 'Favorito del público',
  'kimi ni todoke from me to you': 'Clásico más vendido',
  'blue box ao no hako': 'Top romance deportivo',
};

function getMarqueeEditorialPhrase(entry: MarqueePoolEntry): string {
  const norm = normalizeTitleKey(entry.title);
  if (MARQUEE_PHRASE_BY_KEY[norm]) {
    return MARQUEE_PHRASE_BY_KEY[norm];
  }

  const rawSalesBadge =
    entry.kind === 'catalog'
      ? entry.catalogItem.salesBadge
      : entry.catalogMatch?.salesBadge || '';

  if (rawSalesBadge) {
    const compactMillions = rawSalesBadge.match(/\+\d+M/);
    if (compactMillions) {
      return `Más vendido · ${compactMillions[0]}`;
    }
    return rawSalesBadge;
  }

  if (entry.kind === 'local') {
    if (entry.manga.badge === 'Mejor Precio') {
      return `Mejor manga · ${entry.categoryLabel}`;
    }
    return `Destacado · ${entry.categoryLabel}`;
  }

  return `Más vendido · ${entry.categoryLabel}`;
}

interface HeroMarqueeCardProps {
  entry: MarqueePoolEntry;
  liveCovers: Record<number, string>;
  liveCatalogCovers?: Record<number, string>;
  tiltDirection: 'left' | 'right';
  onSelectManga: (manga: MangaItem) => void;
  onSelectCatalogItem?: (item: CatalogMangaItem) => void;
  onQuickSearch: (queryText: string) => void;
}

function HeroMarqueeCard({
  entry,
  liveCovers,
  liveCatalogCovers = {},
  tiltDirection,
  onSelectManga,
  onSelectCatalogItem,
  onQuickSearch,
}: HeroMarqueeCardProps) {
  const initialSrc = (() => {
    if (entry.kind === 'local') {
      const live = liveCovers[entry.manga.malId];
      if (live) return live;
      if (entry.catalogMatch) {
        const batchOrCached =
          liveCatalogCovers[entry.catalogMatch.id] ||
          getCachedCatalogBookCover(entry.catalogMatch.id);
        if (batchOrCached) return batchOrCached;
      }
      if (entry.manga.cover) return entry.manga.cover;
      return null;
    }
    return (
      liveCatalogCovers[entry.catalogItem.id] ||
      getCachedCatalogBookCover(entry.catalogItem.id) ||
      null
    );
  })();

  const [resolvedCover, setResolvedCover] = useState<string | null>(initialSrc);
  const [fetchingCatalogCover, setFetchingCatalogCover] = useState<boolean>(() => !initialSrc);

  useEffect(() => {
    if (entry.kind === 'local') {
      const live = liveCovers[entry.manga.malId];
      if (live) {
        setResolvedCover(live);
        return;
      }
      if (entry.manga.cover) {
        setResolvedCover(entry.manga.cover);
        return;
      }
    }

    const catalogSource =
      entry.kind === 'catalog' ? entry.catalogItem : entry.catalogMatch;
    if (!catalogSource) return;

    const batchHit = liveCatalogCovers[catalogSource.id];
    if (batchHit) {
      setResolvedCover(batchHit);
      return;
    }

    const cached = getCachedCatalogBookCover(catalogSource.id);
    if (cached) {
      setResolvedCover(cached);
      return;
    }

    const controller = new AbortController();
    setFetchingCatalogCover(true);
    fetchCatalogBookCover(catalogSource, controller.signal)
      .then((url) => {
        if (!controller.signal.aborted && url && !url.startsWith('data:')) {
          setResolvedCover(url);
        }
      })
      .catch(() => {
        // Mantiene el placeholder estilizado con la marca si no hay portada disponible
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setFetchingCatalogCover(false);
        }
      });

    return () => controller.abort();
  }, [entry, liveCovers, liveCatalogCovers]);

  const { surfaceRef, glareRef, tiltHandlers } = useSubtle3DTilt({
    maxTiltDeg: 5,
    scale: 1.07,
    liftPx: 0,
    perspectivePx: 900,
  });

  const handleClick = () => {
    if (entry.kind === 'local') {
      onSelectManga(entry.manga);
    } else if (onSelectCatalogItem) {
      onSelectCatalogItem(entry.catalogItem);
    } else {
      onQuickSearch(entry.catalogItem.title);
    }
  };

  const editorialPhrase = getMarqueeEditorialPhrase(entry);

  const focusTiltClass =
    tiltDirection === 'left' ? 'focus-visible:-rotate-1' : 'focus-visible:rotate-1';

  return (
    <button
      type="button"
      onClick={handleClick}
      {...tiltHandlers}
      className={`group relative flex w-[96px] shrink-0 flex-col rounded-xl text-left transition-opacity duration-300 hover:z-30 focus-visible:z-30 focus-visible:scale-[1.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] group-hover/row:opacity-65 hover:!opacity-100 focus-visible:!opacity-100 sm:w-[130px] md:w-[146px] ${focusTiltClass}`}
    >
      <div
        ref={surfaceRef}
        style={{ willChange: 'transform' }}
        className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-white/15 bg-[#131324] shadow-[0_12px_28px_rgba(0,0,0,0.65)] group-hover:border-violet-400/80 group-hover:shadow-[0_20px_42px_rgba(124,58,237,0.45)]"
      >
        <ImageWithFallback
          src={resolvedCover}
          alt={`Portada de ${entry.title}`}
          title={entry.title}
          subtitle={entry.categoryLabel}
          hideErrorTitle
          externalLoading={fetchingCatalogCover && !resolvedCover}
          loading="eager"
          minWidth={100}
          minHeight={100}
        />

        {/* Brillo especular 3D suave que sigue el cursor */}
        <div
          ref={glareRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity duration-200"
        />

        {/* Nombre de la obra y frase destacada dentro de la portada, visibles solo al pasar el cursor */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col justify-end bg-gradient-to-t from-[#070610]/95 via-[#070610]/80 to-transparent px-2.5 pb-2.5 pt-10 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
          <p className="font-display line-clamp-2 text-[11px] font-extrabold uppercase leading-tight tracking-wide text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] sm:text-xs">
            {entry.title}
          </p>
          <p className="mt-0.5 truncate text-[9px] font-semibold text-violet-300/95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] sm:text-[10px]">
            {editorialPhrase}
          </p>
        </div>
      </div>

      <span className="sr-only">
        Explorar {entry.title} — {editorialPhrase} ({entry.categoryLabel})
      </span>
    </button>
  );
}

export function HeroSection({
  mangas,
  liveCovers,
  liveCatalogCovers = {},
  onSelectManga,
  onSelectCatalogItem,
  onQuickFilter,
  onQuickSearch,
  onFocusSearch,
}: HeroSectionProps) {
  const [{ rowOne, rowTwo }] = useState(() => buildRandomizedMarqueeRows(mangas));

  return (
    <section
      id="inicio"
      className="relative overflow-x-clip pt-4 pb-10 sm:pt-6 sm:pb-14"
    >
      {/* Resplandor radial violeta centrado */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-8 h-[360px] w-[760px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(124,58,237,0.28)_0%,rgba(76,29,149,0.14)_48%,transparent_76%)] blur-3xl sm:h-[440px] sm:w-[980px]"
      />

      {/* Carrusel doble de mangas dinámico (se renueva en cada recarga) con interacción spotlight */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        className="relative mx-auto max-w-[1600px]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-20 w-8 bg-gradient-to-r from-[#0B0B14] to-transparent sm:w-20 lg:w-28"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-20 w-8 bg-gradient-to-l from-[#0B0B14] to-transparent sm:w-20 lg:w-28"
        />

        <div className="marquee-container space-y-1 py-1 sm:space-y-1.5 sm:py-1.5">
          <div className="marquee-row group/row overflow-x-clip overflow-y-visible pt-2 pb-1.5 hover:z-20 sm:pt-2.5 sm:pb-2">
            <div className="animate-marquee-left items-start gap-3.5 sm:gap-4">
              {[...rowOne, ...rowOne].map((entry, idx) => (
                <HeroMarqueeCard
                  key={`r1-${entry.key}-${idx}`}
                  entry={entry}
                  liveCovers={liveCovers}
                  liveCatalogCovers={liveCatalogCovers}
                  tiltDirection="left"
                  onSelectManga={onSelectManga}
                  onSelectCatalogItem={onSelectCatalogItem}
                  onQuickSearch={onQuickSearch}
                />
              ))}
            </div>
          </div>

          <div className="marquee-row group/row relative overflow-x-clip overflow-y-visible pt-1.5 pb-2.5 hover:z-20 sm:pt-2 sm:pb-3">
            <div className="animate-marquee-right items-start gap-3.5 sm:gap-4">
              {[...rowTwo, ...rowTwo].map((entry, idx) => (
                <HeroMarqueeCard
                  key={`r2-${entry.key}-${idx}`}
                  entry={entry}
                  liveCovers={liveCovers}
                  liveCatalogCovers={liveCatalogCovers}
                  tiltDirection="right"
                  onSelectManga={onSelectManga}
                  onSelectCatalogItem={onSelectCatalogItem}
                  onQuickSearch={onQuickSearch}
                />
              ))}
            </div>
          </div>
        </div>
      </motion.div>

      {/* Texto principal debajo de los mangas en movimiento */}
      <div className="relative z-20 mx-auto mt-3 max-w-6xl px-4 text-center sm:mt-6 sm:px-6">
        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="font-display mx-auto w-full max-w-[360px] text-center text-[clamp(1.7rem,6.8vw,2.3rem)] font-extrabold uppercase leading-[1.08] tracking-tight text-white [text-wrap:balance] sm:max-w-3xl sm:text-[clamp(2.35rem,4.8vw,3.35rem)] md:max-w-5xl md:text-[clamp(2.9rem,4.6vw,4.15rem)] md:leading-[1.03] lg:max-w-6xl lg:text-[clamp(3.25rem,4.7vw,4.55rem)]"
        >
          <motion.span
            initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.6, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="block [text-wrap:balance]"
          >
            Encuentra tu próximo manga, lee su historia
          </motion.span>
          <motion.span
            initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.65, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="mt-1.5 block bg-gradient-to-r from-white via-violet-200 to-violet-400 bg-clip-text text-transparent [text-wrap:balance] md:mt-2"
          >
            y consíguelo al mejor precio.
          </motion.span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.36, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto mt-3.5 max-w-[40ch] text-center text-[13.5px] leading-relaxed text-[#B4B9C7] [text-wrap:pretty] sm:mt-4 sm:max-w-2xl sm:text-base lg:text-lg"
        >
          Explora series de Deportes, Shonen, Comedia romántica y Seinen —consulta su sinopsis,
          ediciones y librerías disponibles al instante.
        </motion.p>

        {/* Botón morado "Buscar un manga" que abre el buscador + búsquedas populares */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.44, ease: [0.16, 1, 0.3, 1] }}
          className="mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs"
        >
          {onFocusSearch && (
            <button
              type="button"
              onClick={onFocusSearch}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#7C3AED] px-5 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.45)] transition-all hover:bg-[#6D28D9] hover:shadow-[0_0_24px_rgba(124,58,237,0.65)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:min-h-[44px] sm:text-sm"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>Buscar un manga</span>
            </button>
          )}
          <span className="text-[#9CA3AF]">Populares:</span>
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => onQuickSearch(sample)}
              className="font-medium text-violet-300 underline-offset-4 transition-colors hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded whitespace-nowrap shrink-0"
            >
              {sample}
            </button>
          ))}
        </motion.div>

        {/* Filtros de categoría incluyendo Comedia romántica y Seinen */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.52, ease: [0.16, 1, 0.3, 1] }}
          className="mt-5 flex flex-wrap items-center justify-center gap-2 sm:mt-6 sm:gap-2.5"
        >
          <button
            type="button"
            onClick={() => onQuickFilter('deportes')}
            className="min-h-[38px] rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            Deportes
          </button>
          <button
            type="button"
            onClick={() => onQuickFilter('shonen')}
            className="min-h-[38px] rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            Shonen
          </button>
          <button
            type="button"
            onClick={() => onQuickFilter('comedia-romantica')}
            className="min-h-[38px] rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            Comedia romántica
          </button>
          <button
            type="button"
            onClick={() => onQuickFilter('seinen')}
            className="min-h-[38px] rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            Seinen
          </button>
          <button
            type="button"
            onClick={() => onQuickFilter('ofertas')}
            className="min-h-[38px] rounded-xl border border-violet-400/35 bg-[#7C3AED]/20 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#7C3AED]/35 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            Mejores ofertas
          </button>
          <button
            type="button"
            onClick={() => onQuickFilter('guias')}
            className="min-h-[38px] rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            Guías de compra
          </button>
        </motion.div>
      </div>
    </section>
  );
}
