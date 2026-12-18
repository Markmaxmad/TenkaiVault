import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Bookmark,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  Layers,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  Tags,
  TrendingDown,
  X,
} from 'lucide-react';
import {
  CatalogCategory,
  CatalogMangaItem,
  MANGA_CATALOG,
} from '../data/mangaCatalog';
import { Editorial, RegionCode } from '../types/manga';
import {
  fetchCatalogBookCover,
  getCachedCatalogBookCover,
} from '../services/coverService';
import { ImageWithFallback } from './ImageWithFallback';
import {
  calculatePriceDrop,
  fetchLiveMangaPrices,
  formatCurrencyPrice,
  LivePricesResult,
  prefetchMangaPricesBatch,
} from '../services/priceService';
import {
  getCatalogSeriesLookupKeys,
  getEditorialReferenceSummary,
} from '../data/editorialBaselinePrices';
import { isSupabaseConfigured } from '../lib/supabase.js';
import { useSubtle3DTilt } from '../lib/useSubtle3DTilt';
import {
  buildAffiliateUrl,
  buildFallbackAffiliateSearchUrl,
  STORE_FALLBACK_SEARCH,
} from '../lib/affiliate';
import {
  findSpecialCatalogEntry,
  getSpecialCheapestStore,
  SPECIAL_STORE_META,
  SPECIAL_STORE_ORDER,
} from '../data/specialCatalog';
import { getCatalogSearchAliases } from '../lib/catalogAdapter';
import { scoreCatalogKeywordMatch } from '../lib/mangaSearch';

export type SortOption = 'discount' | 'popularity' | 'price';
export type CatalogFilterCategory = 'Todos' | CatalogCategory;
export type CatalogFilterEditorial = 'Todas' | Editorial;

interface ComparatorSectionProps {
  activeCategory: CatalogFilterCategory;
  onCategoryChange: (category: CatalogFilterCategory) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onResetFilters: () => void;
  onExternalSearch?: (query: string) => void;
  savedIds: string[];
  region?: RegionCode;
  liveCatalogCovers?: Record<number, string>;
  initialShowAll?: boolean;
  onShowAllChange?: (expanded: boolean) => void;
  onToggleSaveCatalog: (item: CatalogMangaItem, coverUrl: string) => void;
  onSelectCatalogManga?: (item: CatalogMangaItem, volumeNumber?: number) => void;
  onTrackOfferClick: (mangaTitle: string, store: string) => void;
  userId?: string | null;
  onOpenAuth?: (mode: 'login' | 'register') => void;
}

const CATEGORY_COUNTS = MANGA_CATALOG.reduce<Record<CatalogCategory, number>>(
  (acc, item) => {
    acc[item.category] = (acc[item.category] || 0) + 1;
    return acc;
  },
  {
    Shōnen: 0,
    Deportes: 0,
    'Comedia Romántica': 0,
    Seinen: 0,
    Shōjo: 0,
    'Acción / Fantasía': 0,
  }
);

const CATEGORY_FILTERS: Array<{
  value: CatalogFilterCategory;
  label: string;
}> = [
  { value: 'Todos', label: `Todos (${MANGA_CATALOG.length})` },
  { value: 'Shōnen', label: `Shōnen (${CATEGORY_COUNTS['Shōnen']})` },
  { value: 'Deportes', label: `Deportes (${CATEGORY_COUNTS['Deportes']})` },
  {
    value: 'Comedia Romántica',
    label: `Comedia Romántica (${CATEGORY_COUNTS['Comedia Romántica']})`,
  },
  { value: 'Seinen', label: `Seinen (${CATEGORY_COUNTS['Seinen']})` },
  { value: 'Shōjo', label: `Shōjo (${CATEGORY_COUNTS['Shōjo']})` },
  {
    value: 'Acción / Fantasía',
    label: `Acción / Fantasía (${CATEGORY_COUNTS['Acción / Fantasía']})`,
  },
];

const EDITORIAL_ORDER: Editorial[] = [
  'Norma',
  'Planeta',
  'Ivrea',
  'Panini',
  'Milky Way',
  'Distrito Manga',
  'Devir',
  'Importación',
];

const EDITORIAL_DISPLAY_LABELS: Record<Editorial, string> = {
  Norma: 'Norma Editorial',
  Planeta: 'Planeta Cómic',
  Ivrea: 'Editorial Ivrea',
  Panini: 'Panini Manga',
  'Milky Way': 'Milky Way Ediciones',
  'Distrito Manga': 'Distrito Manga',
  Devir: 'Devir Manga',
  Importación: 'Importación / Int.',
};

function normalizeSearchText(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function getOfferPriorityScore(item: CatalogMangaItem): number {
  const badge = normalizeSearchText(item.salesBadge);
  const millionsMatch = badge.match(/(\d+(?:[.,]\d+)?)\s*m/);
  if (millionsMatch) {
    return 200 + Math.round(parseFloat(millionsMatch[1].replace(',', '.')));
  }
  if (badge.includes('superventas')) return 170;
  if (badge.includes('top ventas')) return 150;
  if (badge.includes('n. 1') || badge.includes('no 1') || badge.includes('n 1')) return 140;
  if (badge.includes('fenomeno') || badge.includes('exito')) return 125;
  return 100 - Math.min(item.id, 65);
}

interface CatalogMangaCardProps {
  item: CatalogMangaItem;
  index: number;
  region: RegionCode;
  isSaved: boolean;
  batchCoverUrl?: string | null;
  onToggleSave: (item: CatalogMangaItem, coverUrl: string) => void;
  onSelectCatalogManga?: (item: CatalogMangaItem, volumeNumber?: number) => void;
  onTrackBuyClick: (mangaTitle: string, storeName?: string) => void;
  onOfferDropChange?: (itemId: number, discountPct: number) => void;
}

function CatalogMangaCard({
  item,
  index,
  region,
  isSaved,
  batchCoverUrl = null,
  onToggleSave,
  onSelectCatalogManga,
  onTrackBuyClick,
  onOfferDropChange,
}: CatalogMangaCardProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const { surfaceRef, glareRef, tiltHandlers } = useSubtle3DTilt({
    maxTiltDeg: 4,
    scale: 1.025,
    liftPx: 0,
    perspectivePx: 900,
  });
  const cleanTitle = useMemo(() => item.title.replace(/\s*\([^)]*\)/g, '').trim(), [item.title]);
  const initialCachedCover = batchCoverUrl || getCachedCatalogBookCover(item.id) || null;
  const [coverUrl, setCoverUrl] = useState<string | null>(initialCachedCover);
  const [hasRequestedCover, setHasRequestedCover] = useState<boolean>(() =>
    Boolean(initialCachedCover)
  );
  const [isLoadingCover, setIsLoadingCover] = useState<boolean>(() => !initialCachedCover);
  const [healingAttempted, setHealingAttempted] = useState(false);
  const [isVisible, setIsVisible] = useState<boolean>(() => index < 12);
  const [livePrices, setLivePrices] = useState<LivePricesResult>({
    prices: [],
    source: 'none',
  });

  useEffect(() => {
    if (batchCoverUrl && !batchCoverUrl.startsWith('data:')) {
      setCoverUrl(batchCoverUrl);
      setHasRequestedCover(true);
      setIsLoadingCover(false);
    }
  }, [batchCoverUrl]);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || isVisible) return;

    if (typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '750px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [isVisible]);

  // Carga de portada inicial del Tomo 1
  useEffect(() => {
    if (!isVisible || hasRequestedCover) return;

    const controller = new AbortController();
    setIsLoadingCover(true);

    fetchCatalogBookCover(item, controller.signal)
      .then((resolved) => {
        if (!controller.signal.aborted) {
          setCoverUrl(resolved && !resolved.startsWith('data:') ? resolved : null);
          setHasRequestedCover(true);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCoverUrl(null);
          setHasRequestedCover(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingCover(false);
        }
      });

    return () => controller.abort();
  }, [isVisible, hasRequestedCover, item]);

  useEffect(() => {
    if (!isVisible) return;
    const controller = new AbortController();

    fetchLiveMangaPrices({
      keys: getCatalogSeriesLookupKeys(item.id),
      region,
      skipGoogleFallback: true,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          const filtered = res.prices.filter(
            (p) => !p.is_google_fallback && p.medium === 'physical'
          );
          setLivePrices({
            prices: filtered,
            source: filtered.length > 0 ? res.source : 'none',
          });
        }
      })
      .catch(() => {
        // Fallback silencioso a referencia oficial por editorial
      });

    return () => controller.abort();
  }, [isVisible, item.id, region]);

  const handleAllFailed = () => {
    setCoverUrl(null);
    setIsLoadingCover(false);
    if (!healingAttempted) {
      setHealingAttempted(true);
      setHasRequestedCover(false);
    }
  };

  const bestOffer = livePrices.prices[0] ?? null;
  const bestOfferDrop = bestOffer
    ? calculatePriceDrop(bestOffer.current_price, bestOffer.previous_price)
    : { hasDrop: false, discountPct: 0 };

  useEffect(() => {
    if (bestOfferDrop.hasDrop && bestOfferDrop.discountPct > 0) {
      onOfferDropChange?.(item.id, bestOfferDrop.discountPct);
    }
  }, [bestOfferDrop.hasDrop, bestOfferDrop.discountPct, item.id, onOfferDropChange]);

  const specialFixedEntry = useMemo(
    () =>
      region === 'MX'
        ? findSpecialCatalogEntry({
            catalogId: item.id,
            title: cleanTitle,
            volumeNumber: 1,
          })
        : null,
    [region, item.id, cleanTitle]
  );

  const cheapestSpecialStore = useMemo(
    () => (specialFixedEntry ? getSpecialCheapestStore(specialFixedEntry.tiendas) : null),
    [specialFixedEntry]
  );

  const editorialRef = useMemo(
    () =>
      getEditorialReferenceSummary({
        catalogId: item.id,
        seriesTitle: cleanTitle,
        editorial: item.editorial,
        volumeNumber: 1,
        region,
      }),
    [item.id, cleanTitle, item.editorial, region]
  );

  const effectiveBuyUrl =
    bestOffer && bestOffer.product_url
      ? buildAffiliateUrl(bestOffer.product_url, bestOffer.store_id || bestOffer.store_name)
      : specialFixedEntry && cheapestSpecialStore
        ? buildAffiliateUrl(
            specialFixedEntry.tiendas[cheapestSpecialStore].url,
            cheapestSpecialStore
          )
        : buildAffiliateUrl(editorialRef.buyUrl, editorialRef.storeId);
  const effectiveBuyStoreLabel = bestOffer
    ? bestOffer.store_name
    : specialFixedEntry && cheapestSpecialStore
      ? SPECIAL_STORE_META[cheapestSpecialStore].label
      : editorialRef.storeName;
  const animateStaggerDelay = index >= 5 ? Math.min(index - 5, 10) * 0.02 : 0;

  return (
    <motion.article
      ref={cardRef}
      initial={index >= 5 ? { opacity: 0, y: 10 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: animateStaggerDelay, ease: [0.16, 1, 0.3, 1] }}
      className="group flex flex-col justify-between rounded-xl border border-white/10 bg-[#121222]/85 p-2 backdrop-blur-md transition-[border-color,background-color,box-shadow] duration-200 hover:border-[#7C3AED]/60 hover:bg-[#16162A] hover:shadow-[0_14px_34px_rgba(124,58,237,0.18)] sm:rounded-2xl sm:p-2.5"
    >
      <div>
        {/* Portada limpia (más compacta en móvil) con guardado en esquina y categoría/editorial abajo */}
        <div
          ref={surfaceRef}
          {...tiltHandlers}
          onClick={() => onSelectCatalogManga?.(item, 1)}
          role={onSelectCatalogManga ? 'button' : undefined}
          tabIndex={onSelectCatalogManga ? 0 : undefined}
          onKeyDown={(e) => {
            if (onSelectCatalogManga && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onSelectCatalogManga(item, 1);
            }
          }}
          aria-label={onSelectCatalogManga ? `Ver todos los tomos de ${item.title}` : undefined}
          className={`relative aspect-[4/5] w-full overflow-hidden rounded-lg border border-white/10 bg-[#0B0B14] shadow-inner transition-shadow duration-300 group-hover:border-violet-400/45 group-hover:shadow-[0_14px_30px_rgba(124,58,237,0.28)] sm:aspect-[3/4] sm:rounded-xl ${
            onSelectCatalogManga ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]' : ''
          }`}
        >
          <ImageWithFallback
            key={`${item.id}-card-vol-1`}
            src={coverUrl}
            fallbackUrls={[getCachedCatalogBookCover(item.id)].filter(
              (u): u is string => Boolean(u && u !== coverUrl)
            )}
            alt={`Portada de ${item.title}`}
            title={cleanTitle}
            subtitle={item.category}
            volumeNumber={1}
            externalLoading={isLoadingCover}
            loading={index < 12 ? 'eager' : 'lazy'}
            fetchPriority={index < 6 ? 'high' : 'auto'}
            minWidth={100}
            minHeight={100}
            onAllFailed={handleAllFailed}
          />

          <div
            ref={glareRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200"
          />

          {bestOffer && bestOfferDrop.hasDrop && (
            <span className="absolute left-1.5 top-1.5 z-20 inline-flex items-center gap-0.5 rounded-md border border-emerald-400/70 bg-gradient-to-r from-[#7C3AED]/95 to-emerald-500/90 px-1 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-white shadow-[0_0_16px_rgba(16,185,129,0.45)] backdrop-blur-md sm:left-2 sm:top-2 sm:gap-1 sm:px-1.5 sm:text-[10px]">
              <TrendingDown className="h-2.5 w-2.5 shrink-0 text-emerald-200 sm:h-3 sm:w-3" aria-hidden="true" />
              <span>
                <span className="hidden sm:inline">¡Bajó! </span>-{bestOfferDrop.discountPct}%
              </span>
            </span>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(item, coverUrl || '');
            }}
            title={isSaved ? 'Quitar de Mi Vault' : 'Guardar en Mi Vault'}
            aria-label={
              isSaved
                ? `Quitar ${item.title} de Mi Vault`
                : `Guardar ${item.title} en Mi Vault`
            }
            aria-pressed={isSaved}
            className={`absolute right-1.5 top-1.5 z-20 flex h-7 w-7 items-center justify-center rounded-lg border backdrop-blur-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:right-2 sm:top-2 sm:h-8 sm:w-8 ${
              isSaved
                ? 'border-[#7C3AED] bg-[#7C3AED] text-white shadow-[0_0_14px_rgba(124,58,237,0.65)]'
                : 'border-white/15 bg-[#0B0B14]/80 text-gray-200 hover:border-[#7C3AED]/70 hover:bg-[#7C3AED]/30 hover:text-white'
            }`}
          >
            <Bookmark className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${isSaved ? 'fill-white' : ''}`} aria-hidden="true" />
          </button>

          {/* Categoría y editorial dentro de la portada */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col justify-end bg-gradient-to-t from-[#070610]/95 via-[#070610]/70 to-transparent px-2 pb-1.5 pt-6 sm:px-2.5 sm:pb-2 sm:pt-8">
            <div className="flex items-center justify-between gap-1 sm:gap-1.5">
              <p className="truncate text-[9px] font-extrabold uppercase tracking-wider text-violet-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] sm:text-[10px]">
                {item.category}
              </p>
              <span className="shrink-0 text-[9px] font-bold uppercase tracking-wide text-sky-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] sm:text-[10px]">
                {item.editorial}
              </span>
            </div>
            <p className="mt-0.5 hidden truncate text-[10px] font-semibold text-emerald-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] sm:block">
              {item.salesBadge}
            </p>
          </div>
        </div>

        {/* Título y autor */}
        <div className="mt-1.5 sm:mt-2">
          {onSelectCatalogManga ? (
            <button
              type="button"
              onClick={() => onSelectCatalogManga(item, 1)}
              className="w-full rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              <h3 className="font-display line-clamp-1 text-[12px] font-extrabold uppercase leading-tight tracking-wide text-white transition-colors group-hover:text-violet-200 sm:line-clamp-2 sm:min-h-[2.15rem] sm:text-[13px]">
                {item.title}
              </h3>
            </button>
          ) : (
            <h3 className="font-display line-clamp-1 text-[12px] font-extrabold uppercase leading-tight tracking-wide text-white transition-colors group-hover:text-violet-200 sm:line-clamp-2 sm:min-h-[2.15rem] sm:text-[13px]">
              {item.title}
            </h3>
          )}
          <p className="mt-0.5 line-clamp-1 text-[10px] text-[#9CA3AF] sm:text-[11px]">{item.creator}</p>
        </div>
      </div>

      {/* Precio y acciones compactas */}
      <div className="mt-2 flex flex-col gap-1.5 border-t border-white/10 pt-2">
        <div className="flex items-center justify-between gap-1 px-0.5 text-[10.5px] sm:gap-1.5 sm:text-[11px]">
          {bestOffer ? (
            <>
              <span
                title={`Precio verificado en ${bestOffer.store_name}`}
                className="font-mono-nums inline-flex shrink-0 items-center gap-1 font-extrabold text-emerald-300"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
                <span>{formatCurrencyPrice(bestOffer.current_price, bestOffer.currency)}</span>
              </span>
              <span className="truncate text-[9.5px] font-medium text-emerald-200/80 sm:text-[10px]">
                {bestOffer.store_name}
              </span>
            </>
          ) : specialFixedEntry && cheapestSpecialStore ? (
            <>
              <span
                title={`Precio verificado en ${SPECIAL_STORE_META[cheapestSpecialStore].label}`}
                className="font-mono-nums inline-flex shrink-0 items-center gap-1 font-extrabold text-emerald-300"
              >
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
                <span>
                  {formatCurrencyPrice(
                    specialFixedEntry.tiendas[cheapestSpecialStore].precio,
                    'MXN'
                  )}
                </span>
              </span>
              <span className="truncate text-[9.5px] font-medium text-emerald-200/80 sm:text-[10px]">
                {SPECIAL_STORE_META[cheapestSpecialStore].label}
              </span>
            </>
          ) : (
            <>
              <span
                title={`Precio de referencia PVP (${item.editorial})`}
                className="font-mono-nums inline-flex shrink-0 items-center gap-1 font-bold text-violet-200"
              >
                <span className="text-[9px] font-semibold uppercase text-violet-300/85">Ref.</span>
                <span>{formatCurrencyPrice(editorialRef.price, editorialRef.currency)}</span>
              </span>
              <span className="truncate text-[9.5px] font-medium text-[#9CA3AF] sm:text-[10px]">
                PVP {item.editorial}
              </span>
            </>
          )}
        </div>

        <div className={`grid gap-1.5 ${onSelectCatalogManga ? 'grid-cols-[auto_1fr] sm:grid-cols-2' : 'grid-cols-1'}`}>
          {onSelectCatalogManga && (
            <button
              type="button"
              onClick={() => onSelectCatalogManga(item, 1)}
              aria-label={`Ver tomos de ${item.title}`}
              title="Ver tomos"
              className="inline-flex h-8 w-8 items-center justify-center gap-1 rounded-lg border border-violet-400/40 bg-[#7C3AED]/15 text-[11px] font-bold text-violet-100 transition-colors hover:border-violet-400 hover:bg-[#7C3AED]/30 hover:text-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:h-[34px] sm:w-auto sm:px-2"
            >
              <Layers className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
              <span className="hidden sm:inline">Ver tomos</span>
            </button>
          )}

          <a
            href={effectiveBuyUrl}
            target="_blank"
            rel="nofollow sponsored noopener noreferrer"
            onClick={() => onTrackBuyClick(item.title, effectiveBuyStoreLabel)}
            aria-label={`Comprar ${item.title}`}
            className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-[#7C3AED] px-2 text-[11px] font-bold text-white shadow-[0_0_16px_rgba(124,58,237,0.35)] transition-colors hover:bg-[#6D28D9] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:h-[34px]"
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Comprar</span>
          </a>
        </div>
      </div>
    </motion.article>
  );
}

export function ComparatorSection({
  activeCategory,
  onCategoryChange,
  searchQuery,
  onSearchChange,
  onResetFilters,
  onExternalSearch,
  savedIds,
  region = 'LATAM',
  liveCatalogCovers = {},
  initialShowAll = false,
  onShowAllChange,
  onToggleSaveCatalog,
  onSelectCatalogManga,
  onTrackOfferClick,
  userId = null,
  onOpenAuth,
}: ComparatorSectionProps) {
  const [showAllMangas, setShowAllMangas] = useState(initialShowAll);
  const [activeEditorial, setActiveEditorial] = useState<CatalogFilterEditorial>('Todas');
  const [bestDealsOnly, setBestDealsOnly] = useState(false);
  const [liveDropsById, setLiveDropsById] = useState<Record<number, number>>({});
  const [genreMenuOpen, setGenreMenuOpen] = useState(false);
  const [editorialMenuOpen, setEditorialMenuOpen] = useState(false);
  const genreDropdownRef = useRef<HTMLDivElement>(null);
  const desktopGenreDropdownRef = useRef<HTMLDivElement>(null);
  const desktopEditorialDropdownRef = useRef<HTMLDivElement>(null);
  const mobileEditorialDropdownRef = useRef<HTMLDivElement>(null);
  const catalogSearchInputRef = useRef<HTMLInputElement>(null);
  const catalogResultsRef = useRef<HTMLDivElement>(null);
  const prevFilterRef = useRef(
    `${activeCategory}|${activeEditorial}|${searchQuery}|${bestDealsOnly}`
  );

  useEffect(() => {
    if (!genreMenuOpen && !editorialMenuOpen) return;
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (genreMenuOpen) {
        const insideDesktopGenre = desktopGenreDropdownRef.current?.contains(target);
        const insideMobileGenre = genreDropdownRef.current?.contains(target);
        if (!insideDesktopGenre && !insideMobileGenre) {
          setGenreMenuOpen(false);
        }
      }
      if (editorialMenuOpen) {
        const insideDesktop = desktopEditorialDropdownRef.current?.contains(target);
        const insideMobile = mobileEditorialDropdownRef.current?.contains(target);
        if (!insideDesktop && !insideMobile) {
          setEditorialMenuOpen(false);
        }
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setGenreMenuOpen(false);
        setEditorialMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [genreMenuOpen, editorialMenuOpen]);

  const handleOfferDropChange = useCallback((itemId: number, discountPct: number) => {
    setLiveDropsById((prev) =>
      prev[itemId] === discountPct ? prev : { ...prev, [itemId]: discountPct }
    );
  }, []);

  useEffect(() => {
    const nextFilterKey = `${activeCategory}|${activeEditorial}|${searchQuery}|${bestDealsOnly}`;
    if (prevFilterRef.current !== nextFilterKey) {
      prevFilterRef.current = nextFilterKey;
      setShowAllMangas(false);
      onShowAllChange?.(false);
    }
  }, [activeCategory, activeEditorial, searchQuery, bestDealsOnly, onShowAllChange]);

  useEffect(() => {
    if (initialShowAll && userId) {
      setShowAllMangas(true);
    }
  }, [initialShowAll, userId]);

  const editorialFilterOptions = useMemo(() => {
    const cleanQuery = searchQuery.trim();
    const baseItems = MANGA_CATALOG.filter((item) => {
      if (activeCategory !== 'Todos' && item.category !== activeCategory) {
        return false;
      }
      if (!cleanQuery) return true;
      const meta = `${item.creator} ${item.category} ${item.editorial} ${item.salesBadge}`;
      return Boolean(
        scoreCatalogKeywordMatch(item.title, getCatalogSearchAliases(item), meta, cleanQuery)
      );
    });

    const counts = baseItems.reduce<Record<string, number>>((acc, item) => {
      acc[item.editorial] = (acc[item.editorial] || 0) + 1;
      return acc;
    }, {});

    return [
      {
        value: 'Todas' as CatalogFilterEditorial,
        label: 'Todas las editoriales',
        shortLabel: 'Editorial',
        count: baseItems.length,
      },
      ...EDITORIAL_ORDER.map((editorial) => ({
        value: editorial as CatalogFilterEditorial,
        label: EDITORIAL_DISPLAY_LABELS[editorial],
        shortLabel: editorial,
        count: counts[editorial] || 0,
      })),
    ];
  }, [activeCategory, searchQuery]);

  const filteredItems = useMemo(() => {
    const cleanQuery = searchQuery.trim();

    const scoredEntries: Array<{ item: CatalogMangaItem; score: number }> = [];
    for (const item of MANGA_CATALOG) {
      if (activeCategory !== 'Todos' && item.category !== activeCategory) {
        continue;
      }
      if (activeEditorial !== 'Todas' && item.editorial !== activeEditorial) {
        continue;
      }

      if (!cleanQuery) {
        scoredEntries.push({ item, score: 0 });
        continue;
      }

      const meta = `${item.creator} ${item.category} ${item.editorial} ${item.salesBadge}`;
      const hit = scoreCatalogKeywordMatch(
        item.title,
        getCatalogSearchAliases(item),
        meta,
        cleanQuery
      );
      if (hit) {
        scoredEntries.push({ item, score: hit.score });
      }
    }

    if (bestDealsOnly) {
      return [...scoredEntries]
        .sort((a, b) => {
          if (cleanQuery && b.score !== a.score) return b.score - a.score;
          const dropA = liveDropsById[a.item.id] ?? 0;
          const dropB = liveDropsById[b.item.id] ?? 0;
          const scoreA = dropA * 10000 + getOfferPriorityScore(a.item);
          const scoreB = dropB * 10000 + getOfferPriorityScore(b.item);
          return scoreB - scoreA;
        })
        .map((e) => e.item);
    }

    if (cleanQuery) {
      return [...scoredEntries]
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          return getOfferPriorityScore(b.item) - getOfferPriorityScore(a.item);
        })
        .map((e) => e.item);
    }

    return scoredEntries.map((e) => e.item);
  }, [activeCategory, activeEditorial, searchQuery, bestDealsOnly, liveDropsById]);

  const displayedItems = useMemo(
    () => (showAllMangas ? filteredItems : filteredItems.slice(0, 5)),
    [showAllMangas, filteredItems]
  );

  useEffect(() => {
    if (!isSupabaseConfigured || displayedItems.length === 0) return;
    const controller = new AbortController();
    const batchKeys = displayedItems.flatMap((it) => getCatalogSeriesLookupKeys(it.id));
    void prefetchMangaPricesBatch(batchKeys, controller.signal).catch(() => {
      // Silenciar cancelación al cambiar de filtro o desmontar
    });
    return () => controller.abort();
  }, [displayedItems]);

  const hasMore = filteredItems.length > 5;
  const hasActiveFilters =
    activeCategory !== 'Todos' ||
    activeEditorial !== 'Todas' ||
    searchQuery.trim() !== '' ||
    bestDealsOnly;

  const handleClearAllFilters = () => {
    setActiveEditorial('Todas');
    setEditorialMenuOpen(false);
    setGenreMenuOpen(false);
    setBestDealsOnly(false);
    onResetFilters();
  };

  const handleCatalogSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    catalogSearchInputRef.current?.blur();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setGenreMenuOpen(false);
    setEditorialMenuOpen(false);
    window.setTimeout(() => {
      catalogResultsRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 120);
  };

  return (
    <section
      id="comparativas"
      className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16"
    >
      {/* Encabezado */}
      <div className="mb-6 flex flex-col gap-4 md:mb-8 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-violet-400">
            Catálogo · {MANGA_CATALOG.length} Esenciales
          </p>
          <h2 className="font-display mt-1.5 text-2xl font-extrabold uppercase tracking-tight text-white sm:text-4xl">
            Mangas destacados
          </h2>
          <p className="mt-1 text-xs text-[#9CA3AF] sm:text-sm">
            Mostrando{' '}
            <span className="font-mono-nums font-semibold text-white">
              {displayedItems.length}
            </span>{' '}
            de <span className="font-mono-nums font-semibold text-white">{filteredItems.length}</span>
            {activeEditorial !== 'Todas' && (
              <span className="ml-2 font-semibold text-sky-300">
                · {EDITORIAL_DISPLAY_LABELS[activeEditorial]}
              </span>
            )}
            {bestDealsOnly && (
              <span className="ml-2 text-amber-300 font-semibold">
                · Mejores ofertas primero
              </span>
            )}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[#9CA3AF] sm:text-[11px]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              <span>Verificado en tienda</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" aria-hidden="true" />
              <span>Ref. PVP editorial</span>
            </span>
          </div>
        </div>

        {/* Buscador instantáneo local */}
        <form
          onSubmit={handleCatalogSearchSubmit}
          role="search"
          aria-label="Filtrar catálogo de mangas"
          className="relative w-full md:w-80 lg:w-96"
        >
          <label htmlFor="catalog-instant-search" className="sr-only">
            Filtrar catálogo por título, autor, categoría o editorial
          </label>
          <button
            type="submit"
            aria-label="Buscar en el catálogo"
            className="absolute left-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-violet-300 transition-colors hover:bg-[#7C3AED]/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
          <input
            ref={catalogSearchInputRef}
            id="catalog-instant-search"
            type="search"
            enterKeyHint="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filtrar por título, autor o editorial..."
            className="h-11 w-full rounded-xl border border-white/15 bg-[#131325] pl-10 pr-9 text-sm text-white placeholder-[#9CA3AF] transition-colors focus:border-[#7C3AED] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/40 [&::-webkit-search-cancel-button]:appearance-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Limpiar filtro del catálogo"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-gray-400 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </form>
      </div>

      {/* Filtros por categoría y editorial oficial */}
      <div className="relative z-30 mb-6 rounded-2xl border border-white/10 bg-white/5 p-3 backdrop-blur-md sm:mb-8 md:p-4">
        {/* Vista responsiva (< md): selectores "Géneros" + "Editorial" + "Mejores ofertas" + reiniciar */}
        <div className="flex flex-col gap-2 md:hidden">
          <div className="grid grid-cols-2 gap-2">
            <div ref={genreDropdownRef} className="relative min-w-0">
              <button
                type="button"
                onClick={() => {
                  setEditorialMenuOpen(false);
                  setGenreMenuOpen((prev) => !prev);
                }}
                aria-expanded={genreMenuOpen}
                aria-haspopup="listbox"
                className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                  activeCategory !== 'Todos' || genreMenuOpen
                    ? 'border-[#7C3AED] bg-[#7C3AED]/20 text-white shadow-[0_0_16px_rgba(124,58,237,0.28)]'
                    : 'border-white/12 bg-[#0B0B14]/75 text-gray-200 hover:border-violet-400/40 hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Tags className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
                  <span className="truncate">
                    {activeCategory === 'Todos' ? 'Géneros' : activeCategory}
                  </span>
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-gray-300 transition-transform duration-200 ${
                    genreMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              <AnimatePresence>
                {genreMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    role="listbox"
                    aria-label="Seleccionar género del catálogo"
                    className="absolute left-0 top-full z-50 mt-2 w-60 rounded-xl border border-white/15 bg-[#121224]/98 p-1.5 shadow-[0_20px_48px_rgba(0,0,0,0.85)] backdrop-blur-xl"
                  >
                    {CATEGORY_FILTERS.map((cat) => {
                      const active = activeCategory === cat.value;
                      return (
                        <button
                          key={`mobile-cat-${cat.value}`}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            onCategoryChange(cat.value);
                            setGenreMenuOpen(false);
                          }}
                          className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-[#7C3AED]/25 text-white'
                              : 'text-gray-300 hover:bg-white/[0.06] hover:text-white'
                          }`}
                        >
                          <span className="truncate">{cat.label}</span>
                          {active && (
                            <Check className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div ref={mobileEditorialDropdownRef} className="relative min-w-0">
              <button
                type="button"
                onClick={() => {
                  setGenreMenuOpen(false);
                  setEditorialMenuOpen((prev) => !prev);
                }}
                aria-expanded={editorialMenuOpen}
                aria-haspopup="listbox"
                aria-label="Filtrar catálogo por editorial oficial"
                className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                  activeEditorial !== 'Todas' || editorialMenuOpen
                    ? 'border-[#7C3AED] bg-[#7C3AED]/20 text-white shadow-[0_0_16px_rgba(124,58,237,0.28)]'
                    : 'border-white/12 bg-[#0B0B14]/75 text-gray-200 hover:border-violet-400/40 hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Building2 className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                  <span className="truncate">
                    {activeEditorial === 'Todas' ? 'Editorial' : activeEditorial}
                  </span>
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-gray-300 transition-transform duration-200 ${
                    editorialMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              <AnimatePresence>
                {editorialMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    role="listbox"
                    aria-label="Seleccionar editorial oficial"
                    className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-white/15 bg-[#121224]/98 p-1.5 shadow-[0_20px_48px_rgba(0,0,0,0.85)] backdrop-blur-xl"
                  >
                    {editorialFilterOptions.map((opt) => {
                      const active = activeEditorial === opt.value;
                      return (
                        <button
                          key={`mobile-ed-${opt.value}`}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            setActiveEditorial(opt.value);
                            setEditorialMenuOpen(false);
                          }}
                          className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-[#7C3AED]/25 text-white'
                              : opt.count === 0
                                ? 'text-gray-500 hover:bg-white/[0.04] hover:text-gray-300'
                                : 'text-gray-300 hover:bg-white/[0.06] hover:text-white'
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            <span className="font-mono-nums text-[11px] text-gray-400">
                              {opt.count}
                            </span>
                            {active && (
                              <Check className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setBestDealsOnly((prev) => !prev)}
              aria-pressed={bestDealsOnly}
              className={`group/deals inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold tracking-wide transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
                bestDealsOnly
                  ? 'border-amber-300/90 bg-gradient-to-r from-amber-500 via-fuchsia-600 to-[#7C3AED] text-white shadow-[0_0_20px_rgba(245,158,11,0.5)]'
                  : 'border-fuchsia-400/55 bg-gradient-to-r from-[#7C3AED] via-fuchsia-600 to-amber-500 text-white shadow-[0_0_16px_rgba(168,85,247,0.4)] hover:brightness-110'
              }`}
            >
              <Flame
                className="h-3.5 w-3.5 shrink-0 fill-amber-200 text-amber-100"
                aria-hidden="true"
              />
              <span>Mejores ofertas</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                aria-label="Limpiar filtros del catálogo"
                title="Limpiar filtros"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-gray-300 transition-colors hover:border-violet-400/40 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Vista escritorio (md+): botón Géneros a la izquierda con ventana animada + editorial y ofertas a la derecha */}
        <div className="hidden md:flex md:flex-row md:items-center md:justify-between md:gap-3">
          <div ref={desktopGenreDropdownRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditorialMenuOpen(false);
                setGenreMenuOpen((prev) => !prev);
              }}
              aria-expanded={genreMenuOpen}
              aria-haspopup="listbox"
              aria-label="Filtrar catálogo por género"
              className={`inline-flex min-h-[38px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                activeCategory !== 'Todos' || genreMenuOpen
                  ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white shadow-[0_0_18px_rgba(124,58,237,0.35)]'
                  : 'border-white/10 bg-[#0B0B14]/70 text-gray-200 hover:border-violet-400/40 hover:text-white'
              }`}
            >
              <Tags className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
              <span>
                {activeCategory === 'Todos' ? 'Géneros' : `Género: ${activeCategory}`}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-gray-300 transition-transform duration-200 ${
                  genreMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            <AnimatePresence>
              {genreMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  role="listbox"
                  aria-label="Seleccionar género del catálogo"
                  className="absolute left-0 top-full z-50 mt-2 w-64 origin-top-left rounded-xl border border-white/15 bg-[#121224]/98 p-1.5 shadow-[0_20px_48px_rgba(0,0,0,0.85)] backdrop-blur-xl"
                >
                  {CATEGORY_FILTERS.map((cat) => {
                    const active = activeCategory === cat.value;
                    return (
                      <button
                        key={`desktop-cat-${cat.value}`}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          onCategoryChange(cat.value);
                          setGenreMenuOpen(false);
                        }}
                        className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[#7C3AED]/25 text-white'
                            : 'text-gray-300 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span className="truncate">{cat.label}</span>
                        {active && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="flex flex-wrap items-center gap-2 md:ml-auto shrink-0">
            <div ref={desktopEditorialDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setGenreMenuOpen(false);
                  setEditorialMenuOpen((prev) => !prev);
                }}
                aria-expanded={editorialMenuOpen}
                aria-haspopup="listbox"
                aria-label="Filtrar catálogo por editorial oficial"
                className={`inline-flex min-h-[38px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                  activeEditorial !== 'Todas' || editorialMenuOpen
                    ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white shadow-[0_0_18px_rgba(124,58,237,0.35)]'
                    : 'border-white/10 bg-[#0B0B14]/70 text-gray-200 hover:border-violet-400/40 hover:text-white'
                }`}
              >
                <Building2 className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                <span>
                  {activeEditorial === 'Todas'
                    ? 'Editorial: Todas'
                    : `Editorial: ${activeEditorial}`}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-gray-300 transition-transform duration-200 ${
                    editorialMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              <AnimatePresence>
                {editorialMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    role="listbox"
                    aria-label="Seleccionar editorial oficial del catálogo"
                    className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-white/15 bg-[#121224]/98 p-1.5 shadow-[0_20px_48px_rgba(0,0,0,0.85)] backdrop-blur-xl"
                  >
                    {editorialFilterOptions.map((opt) => {
                      const active = activeEditorial === opt.value;
                      return (
                        <button
                          key={`desktop-ed-${opt.value}`}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            setActiveEditorial(opt.value);
                            setEditorialMenuOpen(false);
                          }}
                          className={`flex min-h-[36px] w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-[#7C3AED]/25 text-white'
                              : opt.count === 0
                                ? 'text-gray-500 hover:bg-white/[0.04] hover:text-gray-300'
                                : 'text-gray-300 hover:bg-white/[0.06] hover:text-white'
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            <span className="font-mono-nums text-[11px] text-gray-400">
                              {opt.count}
                            </span>
                            {active && (
                              <Check className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-gray-300 transition-colors hover:border-violet-400/40 hover:text-white whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Limpiar filtros</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setBestDealsOnly((prev) => !prev)}
              aria-pressed={bestDealsOnly}
              className={`group/deals inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-extrabold tracking-wide transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
                bestDealsOnly
                  ? 'border-amber-300/90 bg-gradient-to-r from-amber-500 via-fuchsia-600 to-[#7C3AED] text-white shadow-[0_0_24px_rgba(245,158,11,0.55)]'
                  : 'border-fuchsia-400/55 bg-gradient-to-r from-[#7C3AED] via-fuchsia-600 to-amber-500 text-white shadow-[0_0_20px_rgba(168,85,247,0.45)] hover:brightness-110 hover:shadow-[0_0_26px_rgba(245,158,11,0.55)]'
              }`}
            >
              <Flame
                className="h-3.5 w-3.5 shrink-0 fill-amber-200 text-amber-100 transition-transform duration-200 group-hover/deals:scale-110"
                aria-hidden="true"
              />
              <span>Mejores ofertas</span>
              {bestDealsOnly && (
                <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                  Activo
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Cuadrícula del catálogo */}
      <div ref={catalogResultsRef} className="scroll-mt-24">
        {filteredItems.length === 0 ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-10 text-center backdrop-blur-md sm:px-6 sm:py-16"
        >
          <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-400/35 bg-[#7C3AED]/15 shadow-[0_0_24px_rgba(124,58,237,0.22)]">
            <Sparkles className="h-6 w-6 text-violet-300" aria-hidden="true" />
          </div>
          <h3 className="text-base font-bold text-white sm:text-lg">
            {activeEditorial !== 'Todas' && !searchQuery.trim()
              ? `No hay títulos de ${EDITORIAL_DISPLAY_LABELS[activeEditorial]} aquí`
              : `Sin resultados en el catálogo`}
          </h3>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
            {activeEditorial !== 'Todas' && !searchQuery.trim()
              ? 'Prueba otra editorial o limpia los filtros para volver a ver todo el catálogo.'
              : 'Revisa la ortografía, limpia los filtros o busca este título directamente en tiendas.'}
          </p>

          {searchQuery.trim() && (
            <div className="mt-4 w-full max-w-2xl rounded-xl border border-[#7C3AED]/35 bg-[#0B0B14]/80 p-3.5 sm:mt-5 sm:p-4">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-violet-300 sm:text-xs">
                Consultar precio en tiendas
              </p>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:mt-3 sm:grid-cols-3">
                {SPECIAL_STORE_ORDER.map((storeKey) => {
                  const storeLabel = STORE_FALLBACK_SEARCH[storeKey].nombre;
                  const href = buildFallbackAffiliateSearchUrl(
                    storeKey,
                    searchQuery.trim()
                  );
                  return (
                    <a
                      key={storeKey}
                      href={href}
                      target="_blank"
                      rel="nofollow sponsored noopener noreferrer"
                      onClick={() => onTrackOfferClick(searchQuery.trim(), storeLabel)}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-violet-400/40 bg-[#7C3AED]/20 px-3 py-2 text-xs font-bold text-white transition-colors hover:border-violet-300 hover:bg-[#7C3AED]/35"
                    >
                      <span>{storeLabel}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-violet-200" aria-hidden="true" />
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-4 flex w-full max-w-md flex-col gap-2.5 sm:mt-5 sm:w-auto sm:max-w-none sm:flex-row sm:flex-wrap sm:justify-center sm:gap-3">
            {searchQuery.trim() && onExternalSearch && (
              <button
                type="button"
                onClick={() => onExternalSearch(searchQuery.trim())}
                className="min-h-[44px] w-full rounded-xl bg-[#7C3AED] px-5 py-2.5 text-xs font-bold text-white shadow-[0_0_18px_rgba(124,58,237,0.45)] transition-colors hover:bg-[#6D28D9] sm:w-auto"
              >
                Buscar “{searchQuery.trim()}” fuera del catálogo
              </button>
            )}
            <button
              type="button"
              onClick={handleClearAllFilters}
              className="min-h-[44px] w-full rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-white/10 sm:w-auto"
            >
              Limpiar filtros
            </button>
          </div>
        </motion.div>
      ) : (
        <>
          <div className="relative z-0 grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3 lg:grid-cols-5">
            {displayedItems.map((item, idx) => (
              <CatalogMangaCard
                key={item.id}
                item={item}
                index={idx}
                region={region}
                isSaved={savedIds.includes(`catalog-${item.id}`)}
                batchCoverUrl={liveCatalogCovers[item.id] || null}
                onToggleSave={onToggleSaveCatalog}
                onSelectCatalogManga={onSelectCatalogManga}
                onTrackBuyClick={(title, store = 'Amazon') => onTrackOfferClick(title, store)}
                onOfferDropChange={handleOfferDropChange}
              />
            ))}
          </div>

          {hasMore && !showAllMangas && (
            <div className="mt-8 text-center">
              <button
                type="button"
                onClick={() => {
                  if (!userId) {
                    onOpenAuth?.('login');
                  } else {
                    setShowAllMangas(true);
                    onShowAllChange?.(true);
                  }
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-[0_0_20px_rgba(124,58,237,0.4)] transition-all hover:from-violet-500 hover:to-indigo-500 hover:shadow-[0_0_26px_rgba(124,58,237,0.65)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              >
                <span>Ver más mangas</span>
                <span className="font-mono-nums text-xs text-violet-200">
                  ({filteredItems.length - 5} más)
                </span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </button>
              {!userId && (
                <p className="mt-2 text-xs text-gray-400">
                  Inicia sesión para ver todos los mangas de esta categoría.
                </p>
              )}
            </div>
          )}

          {hasMore && showAllMangas && (
            <div className="mt-8 text-center">
              <button
                type="button"
                onClick={() => {
                  setShowAllMangas(false);
                  onShowAllChange?.(false);
                  document
                    .getElementById('comparativas')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-semibold text-gray-200 transition-colors hover:border-violet-400/50 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              >
                <ChevronUp className="h-4 w-4 text-violet-300" aria-hidden="true" />
                <span>Mostrar menos</span>
              </button>
            </div>
          )}
        </>
        )}
      </div>
    </section>
  );
}
