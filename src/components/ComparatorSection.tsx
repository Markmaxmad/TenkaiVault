import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Bookmark,
  Clock,
  Layers,
  RotateCcw,
  Search,
  ShoppingBag,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  CatalogCategory,
  CatalogMangaItem,
  MANGA_CATALOG,
} from '../data/mangaCatalog';
import {
  appendImageProxyFallbacks,
  fetchCatalogBookCover,
  getCachedCatalogBookCover,
} from '../services/coverService';
import {
  calculatePriceDrop,
  fetchLiveMangaPrices,
  formatCurrencyPrice,
  formatRelativeHours,
  LivePricesResult,
  prefetchMangaPricesBatch,
} from '../services/priceService';
import { isSupabaseConfigured } from '../lib/supabase.js';
import { useSubtle3DTilt } from '../lib/useSubtle3DTilt';

export type SortOption = 'discount' | 'popularity' | 'price';
export type CatalogFilterCategory = 'Todos' | CatalogCategory;

interface ComparatorSectionProps {
  activeCategory: CatalogFilterCategory;
  onCategoryChange: (category: CatalogFilterCategory) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onResetFilters: () => void;
  onExternalSearch?: (query: string) => void;
  savedIds: string[];
  liveCatalogCovers?: Record<number, string>;
  initialShowAll?: boolean;
  onShowAllChange?: (expanded: boolean) => void;
  onToggleSaveCatalog: (item: CatalogMangaItem, coverUrl: string) => void;
  onSelectCatalogManga?: (item: CatalogMangaItem) => void;
  onTrackOfferClick: (mangaTitle: string, store: string) => void;
  userId?: string | null;
  onOpenAuth?: (mode: 'login' | 'register') => void;
}

const CATEGORY_FILTERS: Array<{
  value: CatalogFilterCategory;
  label: string;
}> = [
  { value: 'Todos', label: 'Todos (50)' },
  { value: 'Shōnen', label: 'Shōnen (20)' },
  { value: 'Deportes', label: 'Deportes (15)' },
  { value: 'Comedia Romántica', label: 'Comedia Romántica (15)' },
];

function normalizeSearchText(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function getCategoryBadgeClasses(category: CatalogCategory): string {
  switch (category) {
    case 'Shōnen':
      return 'border-violet-400/35 bg-[#7C3AED]/20 text-violet-200';
    case 'Deportes':
      return 'border-indigo-400/35 bg-indigo-500/20 text-indigo-200';
    case 'Comedia Romántica':
      return 'border-fuchsia-400/35 bg-fuchsia-500/20 text-fuchsia-200';
  }
}

interface CatalogMangaCardProps {
  item: CatalogMangaItem;
  isSaved: boolean;
  batchCoverUrl?: string | null;
  onToggleSave: (item: CatalogMangaItem, coverUrl: string) => void;
  onSelectCatalogManga?: (item: CatalogMangaItem) => void;
  onTrackBuyClick: (mangaTitle: string) => void;
}

function CatalogMangaCard({
  item,
  isSaved,
  batchCoverUrl = null,
  onToggleSave,
  onSelectCatalogManga,
  onTrackBuyClick,
}: CatalogMangaCardProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const { surfaceRef, glareRef, tiltHandlers } = useSubtle3DTilt({
    maxTiltDeg: 4.5,
    scale: 1.03,
    liftPx: 0,
    perspectivePx: 900,
  });
  const initialCachedCover = batchCoverUrl || getCachedCatalogBookCover(item.id) || null;
  const [coverUrl, setCoverUrl] = useState<string | null>(initialCachedCover);
  const [hasRequestedCover, setHasRequestedCover] = useState<boolean>(() =>
    Boolean(initialCachedCover)
  );
  const [isLoadingCover, setIsLoadingCover] = useState<boolean>(() => !initialCachedCover);
  const [healingAttempted, setHealingAttempted] = useState(false);
  const [attemptIdx, setAttemptIdx] = useState(0);
  const [isVisible, setIsVisible] = useState<boolean>(false);
  const [livePrices, setLivePrices] = useState<LivePricesResult>({
    prices: [],
    source: 'none',
  });
  const [loadingPrices, setLoadingPrices] = useState<boolean>(false);

  const coverChain = useMemo(() => appendImageProxyFallbacks([coverUrl]), [coverUrl]);
  const activeCoverUrl = coverChain[attemptIdx] || null;

  useEffect(() => {
    setAttemptIdx(0);
  }, [coverChain]);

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
      { rootMargin: '240px 0px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [isVisible]);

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
    setLoadingPrices(true);

    fetchLiveMangaPrices({
      keys: [`catalog-${item.id}`, String(item.id)],
      fallbackQuery: item.googleBooksQuery,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setLivePrices(res);
        }
      })
      .catch(() => {
        // Fallback silencioso a Amazon CTA si falla la consulta
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingPrices(false);
        }
      });

    return () => controller.abort();
  }, [isVisible, item.id, item.googleBooksQuery]);

  const advanceOrHealCover = () => {
    if (attemptIdx + 1 < coverChain.length) {
      setAttemptIdx((prev) => prev + 1);
      return;
    }
    setCoverUrl(null);
    setIsLoadingCover(false);
    if (!healingAttempted) {
      setHealingAttempted(true);
      setHasRequestedCover(false);
    }
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth, naturalHeight } = e.currentTarget;
    if (naturalWidth < 100 || naturalHeight < 100) {
      advanceOrHealCover();
      return;
    }
    setIsLoadingCover(false);
  };

  const handleImageError = () => {
    advanceOrHealCover();
  };

  return (
    <motion.article
      ref={cardRef}
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121222]/85 p-4 backdrop-blur-md transition-all duration-200 hover:border-[#7C3AED]/60 hover:bg-[#16162A] hover:shadow-[0_18px_42px_rgba(124,58,237,0.18)]"
    >
      <div>
        {/* Portada Tomo 1 con interacción 3D sutil + botón flotante de favorito */}
        <div
          ref={surfaceRef}
          {...tiltHandlers}
          style={{ willChange: 'transform' }}
          onClick={() => onSelectCatalogManga?.(item)}
          role={onSelectCatalogManga ? 'button' : undefined}
          tabIndex={onSelectCatalogManga ? 0 : undefined}
          onKeyDown={(e) => {
            if (onSelectCatalogManga && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onSelectCatalogManga(item);
            }
          }}
          aria-label={onSelectCatalogManga ? `Ver todos los tomos de ${item.title}` : undefined}
          className={`relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-white/10 bg-[#0B0B14] shadow-inner transition-shadow duration-300 group-hover:border-violet-400/45 group-hover:shadow-[0_18px_36px_rgba(124,58,237,0.3)] ${
            onSelectCatalogManga ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]' : ''
          }`}
        >
          {isLoadingCover && (
            <div
              aria-hidden="true"
              className="absolute inset-0 animate-pulse bg-gradient-to-br from-[#1C1438] via-[#120F24] to-[#0B0B14]"
            />
          )}

          {activeCoverUrl ? (
            <img
              src={activeCoverUrl}
              alt={`Portada de ${item.title} Tomo 1`}
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
              onLoad={handleImageLoad}
              onError={handleImageError}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1C1438] via-[#10101D] to-[#0B0B14] p-4 text-center">
              <span className="font-display line-clamp-4 text-base font-extrabold uppercase leading-snug tracking-wide text-white sm:text-lg">
                {item.title}
              </span>
            </div>
          )}

          <div
            ref={glareRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200"
          />

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0B0B14]/90 via-[#0B0B14]/30 to-transparent"
          />

          <span className="absolute left-2.5 top-2.5 rounded-md border border-white/15 bg-[#0B0B14]/85 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-200 backdrop-blur-md">
            Vol. 1
          </span>

          {livePrices.prices[0] &&
            calculatePriceDrop(
              livePrices.prices[0].current_price,
              livePrices.prices[0].previous_price
            ).hasDrop && (
              <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-md border border-emerald-400/70 bg-gradient-to-r from-[#7C3AED]/95 to-emerald-500/90 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white shadow-[0_0_16px_rgba(16,185,129,0.45)] backdrop-blur-md">
                <TrendingDown className="h-3 w-3 shrink-0 text-emerald-200" aria-hidden="true" />
                <span>
                  ¡Bajó de precio! -
                  {
                    calculatePriceDrop(
                      livePrices.prices[0].current_price,
                      livePrices.prices[0].previous_price
                    ).discountPct
                  }
                  %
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
            className={`absolute right-2.5 top-2.5 flex h-9 w-9 items-center justify-center rounded-lg border backdrop-blur-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
              isSaved
                ? 'border-[#7C3AED] bg-[#7C3AED] text-white shadow-[0_0_14px_rgba(124,58,237,0.65)]'
                : 'border-white/15 bg-[#0B0B14]/80 text-gray-200 hover:border-[#7C3AED]/70 hover:bg-[#7C3AED]/30 hover:text-white'
            }`}
          >
            <Bookmark className={`h-4 w-4 ${isSaved ? 'fill-white' : ''}`} aria-hidden="true" />
          </button>
        </div>

        {/* Etiquetas de categoría y ventas */}
        <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${getCategoryBadgeClasses(
              item.category
            )}`}
          >
            {item.category}
          </span>
          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
            <TrendingUp className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{item.salesBadge}</span>
          </span>
        </div>

        {/* Título y creador */}
        <div className="mt-2.5">
          {onSelectCatalogManga ? (
            <button
              type="button"
              onClick={() => onSelectCatalogManga(item)}
              className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded"
            >
              <h3 className="font-display line-clamp-2 text-base font-extrabold uppercase leading-snug tracking-wide text-white transition-colors group-hover:text-violet-200 sm:text-lg">
                {item.title}
              </h3>
            </button>
          ) : (
            <h3 className="font-display line-clamp-2 text-base font-extrabold uppercase leading-snug tracking-wide text-white transition-colors group-hover:text-violet-200 sm:text-lg">
              {item.title}
            </h3>
          )}
          <p className="mt-1 line-clamp-1 text-xs text-[#9CA3AF]">{item.creator}</p>
        </div>
      </div>

      {/* Precios en vivo (Supabase + fallback Google Books) y acciones de compra */}
      <div className="mt-4 flex flex-col gap-2 border-t border-white/10 pt-3">
        {loadingPrices && livePrices.prices.length === 0 ? (
          <div className="h-14 animate-pulse rounded-xl border border-white/10 bg-[#0B0B14]/70" />
        ) : livePrices.prices.length > 0 ? (
          <div className="space-y-1.5">
            {livePrices.prices.slice(0, 3).map((priceRow, idx) => {
              const drop = calculatePriceDrop(priceRow.current_price, priceRow.previous_price);
              return (
                <div
                  key={priceRow.id}
                  className={`rounded-xl border px-2.5 py-2 ${
                    idx === 0
                      ? 'border-[#7C3AED]/45 bg-[#7C3AED]/12'
                      : 'border-white/10 bg-[#0B0B14]/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-bold text-white">
                          {priceRow.store_name}
                        </span>
                        {drop.hasDrop && (
                          <span className="rounded border border-emerald-400/50 bg-gradient-to-r from-[#7C3AED]/80 to-emerald-500/80 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                            ¡Bajó de precio! -{drop.discountPct}%
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 flex items-center gap-1 text-[10px] text-[#9CA3AF]">
                        <Clock className="h-2.5 w-2.5 shrink-0 text-violet-300" aria-hidden="true" />
                        <span className="truncate">
                          {formatRelativeHours(priceRow.last_updated)}
                        </span>
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      {drop.hasDrop && priceRow.previous_price !== null && (
                        <span className="font-mono-nums block text-[10px] text-gray-500 line-through">
                          {formatCurrencyPrice(priceRow.previous_price, priceRow.currency)}
                        </span>
                      )}
                      <span className="font-mono-nums text-sm font-extrabold text-emerald-300">
                        {formatCurrencyPrice(priceRow.current_price, priceRow.currency)}
                      </span>
                    </div>
                  </div>

                  <a
                    href={priceRow.product_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrackBuyClick(item.title)}
                    className={`mt-2 inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold transition-all ${
                      idx === 0
                        ? 'bg-[#7C3AED] text-white shadow-[0_0_14px_rgba(124,58,237,0.4)] hover:bg-[#6D28D9]'
                        : 'border border-white/15 bg-white/5 text-gray-200 hover:border-violet-400/50 hover:text-white'
                    }`}
                  >
                    <ShoppingBag className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Comprar en {priceRow.store_name}</span>
                    <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              );
            })}

            {!livePrices.prices.some((p) => p.store_name.toLowerCase().includes('amazon')) && (
              <a
                href={item.buyUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackBuyClick(item.title)}
                className="inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-gray-200 transition-colors hover:border-violet-400/45 hover:text-white"
              >
                <ShoppingBag className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Comprar en Amazon</span>
                <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
              </a>
            )}
          </div>
        ) : (
          <a
            href={item.buyUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onTrackBuyClick(item.title)}
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#7C3AED] px-3.5 py-2 text-xs font-bold text-white shadow-[0_0_18px_rgba(124,58,237,0.4)] transition-all hover:bg-[#6D28D9] hover:shadow-[0_0_24px_rgba(124,58,237,0.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Comprar en Amazon</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        )}

        {onSelectCatalogManga && (
          <button
            type="button"
            onClick={() => onSelectCatalogManga(item)}
            className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-violet-400/40 bg-[#7C3AED]/15 px-3 py-1.5 text-xs font-bold text-violet-100 transition-colors hover:border-violet-400 hover:bg-[#7C3AED]/30 hover:text-white"
          >
            <Layers className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
            <span>Elegir tomo y tiendas</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onToggleSave(item, coverUrl || '')}
          className={`inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
            isSaved
              ? 'border-[#7C3AED]/60 bg-[#7C3AED]/20 text-violet-200'
              : 'border-white/10 bg-white/[0.04] text-gray-300 hover:border-violet-400/40 hover:text-white'
          }`}
        >
          <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-violet-300' : ''}`} aria-hidden="true" />
          <span>{isSaved ? 'Guardado en Mi Vault' : 'Guardar en Mi Vault'}</span>
        </button>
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
  const prevFilterRef = useRef(`${activeCategory}|${searchQuery}`);

  useEffect(() => {
    const nextFilterKey = `${activeCategory}|${searchQuery}`;
    if (prevFilterRef.current !== nextFilterKey) {
      prevFilterRef.current = nextFilterKey;
      setShowAllMangas(false);
      onShowAllChange?.(false);
    }
  }, [activeCategory, searchQuery, onShowAllChange]);

  useEffect(() => {
    if (initialShowAll && userId) {
      setShowAllMangas(true);
    }
  }, [initialShowAll, userId]);

  const filteredItems = useMemo(() => {
    const q = normalizeSearchText(searchQuery);

    return MANGA_CATALOG.filter((item) => {
      if (activeCategory !== 'Todos' && item.category !== activeCategory) {
        return false;
      }

      if (!q) return true;

      const haystack = normalizeSearchText(
        `${item.title} ${item.creator} ${item.category} ${item.salesBadge}`
      );
      return haystack.includes(q);
    });
  }, [activeCategory, searchQuery]);

  const displayedItems = useMemo(
    () => (showAllMangas ? filteredItems : filteredItems.slice(0, 3)),
    [showAllMangas, filteredItems]
  );

  useEffect(() => {
    if (!isSupabaseConfigured || displayedItems.length === 0) return;
    const controller = new AbortController();
    const batchKeys = displayedItems.flatMap((it) => [`catalog-${it.id}`, String(it.id)]);
    void prefetchMangaPricesBatch(batchKeys, controller.signal).catch(() => {
      // Silenciar cancelación al cambiar de filtro o desmontar
    });
    return () => controller.abort();
  }, [displayedItems]);

  const hasMore = filteredItems.length > 3;
  const hasActiveFilters = activeCategory !== 'Todos' || searchQuery.trim() !== '';

  return (
    <section
      id="comparativas"
      className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16"
    >
      {/* Encabezado */}
      <div className="mb-6 flex flex-col gap-4 md:mb-8 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-violet-400">
            Catálogo Coleccionista · 50 Mangas Esenciales
          </p>
          <h2 className="font-display mt-1.5 text-2xl font-extrabold uppercase tracking-tight text-white sm:text-4xl">
            Compra y colecciona tus mangas favoritos
          </h2>
          <p className="mt-1.5 text-xs text-[#9CA3AF] sm:text-sm">
            Explora los 50 tomos #1 más vendidos en{' '}
            <span className="font-semibold text-violet-200">Shōnen</span>,{' '}
            <span className="font-semibold text-violet-200">Deportes</span> y{' '}
            <span className="font-semibold text-violet-200">Comedia Romántica</span>. Mostrando{' '}
            <span className="font-mono-nums font-semibold text-white">
              {displayedItems.length}
            </span>{' '}
            de <span className="font-mono-nums font-semibold text-white">{filteredItems.length}</span>{' '}
            {filteredItems.length === 1 ? 'manga' : 'mangas'}
            {activeCategory === 'Todos' && !searchQuery.trim() ? ' del catálogo' : ' en este filtro'}.
          </p>
        </div>

        {/* Buscador instantáneo local */}
        <div className="relative w-full md:w-80 lg:w-96">
          <label htmlFor="catalog-instant-search" className="sr-only">
            Filtrar catálogo por título, autor o categoría
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-300"
            aria-hidden="true"
          />
          <input
            id="catalog-instant-search"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filtrar por título, autor o categoría..."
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
        </div>
      </div>

      {/* Filtros por categoría: Todos (50), Shōnen (20), Deportes (15), Comedia Romántica (15) */}
      <div className="mb-7 flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-md sm:mb-8 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filtrar catálogo por categoría">
          {CATEGORY_FILTERS.map((cat) => {
            const active = activeCategory === cat.value;
            return (
              <button
                key={cat.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onCategoryChange(cat.value)}
                className={`min-h-[38px] rounded-xl border px-3.5 py-2 text-xs font-bold transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                  active
                    ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white shadow-[0_0_18px_rgba(124,58,237,0.35)]'
                    : 'border-white/10 bg-[#0B0B14]/70 text-[#9CA3AF] hover:border-violet-400/40 hover:text-white'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="flex min-h-[38px] items-center justify-center gap-1.5 self-start rounded-xl border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-gray-300 transition-colors hover:border-violet-400/40 hover:text-white sm:self-auto whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Limpiar filtros</span>
          </button>
        )}
      </div>

      {/* Cuadrícula de los 50 mangas */}
      {filteredItems.length === 0 ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/5 px-6 py-14 text-center backdrop-blur-md sm:py-16"
        >
          <Sparkles className="mb-3 h-8 w-8 text-violet-400" aria-hidden="true" />
          <h3 className="text-lg font-bold text-white">
            No encontramos ese manga en los 50 títulos locales
          </h3>
          <p className="mt-1 max-w-md text-sm text-[#9CA3AF]">
            Puedes limpiar los filtros para ver los 50 mangas o buscar este título y tomo específico en tiendas externas.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {searchQuery.trim() && onExternalSearch && (
              <button
                type="button"
                onClick={() => onExternalSearch(searchQuery.trim())}
                className="min-h-[42px] rounded-xl bg-[#7C3AED] px-5 py-2.5 text-xs font-bold text-white shadow-[0_0_18px_rgba(124,58,237,0.45)] transition-colors hover:bg-[#6D28D9]"
              >
                Buscar “{searchQuery.trim()}” en búsqueda externa
              </button>
            )}
            <button
              type="button"
              onClick={onResetFilters}
              className="min-h-[42px] rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-white/10"
            >
              Ver los 50 mangas
            </button>
          </div>
        </motion.div>
      ) : (
        <>
          <motion.div
            layout
            className={`grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 ${
              displayedItems.length > 3 ? 'xl:grid-cols-4' : ''
            }`}
          >
            <AnimatePresence mode="popLayout">
              {displayedItems.map((item) => (
                <CatalogMangaCard
                  key={item.id}
                  item={item}
                  isSaved={savedIds.includes(`catalog-${item.id}`)}
                  batchCoverUrl={liveCatalogCovers[item.id] || null}
                  onToggleSave={onToggleSaveCatalog}
                  onSelectCatalogManga={onSelectCatalogManga}
                  onTrackBuyClick={(title) => onTrackOfferClick(title, 'Amazon')}
                />
              ))}
            </AnimatePresence>
          </motion.div>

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
                  ({filteredItems.length - 3} más)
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
        </>
      )}
    </section>
  );
}
