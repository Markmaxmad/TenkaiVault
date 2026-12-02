import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUpRight, Search } from 'lucide-react';
import { CatalogMangaItem, MANGA_CATALOG } from '../data/mangaCatalog';
import { formatPrice, getBestOffer } from '../data/mangas.js';
import {
  appendImageProxyFallbacks,
  fetchCatalogBookCover,
  getCachedCatalogBookCover,
} from '../services/coverService';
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

interface HeroMarqueeCardProps {
  entry: MarqueePoolEntry;
  liveCovers: Record<number, string>;
  liveCatalogCovers?: Record<number, string>;
  region: RegionCode;
  tiltDirection: 'left' | 'right';
  onSelectManga: (manga: MangaItem) => void;
  onSelectCatalogItem?: (item: CatalogMangaItem) => void;
  onQuickSearch: (queryText: string) => void;
}

function HeroMarqueeCard({
  entry,
  liveCovers,
  liveCatalogCovers = {},
  region,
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
  const [attemptIdx, setAttemptIdx] = useState(0);
  const coverCandidates = useMemo(
    () => appendImageProxyFallbacks([resolvedCover]),
    [resolvedCover]
  );
  const activeCover = coverCandidates[attemptIdx] || null;

  useEffect(() => {
    setAttemptIdx(0);
  }, [coverCandidates]);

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
    fetchCatalogBookCover(catalogSource, controller.signal)
      .then((url) => {
        if (!controller.signal.aborted && url && !url.startsWith('data:')) {
          setResolvedCover(url);
        }
      })
      .catch(() => {
        // Mantiene el título limpio si no hay portada disponible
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

  const localBestPrice =
    entry.kind === 'local' ? getBestOffer(entry.manga, region).bestOffer.price : 0;
  const priceHint =
    entry.kind === 'local'
      ? localBestPrice > 0
        ? formatPrice(localBestPrice, region)
        : entry.catalogMatch?.salesBadge || 'Ver tomos'
      : entry.catalogItem.salesBadge;

  const focusTiltClass =
    tiltDirection === 'left' ? 'focus-visible:-rotate-1' : 'focus-visible:rotate-1';

  return (
    <button
      type="button"
      onClick={handleClick}
      {...tiltHandlers}
      className={`group relative w-[108px] shrink-0 rounded-xl text-left transition-opacity duration-300 hover:z-30 focus-visible:z-30 focus-visible:scale-[1.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] group-hover/row:opacity-65 hover:!opacity-100 focus-visible:!opacity-100 sm:w-[130px] md:w-[146px] ${focusTiltClass}`}
    >
      <div
        ref={surfaceRef}
        style={{ willChange: 'transform' }}
        className="relative aspect-[3/4] overflow-hidden rounded-xl border border-white/15 bg-[#131324] shadow-[0_12px_28px_rgba(0,0,0,0.65)] group-hover:border-violet-400/80 group-hover:shadow-[0_20px_42px_rgba(124,58,237,0.45)]"
      >
        {activeCover ? (
          <img
            src={activeCover}
            alt={`Portada de ${entry.title}`}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            onLoad={(e) => {
              const { naturalWidth, naturalHeight } = e.currentTarget;
              if (naturalWidth < 100 || naturalHeight < 100) {
                if (attemptIdx + 1 < coverCandidates.length) {
                  setAttemptIdx((prev) => prev + 1);
                } else {
                  setResolvedCover(null);
                }
              }
            }}
            onError={() => {
              if (attemptIdx + 1 < coverCandidates.length) {
                setAttemptIdx((prev) => prev + 1);
              } else {
                setResolvedCover(null);
              }
            }}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1C1438] via-[#10101D] to-[#080712] p-3 text-center">
            <span className="font-display line-clamp-4 text-xs font-extrabold uppercase leading-snug tracking-wide text-white sm:text-sm">
              {entry.title}
            </span>
          </div>
        )}

        {/* Brillo especular 3D suave que sigue el cursor */}
        <div
          ref={glareRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200"
        />

        {/* Overlay informativo al hacer hover */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col justify-end bg-gradient-to-t from-[#080712] via-[#080712]/80 to-transparent px-2.5 pb-2.5 pt-10 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
          <span className="truncate text-[9px] font-bold uppercase tracking-wider text-violet-300">
            {entry.categoryLabel}
          </span>
          <span className="font-display truncate text-xs font-extrabold uppercase leading-tight text-white sm:text-sm">
            {entry.title}
          </span>
          <span className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-300">
            <span className="truncate">{priceHint}</span>
            <ArrowUpRight className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
          </span>
        </div>
      </div>

      <span className="sr-only">
        Explorar {entry.title} ({entry.categoryLabel})
      </span>
    </button>
  );
}

export function HeroSection({
  mangas,
  liveCovers,
  liveCatalogCovers = {},
  region,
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

        <div className="marquee-container space-y-1 py-2 sm:space-y-2 sm:py-3">
          <div className="marquee-row group/row overflow-x-clip overflow-y-visible py-4 hover:z-20 sm:py-5">
            <div className="animate-marquee-left gap-3.5 sm:gap-4">
              {[...rowOne, ...rowOne].map((entry, idx) => (
                <HeroMarqueeCard
                  key={`r1-${entry.key}-${idx}`}
                  entry={entry}
                  liveCovers={liveCovers}
                  liveCatalogCovers={liveCatalogCovers}
                  region={region}
                  tiltDirection="left"
                  onSelectManga={onSelectManga}
                  onSelectCatalogItem={onSelectCatalogItem}
                  onQuickSearch={onQuickSearch}
                />
              ))}
            </div>
          </div>

          <div className="marquee-row group/row relative overflow-x-clip overflow-y-visible py-4 hover:z-20 sm:py-5">
            <div className="animate-marquee-right gap-3.5 sm:gap-4">
              {[...rowTwo, ...rowTwo].map((entry, idx) => (
                <HeroMarqueeCard
                  key={`r2-${entry.key}-${idx}`}
                  entry={entry}
                  liveCovers={liveCovers}
                  liveCatalogCovers={liveCatalogCovers}
                  region={region}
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
      <div className="relative z-20 mx-auto mt-4 max-w-6xl px-4 text-center sm:mt-6 sm:px-6">
        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="font-display mx-auto text-[clamp(1.45rem,3.05vw,2.85rem)] font-extrabold uppercase leading-[1.08] tracking-tight text-white"
        >
          <motion.span
            initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.6, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="block md:whitespace-nowrap"
          >
            Encuentra tu próximo manga, lee su historia
          </motion.span>
          <motion.span
            initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.65, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="mt-1 block bg-gradient-to-r from-white via-violet-200 to-violet-400 bg-clip-text text-transparent md:whitespace-nowrap"
          >
            y consíguelo al mejor precio.
          </motion.span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.36, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto mt-3.5 max-w-2xl text-sm leading-relaxed text-[#9CA3AF] sm:text-base"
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
              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.45)] transition-all hover:bg-[#6D28D9] hover:shadow-[0_0_24px_rgba(124,58,237,0.65)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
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
          className="mt-6 flex flex-wrap items-center justify-center gap-2.5"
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
