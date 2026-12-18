import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Bookmark,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Flame,
  Layers,
  Loader2,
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
  fetchGoogleBooksVolumeCardCover,
  getCachedCatalogBookCover,
  getCachedGoogleBooksCardCover,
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
  const [selectedVol, setSelectedVol] = useState<number>(1);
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

  const volumeOptions = useMemo(
    () => Array.from({ length: Math.max(1, item.totalVolumes) }, (_, idx) => idx + 1),
    [item.totalVolumes]
  );

  useEffect(() => {
    if (selectedVol === 1 && batchCoverUrl && !batchCoverUrl.startsWith('data:')) {
      setCoverUrl(batchCoverUrl);
      setHasRequestedCover(true);
      setIsLoadingCover(false);
    }
  }, [batchCoverUrl, selectedVol]);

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
    if (!isVisible || selectedVol !== 1 || hasRequestedCover) return;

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
  }, [isVisible, selectedVol, hasRequestedCover, item]);

  // Actualización dinámica de portada al cambiar de tomo usando Google Books API + localStorage
  useEffect(() => {
    if (selectedVol === 1) {
      const vol1Cached = batchCoverUrl || getCachedCatalogBookCover(item.id) || null;
      if (vol1Cached) {
        setCoverUrl(vol1Cached);
        setIsLoadingCover(false);
        setHasRequestedCover(true);
      } else {
        setHasRequestedCover(false);
      }
      return;
    }

    const cachedVol = getCachedGoogleBooksCardCover(cleanTitle, selectedVol);
    if (cachedVol) {
      setCoverUrl(cachedVol);
      setIsLoadingCover(false);
      return;
    }

    const controller = new AbortController();
    setCoverUrl(null);
    setIsLoadingCover(true);

    fetchGoogleBooksVolumeCardCover(cleanTitle, selectedVol, controller.signal)
      .then((resolved) => {
        if (!controller.signal.aborted) {
          setCoverUrl(resolved && !resolved.startsWith('data:') ? resolved : null);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCoverUrl(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoadingCover(false);
        }
      });

    return () => controller.abort();
  }, [selectedVol, cleanTitle, batchCoverUrl, item.id]);

  useEffect(() => {
    if (!isVisible) return;
    const controller = new AbortController();

    fetchLiveMangaPrices({
      keys: getCatalogSeriesLookupKeys(item.id),
      volumeNumber: selectedVol === 1 ? undefined : selectedVol,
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
  }, [isVisible, item.id, region, selectedVol]);

  const handleAllFailed = () => {
    setCoverUrl(null);
    setIsLoadingCover(false);
    if (selectedVol === 1 && !healingAttempted) {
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
            volumeNumber: selectedVol,
          })
        : null,
    [region, item.id, cleanTitle, selectedVol]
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
        volumeNumber: selectedVol,
        region,
      }),
    [item.id, cleanTitle, item.editorial, selectedVol, region]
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
      className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121222]/85 p-2.5 backdrop-blur-md transition-[border-color,background-color,box-shadow] duration-200 hover:border-[#7C3AED]/60 hover:bg-[#16162A] hover:shadow-[0_14px_34px_rgba(124,58,237,0.18)]"
    >
      <div>
        {/* Portada completa (3:4) con guardado en esquina y sección/ventas abajo */}
        <div
          ref={surfaceRef}
          {...tiltHandlers}
          onClick={() => onSelectCatalogManga?.(item, selectedVol)}
          role={onSelectCatalogManga ? 'button' : undefined}
          tabIndex={onSelectCatalogManga ? 0 : undefined}
          onKeyDown={(e) => {
            if (onSelectCatalogManga && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onSelectCatalogManga(item, selectedVol);
            }
          }}
          aria-label={onSelectCatalogManga ? `Ver todos los tomos de ${item.title}` : undefined}
          className={`relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-white/10 bg-[#0B0B14] shadow-inner transition-shadow duration-300 group-hover:border-violet-400/45 group-hover:shadow-[0_14px_30px_rgba(124,58,237,0.28)] ${
            onSelectCatalogManga ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]' : ''
          }`}
        >
          <ImageWithFallback
            key={`${item.id}-card-vol-${selectedVol}`}
            src={coverUrl}
            fallbackUrls={
              selectedVol === 1
                ? [getCachedCatalogBookCover(item.id)].filter((u): u is string => Boolean(u && u !== coverUrl))
                : []
            }
            alt={`Portada de ${item.title} Tomo ${selectedVol}`}
            title={`${cleanTitle} · Tomo #${selectedVol}`}
            subtitle={item.category}
            volumeNumber={selectedVol}
            externalLoading={isLoadingCover}
            loading={index < 12 ? 'eager' : 'lazy'}
            fetchPriority={index < 6 ? 'high' : 'auto'}
            minWidth={100}
            minHeight={100}
            onAllFailed={handleAllFailed}
          />

          {isLoadingCover && selectedVol > 1 && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#0B0B14]/45">
              <Loader2 className="h-5 w-5 animate-spin text-violet-300" aria-hidden="true" />
            </div>
          )}

          <div
            ref={glareRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200"
          />

          {bestOffer && bestOfferDrop.hasDrop && (
            <span className="absolute left-2 top-2 z-20 inline-flex items-center gap-1 rounded-md border border-emerald-400/70 bg-gradient-to-r from-[#7C3AED]/95 to-emerald-500/90 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white shadow-[0_0_16px_rgba(16,185,129,0.45)] backdrop-blur-md">
              <TrendingDown className="h-3 w-3 shrink-0 text-emerald-200" aria-hidden="true" />
              <span>¡Bajó! -{bestOfferDrop.discountPct}%</span>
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
            className={`absolute right-2 top-2 z-20 flex h-8 w-8 items-center justify-center rounded-lg border backdrop-blur-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
              isSaved
                ? 'border-[#7C3AED] bg-[#7C3AED] text-white shadow-[0_0_14px_rgba(124,58,237,0.65)]'
                : 'border-white/15 bg-[#0B0B14]/80 text-gray-200 hover:border-[#7C3AED]/70 hover:bg-[#7C3AED]/30 hover:text-white'
            }`}
          >
            <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-white' : ''}`} aria-hidden="true" />
          </button>

          {/* Sección, editorial oficial y ventas dentro de la imagen en la parte inferior */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col justify-end bg-gradient-to-t from-[#070610]/95 via-[#070610]/85 to-transparent px-2.5 pb-2 pt-9">
            <div className="flex items-center justify-between gap-1.5">
              <p className="truncate text-[10px] font-extrabold uppercase tracking-wider text-violet-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                {item.category}
              </p>
              <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-sky-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                {item.editorial}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[10px] font-semibold text-emerald-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
              {item.salesBadge}
            </p>
          </div>
        </div>

        {/* Título, creador e insignia real de tomos y estado */}
        <div className="mt-2">
          {onSelectCatalogManga ? (
            <button
              type="button"
              onClick={() => onSelectCatalogManga(item, selectedVol)}
              className="w-full rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              <h3 className="font-display line-clamp-2 min-h-[2.15rem] text-[13px] font-extrabold uppercase leading-tight tracking-wide text-white transition-colors group-hover:text-violet-200">
                {item.title}
              </h3>
            </button>
          ) : (
            <h3 className="font-display line-clamp-2 min-h-[2.15rem] text-[13px] font-extrabold uppercase leading-tight tracking-wide text-white transition-colors group-hover:text-violet-200">
              {item.title}
            </h3>
          )}
          <p className="mt-0.5 line-clamp-1 text-[11px] text-[#9CA3AF]">{item.creator}</p>
          <div className="mt-1.5 flex items-center">
            <span
              className={`inline-flex max-w-full items-center gap-1 truncate rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                item.status === 'En publicación'
                  ? 'border-violet-400/35 bg-[#7C3AED]/15 text-violet-200'
                  : 'border-white/12 bg-white/[0.04] text-gray-300'
              }`}
            >
              <span className="font-mono-nums font-bold text-white">
                {item.totalVolumes} {item.totalVolumes === 1 ? 'tomo' : 'tomos'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{item.status}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Precio verificado o referencia oficial + Selector de volumen + Acciones */}
      <div className="mt-2.5 flex flex-col gap-1.5 border-t border-white/10 pt-2">
        <div className="flex items-center justify-between gap-1.5 px-0.5 text-[11px]">
          {bestOffer ? (
            <>
              <span className="font-mono-nums font-extrabold text-emerald-300">
                {formatCurrencyPrice(bestOffer.current_price, bestOffer.currency)}
              </span>
              <span className="truncate text-[10px] font-medium text-[#9CA3AF]">
                {bestOffer.store_name}
              </span>
            </>
          ) : specialFixedEntry && cheapestSpecialStore ? (
            <>
              <span className="font-mono-nums font-extrabold text-emerald-300">
                {formatCurrencyPrice(
                  specialFixedEntry.tiendas[cheapestSpecialStore].precio,
                  'MXN'
                )}
              </span>
              <span className="truncate text-[10px] font-medium text-[#9CA3AF]">
                {SPECIAL_STORE_META[cheapestSpecialStore].label}
              </span>
            </>
          ) : (
            <>
              <span className="font-mono-nums font-bold text-violet-200">
                Ref. {formatCurrencyPrice(editorialRef.price, editorialRef.currency)}
              </span>
              <span className="truncate text-[10px] font-medium text-[#9CA3AF]">
                PVP {item.editorial}
              </span>
            </>
          )}
        </div>

        {/* Selector de tomo (Tomo 1 hasta Tomo N) */}
        <div className="flex items-center justify-between gap-1 rounded-lg border border-white/12 bg-[#0B0B14]/85 px-1 py-0.5">
          <button
            type="button"
            onClick={() => setSelectedVol((v) => Math.max(1, v - 1))}
            disabled={selectedVol <= 1}
            aria-label={`Tomo anterior de ${cleanTitle}`}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-gray-300 transition-colors hover:bg-[#7C3AED]/25 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <select
            aria-label={`Seleccionar tomo de ${item.title}`}
            value={selectedVol}
            onChange={(e) => setSelectedVol(Number(e.target.value))}
            className="min-w-0 flex-1 cursor-pointer bg-transparent py-1 text-center text-[11px] font-bold text-violet-100 focus:outline-none"
          >
            {volumeOptions.map((vol) => (
              <option key={vol} value={vol} className="bg-[#121224] text-white">
                Tomo {vol} de {item.totalVolumes}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setSelectedVol((v) => Math.min(item.totalVolumes, v + 1))}
            disabled={selectedVol >= item.totalVolumes}
            aria-label={`Tomo siguiente de ${cleanTitle}`}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-gray-300 transition-colors hover:bg-[#7C3AED]/25 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {onSelectCatalogManga && (
            <button
              type="button"
              onClick={() => onSelectCatalogManga(item, selectedVol)}
              className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border border-violet-400/40 bg-[#7C3AED]/15 px-2 py-1.5 text-[11px] font-bold text-violet-100 transition-colors hover:border-violet-400 hover:bg-[#7C3AED]/30 hover:text-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              <Layers className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
              <span>Ver tomos</span>
            </button>
          )}

          <a
            href={effectiveBuyUrl}
            target="_blank"
            rel="nofollow sponsored noopener noreferrer"
            onClick={() =>
              onTrackBuyClick(
                `${item.title} Tomo ${selectedVol}`,
                effectiveBuyStoreLabel
              )
            }
            aria-label={`Comprar ${item.title} Tomo ${selectedVol}`}
            className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg bg-[#7C3AED] px-2 py-1.5 text-[11px] font-bold text-white shadow-[0_0_16px_rgba(124,58,237,0.35)] transition-colors hover:bg-[#6D28D9] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
              onSelectCatalogManga ? '' : 'col-span-2'
            }`}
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
  const desktopEditorialDropdownRef = useRef<HTMLDivElement>(null);
  const mobileEditorialDropdownRef = useRef<HTMLDivElement>(null);
  const prevFilterRef = useRef(
    `${activeCategory}|${activeEditorial}|${searchQuery}|${bestDealsOnly}`
  );

  useEffect(() => {
    if (!genreMenuOpen && !editorialMenuOpen) return;
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        genreMenuOpen &&
        genreDropdownRef.current &&
        !genreDropdownRef.current.contains(target)
      ) {
        setGenreMenuOpen(false);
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
        </div>

        {/* Buscador instantáneo local */}
        <div className="relative w-full md:w-80 lg:w-96">
          <label htmlFor="catalog-instant-search" className="sr-only">
            Filtrar catálogo por título, autor, categoría o editorial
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
        </div>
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

        {/* Vista escritorio (md+): pestañas horizontales + selector editorial oficial */}
        <div className="hidden md:flex md:flex-row md:items-center md:justify-between md:gap-3">
          <div
            className="flex flex-wrap items-center gap-2"
            role="tablist"
            aria-label="Filtrar catálogo por categoría"
          >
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

          <div className="flex flex-wrap items-center gap-2 md:ml-auto shrink-0">
            <div ref={desktopEditorialDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setEditorialMenuOpen((prev) => !prev)}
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
      {filteredItems.length === 0 ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/5 px-6 py-14 text-center backdrop-blur-md sm:py-16"
        >
          <Sparkles className="mb-3 h-8 w-8 text-violet-400" aria-hidden="true" />
          <h3 className="text-lg font-bold text-white">
            {activeEditorial !== 'Todas' && !searchQuery.trim()
              ? `No hay títulos de ${EDITORIAL_DISPLAY_LABELS[activeEditorial]} en esta selección`
              : `No encontramos ese manga en los ${MANGA_CATALOG.length} títulos locales`}
          </h3>
          <p className="mt-1 max-w-md text-sm text-[#9CA3AF]">
            Puedes limpiar los filtros para ver los {MANGA_CATALOG.length} mangas o consultar el precio directamente en tiendas oficiales.
          </p>

          {searchQuery.trim() && (
            <div className="mt-5 w-full max-w-2xl rounded-xl border border-[#7C3AED]/35 bg-[#0B0B14]/80 p-4">
              <p className="text-xs font-extrabold uppercase tracking-wider text-violet-300">
                Consultar precio en la página
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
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
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-violet-400/40 bg-[#7C3AED]/20 px-3 py-2 text-xs font-bold text-white transition-colors hover:border-violet-300 hover:bg-[#7C3AED]/35"
                    >
                      <span>{storeLabel}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-violet-200" aria-hidden="true" />
                    </a>
                  );
                })}
              </div>
            </div>
          )}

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
              onClick={handleClearAllFilters}
              className="min-h-[42px] rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-white/10"
            >
              Ver los {MANGA_CATALOG.length} mangas
            </button>
          </div>
        </motion.div>
      ) : (
        <>
          <div className="relative z-0 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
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
    </section>
  );
}
