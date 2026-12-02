import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Clock,
  Globe,
  Layers,
  Loader2,
  PencilLine,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Star,
  TrendingDown,
} from 'lucide-react';
import {
  REGIONS,
  SERIES_METADATA,
  formatPrice,
  getBestOffer,
  getBudgetPresetLabels,
  getOfferBreakdown,
  matchesBudgetFilter,
  matchesFormatFilter,
} from '../data/mangas.js';
import { SeriesGroup, searchMangaCatalog, searchSeriesGroups } from '../lib/mangaSearch';
import { buildSeriesGroupFromExternalTitle } from '../lib/catalogAdapter';
import {
  buildProfessionalFallbackMessage,
  fetchVolumeCover,
  getCachedCatalogBookCover,
  VolumeCoverResult,
} from '../services/coverService';
import {
  buildVolumePurchaseLinks,
  calculatePriceDrop,
  fetchMangaPricesBySeriesIds,
  formatCurrencyPrice,
  formatRelativeHours,
  getSeriesTitleSlug,
  LivePricesResult,
  MangaPriceRecord,
  resolveVolumePricesFromSeriesRows,
} from '../services/priceService';
import {
  fetchLiveSeriesVolumes,
  fetchSpecificVolumePurchaseOptions,
  LiveSeriesVolumesInfo,
} from '../services/volumeCatalogService';
import { searchMangaWithGoogle } from '../services/geminiSearch';
import {
  BudgetFilter,
  FormatFilter,
  GroundedMangaResult,
  MangaItem,
  MangaSearchResult,
  RegionCode,
  SeriesMetadata,
} from '../types/manga';

interface SearchResultsSectionProps {
  query: string;
  externalSearchNonce: number;
  region: RegionCode;
  catalog: MangaItem[];
  seriesGroups?: SeriesGroup[];
  liveCovers: Record<number, string>;
  liveCatalogCovers?: Record<number, string>;
  savedIds: string[];
  onOpenSeriesDetail: (series: SeriesGroup, requestedVolume: number | null) => void;
  onOpenExternalDetail?: (series: SeriesGroup, requestedVolume: number | null) => void;
  onToggleSaveExternalManga: (item: GroundedMangaResult) => void;
  onCorrectSearch: () => void;
  onBackToCatalog: () => void;
  onTrackOfferClick: (mangaTitle: string, store: string) => void;
}

type ResultFilterTab =
  | 'Todos'
  | 'Shonen'
  | 'Deportes'
  | 'Comedia romántica'
  | 'Seinen'
  | 'Packs y Especiales';

const FILTER_TABS: ResultFilterTab[] = [
  'Todos',
  'Shonen',
  'Deportes',
  'Comedia romántica',
  'Seinen',
  'Packs y Especiales',
];

const REGION_MAP = REGIONS as Record<
  RegionCode,
  { code: string; label: string; currency: string; flag: string; storesNote: string }
>;

const METADATA_DICT = SERIES_METADATA as Record<string, SeriesMetadata>;

function hasSpecialEditionOrPack(series: SeriesGroup): boolean {
  return series.editions.some((ed) => {
    const label = `${ed.editionName} ${ed.format}`.toLowerCase();
    return (
      label.includes('3 en 1') ||
      label.includes('2 en 1') ||
      label.includes('kanzenban') ||
      label.includes('maximum') ||
      label.includes('remix') ||
      label.includes('carton')
    );
  });
}

type ResultsSortOrder = 'relevance' | 'price' | 'discount';

const FORMAT_FILTERS: FormatFilter[] = [
  'Todos',
  'Tomo individual',
  'Pack inicio',
  'Box Set',
  'Edición coleccionista',
];

interface ExternalMangaResultCardProps {
  item: GroundedMangaResult;
  region: RegionCode;
  isSaved: boolean;
  preloadedSeriesPrices?: MangaPriceRecord[];
  seriesBatchReady?: boolean;
  onToggleSaveExternalManga: (item: GroundedMangaResult) => void;
  onOpenExternalDetail?: (series: SeriesGroup, requestedVolume: number | null) => void;
  onTrackOfferClick: (mangaTitle: string, store: string) => void;
}

function ExternalMangaResultCard({
  item,
  region,
  isSaved,
  preloadedSeriesPrices = [],
  seriesBatchReady = false,
  onToggleSaveExternalManga,
  onOpenExternalDetail,
  onTrackOfferClick,
}: ExternalMangaResultCardProps) {
  const [selectedVol, setSelectedVol] = useState<number>(
    item.volumeNumber !== null && item.volumeNumber >= 0 ? item.volumeNumber : 1
  );
  const [userChangedVol, setUserChangedVol] = useState(false);
  const [liveVolumes, setLiveVolumes] = useState<LiveSeriesVolumesInfo | null>(null);
  const [loadingVolumes, setLoadingVolumes] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [rangeIdx, setRangeIdx] = useState(0);
  const [jumpInput, setJumpInput] = useState('');

  const [volCoverRes, setVolCoverRes] = useState<VolumeCoverResult | null>(null);
  const [loadingCover, setLoadingCover] = useState(false);
  const [attemptIdx, setAttemptIdx] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const [livePrices, setLivePrices] = useState<LivePricesResult>({ prices: [], source: 'none' });
  const [loadingPrices, setLoadingPrices] = useState(false);

  useEffect(() => {
    const startVol = item.volumeNumber !== null && item.volumeNumber >= 0 ? item.volumeNumber : 1;
    setSelectedVol(startVol);
    setUserChangedVol(false);
    setVolCoverRes(null);
    setAttemptIdx(0);
    setRangeIdx(0);
    setJumpInput('');
  }, [item.id, item.volumeNumber]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingVolumes(true);

    fetchLiveSeriesVolumes(item.seriesTitle, {
      minKnownVolumes: item.volumeNumber && item.volumeNumber > 0 ? item.volumeNumber : 1,
      forceRefresh: refreshNonce > 0,
      signal: controller.signal,
    })
      .then((info) => {
        if (!controller.signal.aborted) {
          setLiveVolumes(info);
        }
      })
      .catch(() => {
        // Mantiene lista mínima segura
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingVolumes(false);
        }
      });

    return () => controller.abort();
  }, [item.seriesTitle, item.volumeNumber, refreshNonce]);

  useEffect(() => {
    const needsCoverUpgrade =
      userChangedVol ||
      item.volumeNumber !== selectedVol ||
      Boolean(item.isSeriesCoverFallback) ||
      !item.coverUrl;
    if (!needsCoverUpgrade) {
      setVolCoverRes(null);
      return;
    }

    const controller = new AbortController();
    setLoadingCover(true);
    setAttemptIdx(0);

    fetchVolumeCover(item.seriesTitle, selectedVol, {
      signal: controller.signal,
      alternateTitles: liveVolumes?.alternateTitles || [],
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setVolCoverRes(res);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setVolCoverRes(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingCover(false);
        }
      });

    return () => controller.abort();
  }, [
    item.seriesTitle,
    item.volumeNumber,
    item.isSeriesCoverFallback,
    item.coverUrl,
    selectedVol,
    userChangedVol,
    liveVolumes?.alternateTitles,
  ]);

  useEffect(() => {
    const cleanSeriesTitle = liveVolumes?.canonicalTitle || item.seriesTitle;
    const itemSlug = getSeriesTitleSlug(item.seriesTitle);
    const canonicalSlug = getSeriesTitleSlug(cleanSeriesTitle);
    const lookupKeys = Array.from(
      new Set(
        [
          item.id,
          `${item.id}-${selectedVol}`,
          itemSlug ? `${itemSlug}-${selectedVol}` : '',
          canonicalSlug ? `${canonicalSlug}-${selectedVol}` : '',
          volCoverRes?.isbn || '',
        ].filter(Boolean)
      )
    );

    const matchedFromBatch = resolveVolumePricesFromSeriesRows(
      preloadedSeriesPrices,
      lookupKeys,
      selectedVol
    );
    if (matchedFromBatch.length > 0) {
      setLivePrices({ prices: matchedFromBatch, source: 'supabase' });
      setLoadingPrices(false);
      return;
    }

    if (!seriesBatchReady) {
      setLoadingPrices(true);
      return;
    }

    const controller = new AbortController();
    setLoadingPrices(true);

    fetchSpecificVolumePurchaseOptions({
      seriesTitle: cleanSeriesTitle,
      volumeNumber: selectedVol,
      region,
      lookupKeys,
      isbn: volCoverRes?.isbn || null,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setLivePrices(res.livePrices);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLivePrices({ prices: [], source: 'none' });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingPrices(false);
        }
      });

    return () => controller.abort();
  }, [
    item.id,
    item.seriesTitle,
    liveVolumes?.canonicalTitle,
    selectedVol,
    region,
    volCoverRes?.isbn,
    preloadedSeriesPrices,
    seriesBatchReady,
  ]);

  const availableVolumes = useMemo(() => {
    const base = liveVolumes?.availableVolumes?.length
      ? [...liveVolumes.availableVolumes]
      : Array.from(
          { length: item.volumeNumber && item.volumeNumber > 0 ? item.volumeNumber : 1 },
          (_, i) => i + 1
        );
    if ((item.volumeNumber === 0 || selectedVol === 0) && !base.includes(0)) {
      base.unshift(0);
    }
    return base;
  }, [liveVolumes?.availableVolumes, item.volumeNumber, selectedVol]);

  const PAGE_SIZE = 20;
  const volumeRanges = useMemo(() => {
    if (availableVolumes.length <= PAGE_SIZE) return [];
    const chunks: Array<{ label: string; volumes: number[] }> = [];
    for (let i = 0; i < availableVolumes.length; i += PAGE_SIZE) {
      const slice = availableVolumes.slice(i, i + PAGE_SIZE);
      chunks.push({ label: `${slice[0]}–${slice[slice.length - 1]}`, volumes: slice });
    }
    return chunks;
  }, [availableVolumes]);

  useEffect(() => {
    if (volumeRanges.length === 0) return;
    const idx = volumeRanges.findIndex((r) => r.volumes.includes(selectedVol));
    if (idx >= 0) setRangeIdx(idx);
  }, [selectedVol, volumeRanges]);

  const visibleVolumes =
    volumeRanges.length > 0
      ? volumeRanges[Math.min(rangeIdx, volumeRanges.length - 1)]?.volumes || availableVolumes
      : availableVolumes;

  const coverChain = useMemo(() => {
    const raw =
      volCoverRes && volCoverRes.source !== 'fallback'
        ? [
            volCoverRes.coverUrl,
            ...(volCoverRes.fallbackUrls || []),
            item.coverUrl,
            ...(item.fallbackCoverUrls || []),
            item.fallbackCoverUrl,
            liveVolumes?.coverUrl,
          ]
        : userChangedVol || item.volumeNumber !== selectedVol
          ? [
              ...(volCoverRes?.fallbackUrls || []),
              liveVolumes?.coverUrl,
              item.coverUrl,
            ]
          : [
              item.coverUrl,
              ...(item.fallbackCoverUrls || []),
              item.fallbackCoverUrl,
              liveVolumes?.coverUrl,
            ];
    return Array.from(
      new Set(
        raw.filter((u): u is string => Boolean(u && u.trim() && !u.trim().startsWith('data:')))
      )
    );
  }, [
    userChangedVol,
    item.volumeNumber,
    item.coverUrl,
    item.fallbackCoverUrls,
    item.fallbackCoverUrl,
    selectedVol,
    volCoverRes,
    liveVolumes?.coverUrl,
  ]);

  useEffect(() => {
    setAttemptIdx(0);
    setImgFailed(false);
  }, [coverChain]);

  const activeCover = !imgFailed ? coverChain[attemptIdx] || '' : '';
  const showingSeriesFallback =
    Boolean(activeCover) &&
    (volCoverRes
      ? Boolean(volCoverRes.isSeriesFallback)
      : userChangedVol || item.volumeNumber !== selectedVol
        ? !loadingCover
        : Boolean(item.isSeriesCoverFallback));

  const storeLinks = useMemo(
    () => buildVolumePurchaseLinks(liveVolumes?.canonicalTitle || item.seriesTitle, selectedVol, region),
    [liveVolumes?.canonicalTitle, item.seriesTitle, selectedVol, region]
  );

  const displayTitle = liveVolumes?.canonicalTitle || item.seriesTitle;
  const displaySynopsis = liveVolumes?.synopsis
    ? `${liveVolumes.synopsis.slice(0, 260)}${liveVolumes.synopsis.length > 260 ? '…' : ''}`
    : item.synopsis;
  const displayAuthor = liveVolumes?.author || item.author;
  const statusLabel =
    liveVolumes && liveVolumes.publicationStatus !== 'Desconocido'
      ? liveVolumes.publicationStatus
      : 'En catálogo externo';

  return (
    <article className="group relative grid grid-cols-1 gap-5 overflow-hidden rounded-2xl border border-white/10 bg-[#0B0B14]/85 p-4 transition-[border-color,background-color,box-shadow] duration-200 hover:border-violet-400/45 hover:bg-[#141326] hover:shadow-[0_14px_32px_-10px_rgba(124,58,237,0.3)] sm:p-5 lg:grid-cols-[175px_1fr]">
      <div className="mx-auto w-40 lg:mx-0 lg:w-full">
        <div className="relative overflow-hidden rounded-xl border border-white/15 bg-[#131324] shadow-md">
          {activeCover ? (
            <img
              src={activeCover}
              alt={`Portada de ${displayTitle} Tomo #${selectedVol}`}
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
              onLoad={(e) => {
                const { naturalWidth, naturalHeight } = e.currentTarget;
                if (naturalWidth < 100 || naturalHeight < 100) {
                  if (attemptIdx + 1 < coverChain.length) {
                    setAttemptIdx((prev) => prev + 1);
                  } else {
                    setImgFailed(true);
                  }
                }
              }}
              onError={() => {
                if (attemptIdx + 1 < coverChain.length) {
                  setAttemptIdx((prev) => prev + 1);
                } else {
                  setImgFailed(true);
                }
              }}
              className="aspect-[2/3] w-full object-cover"
            />
          ) : (
            <div className="flex aspect-[2/3] w-full items-center justify-center bg-gradient-to-br from-[#1C1438] via-[#10101D] to-[#0B0B14] p-3 text-center">
              <span className="font-display line-clamp-4 text-sm font-extrabold uppercase leading-snug tracking-wide text-white">
                {displayTitle}
              </span>
            </div>
          )}

          {loadingCover && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#0B0B14]/70 backdrop-blur-sm">
              <Loader2 className="h-5 w-5 animate-spin text-violet-300" aria-hidden="true" />
            </div>
          )}

          {showingSeriesFallback && !loadingCover && (
            <span
              title={
                volCoverRes?.fallbackMessage ||
                buildProfessionalFallbackMessage(selectedVol) ||
                undefined
              }
              className="absolute inset-x-1.5 bottom-1.5 rounded-md border border-amber-400/45 bg-black/85 px-1.5 py-0.5 text-center text-[10px] font-semibold text-amber-200 backdrop-blur-md"
            >
              Portada de referencia · Tomo #1
            </span>
          )}
        </div>

        {showingSeriesFallback && !loadingCover && (
          <p
            role="note"
            className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1.5 text-[10px] leading-snug text-amber-100"
          >
            {volCoverRes?.fallbackMessage || buildProfessionalFallbackMessage(selectedVol)}
          </p>
        )}

        <button
          type="button"
          onClick={() =>
            onToggleSaveExternalManga({
              ...item,
              seriesTitle: displayTitle,
              volumeNumber: selectedVol,
              volumeLabel: `Tomo #${selectedVol}`,
              coverUrl: activeCover,
            })
          }
          aria-pressed={isSaved}
          className={`mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
            isSaved
              ? 'border-violet-400/50 bg-[#7C3AED]/25 text-white'
              : 'border-white/15 bg-white/5 text-gray-200 hover:border-violet-400/50'
          }`}
        >
          <Bookmark
            className={`h-3.5 w-3.5 ${isSaved ? 'fill-violet-300 text-violet-300' : ''}`}
            aria-hidden="true"
          />
          <span>{isSaved ? 'En Mi Vault' : 'Guardar'}</span>
        </button>

        {onOpenExternalDetail && (
          <button
            type="button"
            onClick={() =>
              onOpenExternalDetail(
                buildSeriesGroupFromExternalTitle({
                  seriesTitle: displayTitle,
                  volumeNumber: selectedVol,
                  author: displayAuthor,
                  synopsis: displaySynopsis,
                  coverUrl: activeCover || null,
                }),
                selectedVol
              )
            }
            className="mt-2 flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-violet-400/35 bg-[#7C3AED]/15 px-2.5 py-1.5 text-xs font-semibold text-violet-100 transition-colors hover:bg-[#7C3AED]/30 hover:text-white"
          >
            <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Ficha completa</span>
          </button>
        )}
      </div>

      <div className="min-w-0 space-y-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-violet-300">
            <span>{statusLabel}</span>
            <span>·</span>
            <span className="rounded border border-violet-400/35 bg-[#7C3AED]/20 px-2 py-0.5 text-[11px] font-bold text-violet-100">
              {loadingVolumes
                ? 'Contando tomos publicados...'
                : `${availableVolumes.length} ${
                    availableVolumes.length === 1 ? 'tomo' : 'tomos'
                  } a la venta`}
            </span>
          </div>
          <h3 className="font-display mt-1 text-2xl font-extrabold uppercase text-white">
            {displayTitle} — <span className="text-violet-300">Tomo #{selectedVol}</span>
          </h3>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            Mangaka: {displayAuthor}
            {liveVolumes?.releaseYear ? ` · Año ${liveVolumes.releaseYear}` : ''}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-gray-200">{displaySynopsis}</p>
        </div>

        {/* Selector interactivo de tomo publicado actualmente */}
        <div className="rounded-xl border border-white/10 bg-[#10101D] p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-white">
              <Layers className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
              <span>Selecciona el tomo que quieres comprar:</span>
            </span>

            <div className="flex items-center gap-2">
              {availableVolumes.length > 10 && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = parseInt(jumpInput, 10);
                    if (Number.isFinite(parsed) && availableVolumes.includes(parsed)) {
                      setUserChangedVol(true);
                      setSelectedVol(parsed);
                      setJumpInput('');
                    }
                  }}
                  className="flex items-center gap-1"
                >
                  <input
                    type="number"
                    min={availableVolumes[0] ?? 1}
                    max={availableVolumes[availableVolumes.length - 1] ?? 1}
                    value={jumpInput}
                    onChange={(e) => setJumpInput(e.target.value)}
                    placeholder={`#${selectedVol}`}
                    aria-label="Ir al número de tomo"
                    className="h-7 w-16 rounded-lg border border-white/15 bg-[#0B0B14] px-2 text-xs text-white placeholder-[#9CA3AF] focus:border-[#7C3AED] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-7 rounded-lg border border-violet-400/35 bg-[#7C3AED]/20 px-2 text-[11px] font-semibold text-white hover:bg-[#7C3AED]/35"
                  >
                    Ir
                  </button>
                </form>
              )}

              <button
                type="button"
                disabled={loadingVolumes}
                onClick={() => setRefreshNonce((n) => n + 1)}
                title="Comprobar si han salido nuevos tomos"
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[11px] font-semibold text-gray-300 hover:border-violet-400/45 hover:text-white disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 text-violet-300 ${loadingVolumes ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Actualizar</span>
              </button>
            </div>
          </div>

          {volumeRanges.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {volumeRanges.map((r, idx) => (
                <button
                  key={r.label}
                  type="button"
                  onClick={() => setRangeIdx(idx)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                    idx === rangeIdx
                      ? 'bg-[#7C3AED] text-white'
                      : 'border border-white/10 bg-white/[0.04] text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {visibleVolumes.map((vol) => {
              const active = vol === selectedVol;
              return (
                <button
                  key={vol}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setUserChangedVol(true);
                    setSelectedVol(vol);
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-emerald-400/70 bg-[#7C3AED]/35 text-white shadow-[0_0_12px_rgba(124,58,237,0.35)]'
                      : 'border-white/10 bg-white/[0.04] text-gray-300 hover:border-violet-400/45 hover:text-white'
                  }`}
                >
                  Tomo #{vol}
                </button>
              );
            })}
          </div>
        </div>

        {/* Enlaces directos de compra para el tomo elegido + precios en vivo si están disponibles */}
        <div className="divide-y divide-white/[0.07] overflow-hidden rounded-xl border border-white/10 bg-[#10101D]">
          {loadingPrices && livePrices.prices.length === 0 && (
            <div className="px-3.5 py-2.5 text-[11px] text-[#9CA3AF]">
              Consultando precios en vivo para {displayTitle} Tomo #{selectedVol}...
            </div>
          )}

          {livePrices.prices.map((priceRow) => {
            const drop = calculatePriceDrop(priceRow.current_price, priceRow.previous_price);
            return (
              <div
                key={priceRow.id}
                className="flex flex-wrap items-center justify-between gap-2 bg-[#7C3AED]/10 px-3.5 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-white">{priceRow.store_name}</span>
                    {drop.hasDrop && (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-400/60 bg-gradient-to-r from-[#7C3AED] to-emerald-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                        <TrendingDown className="h-3 w-3" aria-hidden="true" />
                        ¡Bajó de precio! -{drop.discountPct}%
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#9CA3AF]">
                    <Clock className="h-3 w-3 text-violet-300" aria-hidden="true" />
                    <span>{formatRelativeHours(priceRow.last_updated)}</span>
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    {drop.hasDrop && priceRow.previous_price !== null && (
                      <span className="font-mono-nums mr-1.5 text-[11px] text-gray-500 line-through">
                        {formatCurrencyPrice(priceRow.previous_price, priceRow.currency)}
                      </span>
                    )}
                    <span className="font-mono-nums text-xs font-extrabold text-emerald-300">
                      {formatCurrencyPrice(priceRow.current_price, priceRow.currency)}
                    </span>
                  </div>
                  <a
                    href={priceRow.product_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      onTrackOfferClick(`${displayTitle} (Tomo #${selectedVol})`, priceRow.store_name)
                    }
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#7C3AED] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#6D28D9]"
                  >
                    <span>Comprar en {priceRow.store_name}</span>
                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            );
          })}

          {storeLinks.map((lnk, idx) => (
            <div
              key={lnk.store}
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-white">{lnk.store}</span>
                  <span className="rounded border border-violet-400/25 bg-[#7C3AED]/10 px-1.5 py-0.5 text-[10px] font-medium text-violet-200">
                    Tomo #{selectedVol}
                  </span>
                </div>
                <p className="text-[11px] text-[#9CA3AF]">{lnk.shippingNote}</p>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[11px] font-medium text-gray-300">Precio en tienda</span>
                <a
                  href={lnk.buyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Comprar ${displayTitle} Tomo #${selectedVol} en ${lnk.store}`}
                  onClick={() =>
                    onTrackOfferClick(`${displayTitle} (Tomo #${selectedVol})`, lnk.store)
                  }
                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                    idx === 0 && livePrices.prices.length === 0
                      ? 'bg-[#7C3AED] text-white hover:bg-[#6D28D9]'
                      : 'border border-violet-400/35 bg-[#7C3AED]/20 text-white hover:bg-[#7C3AED]/35'
                  }`}
                >
                  <ShoppingBag className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Comprar en {lnk.store}</span>
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </article>
  );
}

interface ResultSeriesCoverProps {
  series: SeriesGroup;
  requestedVolume: number | null;
  fallbackSeriesCover: string;
}

function ResultSeriesCover({
  series,
  requestedVolume,
  fallbackSeriesCover,
}: ResultSeriesCoverProps) {
  const [volCover, setVolCover] = useState<VolumeCoverResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [attemptIdx, setAttemptIdx] = useState(0);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    if (requestedVolume === null) {
      setVolCover(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setVolCover(null);

    fetchVolumeCover(series.seriesTitle, requestedVolume, {
      signal: controller.signal,
      alternateTitles: [series.japaneseTitle, ...series.aliases].filter(Boolean),
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setVolCover(res.source !== 'fallback' ? res : null);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setVolCover(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [series.seriesId, series.seriesTitle, series.japaneseTitle, series.aliases, requestedVolume]);

  const coverChain = useMemo(() => {
    const raw =
      requestedVolume !== null && volCover
        ? [volCover.coverUrl, ...volCover.fallbackUrls, fallbackSeriesCover]
        : [fallbackSeriesCover];
    return Array.from(
      new Set(raw.filter((u): u is string => Boolean(u && u.trim() && !u.trim().startsWith('data:'))))
    );
  }, [requestedVolume, volCover, fallbackSeriesCover]);

  useEffect(() => {
    setAttemptIdx(0);
    setBroken(false);
  }, [coverChain]);

  const activeSrc = !broken ? coverChain[attemptIdx] || '' : '';
  const showSeriesFallbackNotice =
    Boolean(activeSrc) &&
    requestedVolume !== null &&
    (volCover ? volCover.isSeriesFallback : !loading && requestedVolume !== 1);

  return (
    <div className="relative h-28 w-20 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#131324] shadow-md">
      {activeSrc ? (
        <img
          src={activeSrc}
          alt={`Portada de ${series.seriesTitle}${
            requestedVolume !== null ? ` Tomo #${requestedVolume}` : ''
          }`}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onLoad={(e) => {
            const { naturalWidth, naturalHeight } = e.currentTarget;
            if (naturalWidth < 100 || naturalHeight < 100) {
              if (attemptIdx + 1 < coverChain.length) {
                setAttemptIdx((prev) => prev + 1);
              } else {
                setBroken(true);
              }
            }
          }}
          onError={() => {
            if (attemptIdx + 1 < coverChain.length) {
              setAttemptIdx((prev) => prev + 1);
            } else {
              setBroken(true);
            }
          }}
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#231942] to-[#0B0B14] p-2 text-center text-[10px] font-bold text-violet-200">
          <span className="line-clamp-3 uppercase">{series.seriesTitle}</span>
        </div>
      )}

      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0B0B14]/65 backdrop-blur-xs">
          <Loader2 className="h-4 w-4 animate-spin text-violet-300" aria-hidden="true" />
        </div>
      )}

      {requestedVolume !== null && !loading && (
        <span
          title={
            showSeriesFallbackNotice
              ? volCover?.fallbackMessage ||
                buildProfessionalFallbackMessage(requestedVolume) ||
                undefined
              : `Portada de Tomo #${requestedVolume}`
          }
          className={`absolute inset-x-1 bottom-1 rounded px-1 py-0.5 text-center text-[9px] font-bold leading-tight ${
            showSeriesFallbackNotice
              ? 'border border-amber-400/40 bg-black/85 text-amber-200'
              : 'border border-violet-400/40 bg-[#7C3AED]/85 text-white'
          }`}
        >
          {showSeriesFallbackNotice ? 'Ref. Tomo #1' : `Tomo #${requestedVolume}`}
        </span>
      )}
    </div>
  );
}

export function SearchResultsSection({
  query,
  externalSearchNonce,
  region,
  catalog,
  seriesGroups,
  liveCovers,
  liveCatalogCovers = {},
  savedIds,
  onOpenSeriesDetail,
  onOpenExternalDetail,
  onToggleSaveExternalManga,
  onCorrectSearch,
  onBackToCatalog,
  onTrackOfferClick,
}: SearchResultsSectionProps) {
  const outcome = useMemo(
    () =>
      seriesGroups && seriesGroups.length > 0
        ? searchSeriesGroups(query, seriesGroups)
        : searchMangaCatalog(query, catalog),
    [query, catalog, seriesGroups]
  );
  const [activeFilter, setActiveFilter] = useState<ResultFilterTab>('Todos');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('Todos');
  const [budgetFilter, setBudgetFilter] = useState<BudgetFilter>('all');
  const [sortOrder, setSortOrder] = useState<ResultsSortOrder>('relevance');
  const [brokenCovers, setBrokenCovers] = useState<Record<string, boolean>>({});
  const [batchSeriesPrices, setBatchSeriesPrices] = useState<Record<string, MangaPriceRecord[]>>(
    {}
  );
  const [batchSeriesDoneSignature, setBatchSeriesDoneSignature] = useState<string>('');

  // Estado del complemento externo (Google Search / Gemini solo manga)
  const [externalResult, setExternalResult] = useState<MangaSearchResult | null>(null);
  const [externalLoading, setExternalLoading] = useState(false);
  const [externalError, setExternalError] = useState<string | null>(null);
  const externalAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    externalAbortRef.current?.abort();
    setActiveFilter('Todos');
    setFormatFilter('Todos');
    setBudgetFilter('all');
    setSortOrder('relevance');
    setBrokenCovers({});
    setExternalResult(null);
    setExternalError(null);
    setExternalLoading(false);
  }, [query, region]);

  const runExternalSearch = async (targetQuery: string) => {
    const clean = targetQuery.trim();
    if (!clean) return;
    externalAbortRef.current?.abort();
    const controller = new AbortController();
    externalAbortRef.current = controller;

    setExternalLoading(true);
    setExternalError(null);
    setBrokenCovers({});
    try {
      const res = await searchMangaWithGoogle(clean, region, controller.signal);
      if (!controller.signal.aborted) {
        setExternalResult(res);
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      setExternalError(
        'No se pudo completar la consulta externa. Revisa tu conexión o corrige la búsqueda.'
      );
    } finally {
      if (!controller.signal.aborted) {
        setExternalLoading(false);
      }
    }
  };

  useEffect(() => {
    if (externalSearchNonce > 0 && outcome.status === 'no_match' && query.trim().length >= 2) {
      void runExternalSearch(query);
    }
    return () => {
      externalAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSearchNonce, outcome.status, query, region]);

  const budgetPresets = getBudgetPresetLabels(region);

  const getSeriesMinPrice = (series: SeriesGroup): number => {
    const matchingItems = series.items.filter(
      (item) =>
        matchesFormatFilter(item, formatFilter) &&
        matchesBudgetFilter(item, budgetFilter, region)
    );
    const pool = matchingItems.length > 0 ? matchingItems : series.items;
    return Math.min(
      ...pool.map((item) => {
        const best = getBestOffer(item, region).bestOffer;
        return getOfferBreakdown(best).totalPrice ?? best.price;
      })
    );
  };

  const getSeriesMaxDiscount = (series: SeriesGroup): number => {
    return Math.max(...series.items.map((item) => getBestOffer(item, region).maxDiscountPct));
  };

  const filteredMatches = useMemo(() => {
    const list = outcome.matches.filter(({ series }) => {
      if (activeFilter === 'Packs y Especiales' && !hasSpecialEditionOrPack(series)) return false;
      if (
        activeFilter !== 'Todos' &&
        activeFilter !== 'Packs y Especiales' &&
        series.genre !== activeFilter
      ) {
        return false;
      }

      if (formatFilter !== 'Todos') {
        const hasFormat = series.items.some((item) => matchesFormatFilter(item, formatFilter));
        if (!hasFormat) return false;
      }

      if (budgetFilter !== 'all') {
        const fitsBudget = series.items.some(
          (item) =>
            matchesFormatFilter(item, formatFilter) &&
            matchesBudgetFilter(item, budgetFilter, region)
        );
        if (!fitsBudget) return false;
      }

      return true;
    });

    if (sortOrder === 'price') {
      return [...list].sort(
        (a, b) => getSeriesMinPrice(a.series) - getSeriesMinPrice(b.series)
      );
    }
    if (sortOrder === 'discount') {
      return [...list].sort(
        (a, b) => getSeriesMaxDiscount(b.series) - getSeriesMaxDiscount(a.series)
      );
    }
    return list;
  }, [outcome.matches, activeFilter, formatFilter, budgetFilter, sortOrder, region]);

  const visibleSeriesIds = useMemo(() => {
    const ids = new Set<string>();
    for (const { series } of filteredMatches) {
      if (series.seriesId) ids.add(series.seriesId);
      const slug = getSeriesTitleSlug(series.seriesTitle);
      if (slug) ids.add(slug);
    }
    for (const item of externalResult?.results || []) {
      if (item.id) ids.add(item.id);
      const slug = getSeriesTitleSlug(item.seriesTitle);
      if (slug) ids.add(slug);
    }
    return Array.from(ids).sort();
  }, [filteredMatches, externalResult?.results]);

  const visibleSeriesSignature = useMemo(() => visibleSeriesIds.join('|'), [visibleSeriesIds]);

  // Única consulta en lote a Supabase por `series_id` para todas las tarjetas visibles
  useEffect(() => {
    if (visibleSeriesIds.length === 0) {
      setBatchSeriesPrices({});
      setBatchSeriesDoneSignature('');
      return;
    }

    const controller = new AbortController();
    const currentSignature = visibleSeriesSignature;

    fetchMangaPricesBySeriesIds(visibleSeriesIds, controller.signal)
      .then((batchMap) => {
        if (!controller.signal.aborted) {
          setBatchSeriesPrices(batchMap);
          setBatchSeriesDoneSignature(currentSignature);
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setBatchSeriesDoneSignature(currentSignature);
        }
      });

    return () => {
      controller.abort();
    };
  }, [visibleSeriesIds, visibleSeriesSignature]);

  if (outcome.status === 'empty') {
    return null;
  }

  const regionCfg = REGION_MAP[region];

  return (
    <section
      id="resultados-busqueda"
      aria-labelledby="search-results-heading"
      className="relative mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
    >
      {/* Botón superior Volver al catálogo */}
      <div className="mb-4">
        <button
          type="button"
          onClick={onBackToCatalog}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
        >
          <ArrowLeft className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
          <span>Volver al catálogo</span>
        </button>
      </div>

      <div className="rounded-2xl border border-white/12 bg-[#111120] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.65)] sm:p-7">
        {/* Cabecera estilo IMDb /find solo de mangas */}
        <div className="flex flex-col gap-3 border-b border-white/10 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-violet-300">
              Catálogo de mangas · {regionCfg.flag} {regionCfg.label} ({regionCfg.currency})
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <h1
                id="search-results-heading"
                className="font-display text-2xl font-extrabold uppercase tracking-tight text-white sm:text-3xl"
              >
                Resultados de manga para “{outcome.parsed.rawQuery}”
              </h1>
              {outcome.parsed.requestedVolume !== null && (
                <span className="rounded-lg border border-violet-400/45 bg-[#7C3AED]/25 px-2.5 py-1 text-xs font-bold text-violet-100">
                  Tomo #{outcome.parsed.requestedVolume} detectado
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onCorrectSearch}
            className="inline-flex min-h-[38px] items-center gap-1.5 self-start rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-gray-200 transition-colors hover:border-violet-400/50 hover:text-white whitespace-nowrap shrink-0 sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            <PencilLine className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
            <span>Corregir búsqueda</span>
          </button>
        </div>

        {/* Región viva accesible */}
        <div className="sr-only" aria-live="polite">
          {filteredMatches.length > 0
            ? `Se encontraron ${filteredMatches.length} serie(s) de manga para ${outcome.parsed.rawQuery}.`
            : `Sin coincidencias directas en el catálogo local para ${outcome.parsed.rawQuery}.`}
        </div>

        {/* Filtros rápidos estilo /find + Formato, Presupuesto y Ordenar por menor precio */}
        {outcome.matches.length > 0 && (
          <div className="mt-4 space-y-3 border-b border-white/10 pb-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="tablist"
                aria-label="Filtrar resultados de manga"
                className="flex flex-wrap items-center gap-1.5"
              >
                {FILTER_TABS.map((tab) => {
                  const active = activeFilter === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveFilter(tab)}
                      className={`min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                        active
                          ? 'bg-[#7C3AED] text-white shadow-sm'
                          : 'border border-white/10 bg-white/[0.04] text-[#9CA3AF] hover:border-white/20 hover:text-white'
                      }`}
                    >
                      {tab}
                    </button>
                  );
                })}
              </div>

              <label className="flex min-h-[34px] items-center gap-2 self-start rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-gray-300 sm:self-auto shrink-0">
                <span className="text-[#9CA3AF] whitespace-nowrap">Ordenar:</span>
                <select
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as ResultsSortOrder)}
                  aria-label="Ordenar resultados de búsqueda"
                  className="bg-transparent font-semibold text-white focus:outline-none cursor-pointer"
                >
                  <option value="relevance" className="bg-[#121222] text-white">
                    Relevancia
                  </option>
                  <option value="price" className="bg-[#121222] text-white">
                    Menor precio
                  </option>
                  <option value="discount" className="bg-[#121222] text-white">
                    Mayor descuento
                  </option>
                </select>
              </label>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-medium text-[#9CA3AF]">Edición:</span>
                {FORMAT_FILTERS.map((fmt) => {
                  const active = formatFilter === fmt;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setFormatFilter(fmt)}
                      className={`min-h-[30px] rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border border-violet-400/50 bg-[#7C3AED]/25 text-white'
                          : 'border border-white/10 bg-white/[0.03] text-gray-300 hover:text-white'
                      }`}
                    >
                      {fmt}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-medium text-[#9CA3AF]">Presupuesto:</span>
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'budget', label: budgetPresets.budgetLabel },
                    { id: 'mid', label: budgetPresets.midLabel },
                  ] as Array<{ id: BudgetFilter; label: string }>
                ).map((opt) => {
                  const active = budgetFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBudgetFilter(opt.id)}
                      className={`min-h-[30px] rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                          : 'border border-white/10 bg-white/[0.03] text-gray-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Lista de tarjetas horizontales compactas que abren la Ficha Dedicada */}
        {filteredMatches.length > 0 && (
          <div className="mt-5 space-y-2.5">
            {filteredMatches.map(({ series }) => {
              const catalogNumericId = series.seriesId.startsWith('catalog-')
                ? Number(series.seriesId.replace('catalog-', ''))
                : null;
              const coverSrc =
                liveCovers[series.malId] ||
                (catalogNumericId ? liveCatalogCovers[catalogNumericId] : null) ||
                series.cover ||
                (catalogNumericId ? getCachedCatalogBookCover(catalogNumericId) : null) ||
                '';
              const displayItems = series.items.filter(
                (item) =>
                  matchesFormatFilter(item, formatFilter) &&
                  matchesBudgetFilter(item, budgetFilter, region)
              );
              const firstItem = displayItems[0] || series.items[0];
              const meta = METADATA_DICT[series.seriesId];
              const minSeriesPrice = getSeriesMinPrice(series);
              const titleSlug = getSeriesTitleSlug(series.seriesTitle);
              const mergedBatchRows = [
                ...(batchSeriesPrices[series.seriesId] || []),
                ...(titleSlug ? batchSeriesPrices[titleSlug] || [] : []),
              ];
              const reqVol = outcome.parsed.requestedVolume;
              const bestBatchRow =
                (reqVol !== null
                  ? resolveVolumePricesFromSeriesRows(
                      mergedBatchRows,
                      [`${series.seriesId}-${reqVol}`, titleSlug ? `${titleSlug}-${reqVol}` : ''].filter(
                        Boolean
                      ),
                      reqVol
                    )[0]
                  : null) ||
                mergedBatchRows[0] ||
                null;
              const batchDrop = bestBatchRow
                ? calculatePriceDrop(bestBatchRow.current_price, bestBatchRow.previous_price)
                : { hasDrop: false, discountPct: 0 };

              return (
                <div
                  key={series.seriesId}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenSeriesDetail(series, outcome.parsed.requestedVolume)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenSeriesDetail(series, outcome.parsed.requestedVolume);
                    }
                  }}
                  className="group relative flex cursor-pointer flex-col gap-4 overflow-hidden rounded-xl border border-white/10 bg-[#0B0B14]/85 p-4 transition-[transform,border-color,background-color,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-0.5 hover:border-violet-400/45 hover:bg-[#151428] hover:shadow-[0_14px_32px_-10px_rgba(124,58,237,0.34),0_0_0_1px_rgba(167,139,250,0.16)] active:translate-y-0 motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:flex-row sm:items-center sm:justify-between"
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-xl bg-gradient-to-r from-[#7C3AED]/[0.08] via-transparent to-violet-400/[0.06] opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                  />
                  <div className="relative flex min-w-0 flex-1 gap-4">
                    <ResultSeriesCover
                      series={series}
                      requestedVolume={outcome.parsed.requestedVolume}
                      fallbackSeriesCover={coverSrc}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-white transition-colors group-hover:text-violet-200 sm:text-lg">
                          {series.seriesTitle}
                        </h2>
                        {meta?.releaseYear && (
                          <span className="font-mono-nums text-xs text-gray-400">
                            ({meta.releaseYear})
                          </span>
                        )}
                        <span className="rounded-md border border-violet-400/35 bg-[#7C3AED]/15 px-2 py-0.5 text-[11px] font-semibold text-violet-200">
                          {series.genre}
                        </span>
                        {meta && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                            <span>{meta.communityScore.toFixed(1)}</span>
                          </span>
                        )}
                      </div>

                      <p className="mt-0.5 text-xs text-[#9CA3AF]">
                        Mangaka: <strong className="text-gray-200">{series.author}</strong> ·{' '}
                        {meta
                          ? `${meta.publicationStatus} · ${meta.totalVolumesLabel}`
                          : `${series.subgenre} · Tomos actualizados en vivo`}
                      </p>

                      {firstItem?.synopsis && (
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-gray-300">
                          {firstItem.synopsis}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="relative flex items-center justify-between gap-4 sm:flex-col sm:items-end sm:justify-center sm:shrink-0">
                    <div className="text-left sm:text-right">
                      {bestBatchRow ? (
                        <>
                          <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                            <span className="text-[11px] text-[#9CA3AF]">
                              {bestBatchRow.store_name}
                            </span>
                            {batchDrop.hasDrop && (
                              <span className="inline-flex items-center gap-0.5 rounded border border-emerald-400/60 bg-gradient-to-r from-[#7C3AED] to-emerald-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                                <TrendingDown className="h-2.5 w-2.5" aria-hidden="true" />
                                -{batchDrop.discountPct}%
                              </span>
                            )}
                          </div>
                          <div className="flex items-baseline gap-1.5 sm:justify-end">
                            {batchDrop.hasDrop && bestBatchRow.previous_price !== null && (
                              <span className="font-mono-nums text-xs text-gray-500 line-through">
                                {formatCurrencyPrice(
                                  bestBatchRow.previous_price,
                                  bestBatchRow.currency
                                )}
                              </span>
                            )}
                            <span className="font-mono-nums text-base font-bold text-emerald-300">
                              {formatCurrencyPrice(
                                bestBatchRow.current_price,
                                bestBatchRow.currency
                              )}
                            </span>
                          </div>
                        </>
                      ) : minSeriesPrice > 0 ? (
                        <>
                          <span className="block text-[11px] text-[#9CA3AF]">Desde</span>
                          <span className="font-mono-nums text-base font-bold text-emerald-300">
                            {formatPrice(minSeriesPrice, region)}
                          </span>
                        </>
                      ) : (
                        <span className="text-xs font-semibold text-emerald-300">
                          Consultar librerías
                        </span>
                      )}
                    </div>

                    <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white transition-colors group-hover:bg-[#6D28D9] whitespace-nowrap">
                      <span>Elegir tomo y tiendas</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Acceso rápido a búsqueda externa aunque haya coincidencias parciales locales */}
        {outcome.matches.length > 0 && !externalLoading && !externalResult && !externalError && (
          <div className="mt-5 flex flex-col items-start justify-between gap-3 rounded-xl border border-white/10 bg-[#0B0B14]/70 px-4 py-3.5 sm:flex-row sm:items-center">
            <p className="text-xs text-[#9CA3AF]">
              ¿Buscas otra serie o edición distinta para{' '}
              <strong className="text-gray-200">“{outcome.parsed.rawQuery}”</strong>?
            </p>
            <button
              type="button"
              onClick={() => void runExternalSearch(outcome.parsed.rawQuery)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-violet-400/40 bg-[#7C3AED]/15 px-3.5 py-1.5 text-xs font-semibold text-violet-100 transition-colors hover:bg-[#7C3AED]/30 hover:text-white whitespace-nowrap shrink-0"
            >
              <Globe className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
              <span>Buscar “{outcome.parsed.rawQuery}” en fuentes externas</span>
            </button>
          </div>
        )}

        {/* Filtro activo sin resultados dentro de matches existentes */}
        {outcome.matches.length > 0 && filteredMatches.length === 0 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0B0B14]/80 p-5 text-xs text-gray-300">
            <span>
              No hay coincidencias de “{outcome.parsed.rawQuery}” con los filtros actuales.
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveFilter('Todos');
                setFormatFilter('Todos');
                setBudgetFilter('all');
              }}
              className="rounded-lg bg-[#7C3AED] px-3.5 py-2 font-semibold text-white hover:bg-[#6D28D9]"
            >
              Mostrar todos los resultados
            </button>
          </div>
        )}

        {/* Sin coincidencias en el catálogo local */}
        {outcome.status === 'no_match' && !externalLoading && !externalResult && !externalError && (
          <div className="mt-5 flex flex-col items-start justify-between gap-4 rounded-xl border border-white/10 bg-[#0B0B14]/80 p-5 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-bold text-white">
                No encontramos “{outcome.parsed.rawQuery}” en el catálogo verificado
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">
                Prueba otro título de manga (ej. Hunter x Hunter, Naruto, Kaguya-sama, Berserk) o
                consulta fuentes externas de manga para ver su sinopsis y dónde comprarlo.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onCorrectSearch}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white hover:border-violet-400/50 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Corregir búsqueda</span>
              </button>
              <button
                type="button"
                onClick={() => void runExternalSearch(outcome.parsed.rawQuery)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6D28D9] whitespace-nowrap"
              >
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Buscar en fuentes externas</span>
              </button>
            </div>
          </div>
        )}

        {/* Complemento externo de Google Search / Gemini (100% manga) */}
        {(externalLoading || externalError || externalResult) && (
          <div className="mt-6 space-y-4 border-t border-white/10 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300">
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Búsqueda externa de mangas (fuera del catálogo local)</span>
              </span>
              {externalResult?.isDemoMode && (
                <span className="text-xs font-medium text-amber-200">
                  Precios y disponibilidad por confirmar en librería
                </span>
              )}
            </div>

            {externalLoading && (
              <div
                role="status"
                className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0B0B14]/75 p-5 text-sm text-gray-300"
              >
                <Loader2 className="h-5 w-5 animate-spin text-violet-400" aria-hidden="true" />
                <span>
                  Buscando sinopsis, ediciones y librerías para “{query}” en {regionCfg.label}...
                </span>
              </div>
            )}

            {externalError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-400/30 bg-rose-500/10 p-4 text-xs text-rose-100"
              >
                <span className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
                  <span>{externalError}</span>
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void runExternalSearch(query)}
                    className="rounded-lg border border-rose-300/40 px-3 py-1.5 font-semibold text-white hover:bg-rose-500/20"
                  >
                    Reintentar
                  </button>
                  <button
                    type="button"
                    onClick={onCorrectSearch}
                    className="rounded-lg border border-white/15 px-3 py-1.5 font-semibold text-gray-200 hover:text-white"
                  >
                    Corregir búsqueda
                  </button>
                </div>
              </div>
            )}

            {!externalLoading && externalResult && (
              <div className="space-y-4">
                {externalResult.demoReason && (
                  <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100">
                    {externalResult.demoReason}
                  </p>
                )}

                {externalResult.results.map((item) => {
                  const extSlug = getSeriesTitleSlug(item.seriesTitle);
                  const extRows = [
                    ...(batchSeriesPrices[item.id] || []),
                    ...(extSlug ? batchSeriesPrices[extSlug] || [] : []),
                  ];
                  return (
                    <ExternalMangaResultCard
                      key={item.id}
                      item={item}
                      region={region}
                      isSaved={savedIds.includes(item.id)}
                      preloadedSeriesPrices={extRows}
                      seriesBatchReady={batchSeriesDoneSignature === visibleSeriesSignature}
                      onToggleSaveExternalManga={onToggleSaveExternalManga}
                      onOpenExternalDetail={onOpenExternalDetail}
                      onTrackOfferClick={onTrackOfferClick}
                    />
                  );
                })}

                {externalResult.sources.length > 0 && (
                  <div className="rounded-xl border border-white/10 bg-[#0B0B14]/75 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                      Fuentes verificadas por Google Search
                    </p>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {externalResult.sources.map((src) => (
                        <li key={src.url}>
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-gray-200 transition-colors hover:border-violet-400/50 hover:text-white"
                          >
                            <span className="max-w-[220px] truncate">{src.title}</span>
                            <ArrowUpRight className="h-3 w-3 shrink-0 text-violet-300" aria-hidden="true" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
