import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpDown,
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  Globe,
  Layers,
  Loader2,
  PencilLine,
  RotateCcw,
  Star,
  Tags,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import {
  REGIONS,
  SERIES_METADATA,
  getBudgetPresetLabels,
  matchesBudgetFilter,
  matchesFormatFilter,
} from '../data/mangas.js';
import { findCatalogMangaByTitle } from '../data/mangaCatalog';
import { SeriesGroup, searchMangaCatalog, searchSeriesGroups } from '../lib/mangaSearch';
import { buildSeriesGroupFromExternalTitle } from '../lib/catalogAdapter';
import {
  buildFallbackAffiliateSearchUrl,
  STORE_FALLBACK_SEARCH,
} from '../lib/affiliate';
import {
  buildSpecialFixedPriceRecords,
  findSpecialCatalogEntry,
  SPECIAL_STORE_ORDER,
} from '../data/specialCatalog';
import {
  buildProfessionalFallbackMessage,
  fetchVolumeCover,
  getCachedCatalogBookCover,
  VolumeCoverResult,
} from '../services/coverService';
import { CoverLoadPhase } from '../hooks/useCoverLoader';
import { ImageWithFallback } from './ImageWithFallback';
import { StoreOfferList } from './StoreOfferList';
import { VolumePickerButton } from './VolumePickerButton';
import {
  calculatePriceDrop,
  fetchMangaPricesBySeriesIds,
  formatCurrencyPrice,
  getSeriesTitleSlug,
  GroundedPriceSource,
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
  isLikelyEnglishText,
  translateSynopsisToSpanish,
} from '../services/translateService';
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
  | 'Shōjo'
  | 'Acción / Fantasía'
  | 'Packs y Especiales';

const FILTER_TABS: ResultFilterTab[] = [
  'Todos',
  'Shonen',
  'Deportes',
  'Comedia romántica',
  'Seinen',
  'Shōjo',
  'Acción / Fantasía',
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
  savedIds: string[];
  preloadedSeriesPrices?: MangaPriceRecord[];
  seriesBatchReady?: boolean;
  onToggleSaveExternalManga: (item: GroundedMangaResult) => void;
  onOpenExternalDetail?: (series: SeriesGroup, requestedVolume: number | null) => void;
  onTrackOfferClick: (mangaTitle: string, store: string) => void;
}

function ExternalMangaResultCard({
  item,
  region,
  savedIds,
  preloadedSeriesPrices = [],
  seriesBatchReady = false,
  onToggleSaveExternalManga,
  onOpenExternalDetail,
  onTrackOfferClick,
}: ExternalMangaResultCardProps) {
  const [selectedVol, setSelectedVol] = useState<number>(
    item.volumeNumber !== null && item.volumeNumber >= 0 ? item.volumeNumber : 1
  );
  const currentVolSaveId =
    selectedVol === (item.volumeNumber ?? 1) ? item.id : `${item.id}-vol-${selectedVol}`;
  const isSaved = savedIds.includes(currentVolSaveId);
  const [userChangedVol, setUserChangedVol] = useState(false);
  const [liveVolumes, setLiveVolumes] = useState<LiveSeriesVolumesInfo | null>(null);
  const [loadingVolumes, setLoadingVolumes] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const [volCoverRes, setVolCoverRes] = useState<VolumeCoverResult | null>(null);
  const [loadingCover, setLoadingCover] = useState(false);
  const [coverStatus, setCoverStatus] = useState<{
    phase: CoverLoadPhase;
    activeSrc: string | null;
    hasError: boolean;
  }>({
    phase: 'placeholder',
    activeSrc: item.coverUrl || null,
    hasError: false,
  });
  const [livePrices, setLivePrices] = useState<LivePricesResult>({ prices: [], source: 'none' });
  const [groundedPriceSources, setGroundedPriceSources] = useState<GroundedPriceSource[]>([]);
  const [loadingPrices, setLoadingPrices] = useState(false);
  const [translatedSynopsisMap, setTranslatedSynopsisMap] = useState<Record<string, string>>({});

  const handleCoverStatusChange = useCallback(
    (status: { phase: CoverLoadPhase; activeSrc: string | null; hasError: boolean }) => {
      setCoverStatus(status);
    },
    []
  );

  useEffect(() => {
    const startVol = item.volumeNumber !== null && item.volumeNumber >= 0 ? item.volumeNumber : 1;
    setSelectedVol(startVol);
    setUserChangedVol(false);
    setVolCoverRes(null);
  }, [item.id, item.volumeNumber]);

  const catalogFallbackMeta = useMemo(
    () => findCatalogMangaByTitle(item.seriesTitle),
    [item.seriesTitle]
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoadingVolumes(true);
    const minFromKnown = Math.max(
      1,
      item.volumeNumber && item.volumeNumber > 0 ? item.volumeNumber : 1,
      catalogFallbackMeta?.totalVolumes || 0
    );

    fetchLiveSeriesVolumes(item.seriesTitle, {
      minKnownVolumes: minFromKnown,
      knownStatus:
        catalogFallbackMeta?.status === 'En publicación'
          ? 'En emisión'
          : catalogFallbackMeta?.status,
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
  }, [item.seriesTitle, item.volumeNumber, catalogFallbackMeta, refreshNonce]);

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

    fetchVolumeCover(item.seriesTitle, selectedVol, {
      signal: controller.signal,
      alternateTitles: liveVolumes?.alternateTitles || [],
      skipAiVerification: true,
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
    setGroundedPriceSources([]);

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
          setGroundedPriceSources(res.sources || []);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLivePrices({ prices: [], source: 'none' });
          setGroundedPriceSources([]);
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
    const baselineMax = Math.max(
      item.volumeNumber && item.volumeNumber > 0 ? item.volumeNumber : 1,
      catalogFallbackMeta?.totalVolumes || 0
    );
    const volSet = new Set<number>(
      Array.from({ length: baselineMax }, (_, i) => i + 1)
    );
    if (liveVolumes?.availableVolumes?.length) {
      for (const v of liveVolumes.availableVolumes) volSet.add(v);
    }
    if (item.volumeNumber === 0 || selectedVol === 0) {
      volSet.add(0);
    }
    return Array.from(volSet).sort((a, b) => a - b);
  }, [liveVolumes?.availableVolumes, catalogFallbackMeta, item.volumeNumber, selectedVol]);

  const coverRawChain = useMemo(() => {
    if (loadingCover && (userChangedVol || item.volumeNumber !== selectedVol)) {
      return [];
    }
    return volCoverRes && volCoverRes.source !== 'fallback'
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
  }, [
    loadingCover,
    userChangedVol,
    item.volumeNumber,
    item.coverUrl,
    item.fallbackCoverUrls,
    item.fallbackCoverUrl,
    selectedVol,
    volCoverRes,
    liveVolumes?.coverUrl,
  ]);

  const activeCover = !coverStatus.hasError ? coverStatus.activeSrc || '' : '';
  const showingSeriesFallback =
    selectedVol !== 1 &&
    Boolean(activeCover) &&
    (volCoverRes
      ? Boolean(volCoverRes.isSeriesFallback)
      : userChangedVol || item.volumeNumber !== selectedVol
        ? !loadingCover
        : Boolean(item.isSeriesCoverFallback));

  const displayTitle = liveVolumes?.canonicalTitle || item.seriesTitle;
  const rawSynopsisCandidate = useMemo(() => {
    const itemSyn = item.synopsis?.trim() || '';
    const liveSyn = liveVolumes?.synopsis?.trim() || '';
    if (itemSyn && !isLikelyEnglishText(itemSyn)) {
      return itemSyn;
    }
    return itemSyn || liveSyn;
  }, [item.synopsis, liveVolumes?.synopsis]);

  useEffect(() => {
    if (!rawSynopsisCandidate || !isLikelyEnglishText(rawSynopsisCandidate)) return;
    if (translatedSynopsisMap[rawSynopsisCandidate]) return;

    const controller = new AbortController();
    void translateSynopsisToSpanish(rawSynopsisCandidate, controller.signal)
      .then((spanish) => {
        if (!controller.signal.aborted && spanish && spanish !== rawSynopsisCandidate) {
          setTranslatedSynopsisMap((prev) => ({
            ...prev,
            [rawSynopsisCandidate]: spanish,
          }));
        }
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [rawSynopsisCandidate, translatedSynopsisMap]);

  const resolvedSynopsis =
    (rawSynopsisCandidate && translatedSynopsisMap[rawSynopsisCandidate]) ||
    rawSynopsisCandidate;
  const displaySynopsis =
    resolvedSynopsis.length > 460
      ? `${resolvedSynopsis.slice(0, 460)}…`
      : resolvedSynopsis;
  const displayAuthor = liveVolumes?.author || item.author;
  const statusLabel =
    liveVolumes && liveVolumes.publicationStatus !== 'Desconocido'
      ? liveVolumes.publicationStatus
      : 'En catálogo externo';

  return (
    <article className="group relative grid grid-cols-1 gap-5 rounded-2xl border border-white/10 bg-[#0B0B14]/85 p-4 transition-[border-color,background-color,box-shadow] duration-200 hover:border-violet-400/45 hover:bg-[#141326] hover:shadow-[0_14px_32px_-10px_rgba(124,58,237,0.3)] sm:p-5 lg:grid-cols-[175px_1fr]">
      <div className="mx-auto flex w-full max-w-[260px] flex-col items-center lg:mx-0 lg:max-w-none lg:items-stretch">
        <div className="relative aspect-[2/3] w-40 overflow-hidden rounded-xl border border-white/15 bg-[#131324] shadow-md lg:w-full">
          <ImageWithFallback
            key={`${item.id}-vol-${selectedVol}`}
            src={coverRawChain[0]}
            fallbackUrls={coverRawChain.slice(1)}
            alt={`Portada de ${displayTitle} Tomo #${selectedVol}`}
            title={displayTitle}
            volumeNumber={selectedVol}
            externalLoading={loadingCover}
            loading="eager"
            fetchPriority="high"
            minWidth={100}
            minHeight={100}
            onStatusChange={handleCoverStatusChange}
          />

          {loadingCover && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0B0B14]/70 backdrop-blur-sm">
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
              id: currentVolSaveId,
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
            className="mt-2 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-violet-400/35 bg-[#7C3AED]/15 px-2.5 py-1.5 text-xs font-semibold text-violet-100 transition-colors hover:bg-[#7C3AED]/30 hover:text-white lg:min-h-[36px]"
          >
            <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Ficha completa</span>
          </button>
        )}

        {/* En móvil/tablet: selector de tomos debajo del botón de Guardar en Mi Vault */}
        <div className="mt-2.5 flex w-full justify-center lg:hidden">
          <VolumePickerButton
            seriesTitle={displayTitle}
            selectedVolume={selectedVol}
            availableVolumes={availableVolumes}
            loadingVolumes={loadingVolumes}
            onSelectVolume={(vol) => {
              setUserChangedVol(true);
              setSelectedVol(vol);
            }}
            onRefreshVolumes={() => setRefreshNonce((n) => n + 1)}
            compact
            popoverAlign="center"
          />
        </div>
      </div>

      <div className="min-w-0 space-y-4">
        <div className="text-center lg:text-left">
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-medium text-violet-300 lg:justify-start">
            <span>{statusLabel}</span>
            <span>·</span>
            <span className="rounded border border-violet-400/35 bg-[#7C3AED]/20 px-2 py-0.5 text-[11px] font-bold text-violet-100">
              {loadingVolumes
                ? 'Cargando tomos...'
                : `${availableVolumes.length} ${
                    availableVolumes.length === 1 ? 'tomo' : 'tomos'
                  }`}
            </span>
          </div>
          <h3 className="font-display mt-1.5 text-xl font-extrabold uppercase text-white [text-wrap:balance] sm:text-2xl">
            {displayTitle} — <span className="text-violet-300">Tomo #{selectedVol}</span>
          </h3>
          <p className="mt-1 text-xs text-[#9CA3AF]">
            Mangaka: {displayAuthor}
            {liveVolumes?.releaseYear ? ` · Año ${liveVolumes.releaseYear}` : ''}
          </p>
          <div className="mt-3 hidden lg:block">
            <VolumePickerButton
              seriesTitle={displayTitle}
              selectedVolume={selectedVol}
              availableVolumes={availableVolumes}
              loadingVolumes={loadingVolumes}
              onSelectVolume={(vol) => {
                setUserChangedVol(true);
                setSelectedVol(vol);
              }}
              onRefreshVolumes={() => setRefreshNonce((n) => n + 1)}
              compact
              popoverAlign="left"
            />
          </div>
          <p className="mt-3 text-left text-sm leading-relaxed text-gray-200">{displaySynopsis}</p>
        </div>

        {/* Comparativa vertical de tiendas para el tomo elegido (Físico / Digital) */}
        <StoreOfferList
          title={displayTitle}
          volumeNumber={selectedVol}
          isbn={volCoverRes?.isbn || null}
          region={region}
          livePrices={livePrices.prices}
          liveLoading={loadingPrices}
          onTrackOfferClick={onTrackOfferClick}
        />

        {groundedPriceSources.length > 0 && (
          <div className="rounded-xl border border-white/10 bg-[#0B0B14]/70 px-3.5 py-2.5">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-violet-300">
              <Globe className="h-3 w-3" aria-hidden="true" />
              <span>Fuentes de precios (Google Search)</span>
            </p>
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {groundedPriceSources.map((src) => (
                <li key={src.url}>
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-gray-200 transition-colors hover:border-violet-400/50 hover:text-white"
                  >
                    <span className="max-w-[190px] truncate">{src.title}</span>
                    <ArrowUpRight className="h-3 w-3 shrink-0 text-violet-300" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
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
  const [coverStatus, setCoverStatus] = useState<{
    phase: CoverLoadPhase;
    activeSrc: string | null;
    hasError: boolean;
  }>({
    phase: 'placeholder',
    activeSrc: fallbackSeriesCover || null,
    hasError: false,
  });

  const handleStatusChange = useCallback(
    (status: { phase: CoverLoadPhase; activeSrc: string | null; hasError: boolean }) => {
      setCoverStatus(status);
    },
    []
  );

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
      skipAiVerification: true,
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

  const rawChain = useMemo(() => {
    return requestedVolume !== null && volCover
      ? [volCover.coverUrl, ...volCover.fallbackUrls, fallbackSeriesCover]
      : [fallbackSeriesCover];
  }, [requestedVolume, volCover, fallbackSeriesCover]);

  const activeSrc = !coverStatus.hasError ? coverStatus.activeSrc || '' : '';
  const showSeriesFallbackNotice =
    Boolean(activeSrc) &&
    requestedVolume !== null &&
    requestedVolume !== 1 &&
    (volCover ? volCover.isSeriesFallback : !loading && requestedVolume !== 1);

  return (
    <div className="relative h-28 w-20 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#131324] shadow-md">
      <ImageWithFallback
        src={rawChain[0]}
        fallbackUrls={rawChain.slice(1)}
        alt={`Portada de ${series.seriesTitle}${
          requestedVolume !== null ? ` Tomo #${requestedVolume}` : ''
        }`}
        title={series.seriesTitle}
        volumeNumber={requestedVolume}
        externalLoading={loading}
        loading="eager"
        minWidth={100}
        minHeight={100}
        compact
        imgClassName="group-hover:scale-[1.03]"
        onStatusChange={handleStatusChange}
      />

      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0B0B14]/65 backdrop-blur-xs">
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
  const [mobileFilterMenu, setMobileFilterMenu] = useState<
    'genre' | 'format' | 'budget' | 'sort' | null
  >(null);
  const mobileFilterBarRef = useRef<HTMLDivElement>(null);
  const [batchSeriesPrices, setBatchSeriesPrices] = useState<Record<string, MangaPriceRecord[]>>(
    {}
  );
  const [batchSeriesDoneSignature, setBatchSeriesDoneSignature] = useState<string>('');

  // Estado del complemento externo (Google Search / Gemini solo manga)
  const [manualExternalNonce, setManualExternalNonce] = useState(0);
  const [externalResult, setExternalResult] = useState<MangaSearchResult | null>(null);
  const [externalLoading, setExternalLoading] = useState(false);
  const [externalError, setExternalError] = useState<string | null>(null);
  const externalAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!mobileFilterMenu) return;
    function handleOutside(e: MouseEvent) {
      if (mobileFilterBarRef.current && !mobileFilterBarRef.current.contains(e.target as Node)) {
        setMobileFilterMenu(null);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setMobileFilterMenu(null);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [mobileFilterMenu]);

  useEffect(() => {
    setManualExternalNonce(0);
  }, [query]);

  useEffect(() => {
    externalAbortRef.current?.abort();
    setActiveFilter('Todos');
    setFormatFilter('Todos');
    setBudgetFilter('all');
    setSortOrder('relevance');
    setMobileFilterMenu(null);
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
    if (
      query.trim().length >= 2 &&
      ((externalSearchNonce > 0 && outcome.status === 'no_match') || manualExternalNonce > 0)
    ) {
      void runExternalSearch(query);
    }
    return () => {
      externalAbortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSearchNonce, manualExternalNonce, outcome.status, query, region]);

  const budgetPresets = getBudgetPresetLabels(region);

  const getSeriesBatchRows = useCallback(
    (series: SeriesGroup): MangaPriceRecord[] => {
      const slug = getSeriesTitleSlug(series.seriesTitle);
      return [
        ...(batchSeriesPrices[series.seriesId] || []),
        ...(slug ? batchSeriesPrices[slug] || [] : []),
      ];
    },
    [batchSeriesPrices]
  );

  const getSeriesMinPrice = useCallback(
    (series: SeriesGroup): number | null => {
      const targetCurrency = REGION_MAP[region]?.currency || 'EUR';
      const totals: number[] = [];

      for (const row of getSeriesBatchRows(series)) {
        if (
          row.region === region &&
          row.currency === targetCurrency &&
          typeof row.price === 'number' &&
          row.price > 0
        ) {
          totals.push(row.price + (row.shipping_cost ?? 0));
        }
      }

      return totals.length > 0 ? Math.min(...totals) : null;
    },
    [region, getSeriesBatchRows]
  );

  const getSeriesMaxDiscount = useCallback(
    (series: SeriesGroup): number => {
      let maxPct = 0;

      for (const row of getSeriesBatchRows(series)) {
        if (row.region === region && row.price > 0) {
          const drop = calculatePriceDrop(row.price, row.previous_price);
          if (drop.hasDrop && drop.discountPct > maxPct) {
            maxPct = drop.discountPct;
          }
        }
      }

      return maxPct;
    },
    [region, getSeriesBatchRows]
  );

  const baseFilteredMatches = useMemo(() => {
    return outcome.matches.filter(({ series }) => {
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
  }, [outcome.matches, activeFilter, formatFilter, budgetFilter, region]);

  const hasAnyVerifiedPrices = useMemo(
    () => baseFilteredMatches.some(({ series }) => getSeriesMinPrice(series) !== null),
    [baseFilteredMatches, getSeriesMinPrice]
  );

  const hasAnyVerifiedDiscounts = useMemo(
    () => baseFilteredMatches.some(({ series }) => getSeriesMaxDiscount(series) > 0),
    [baseFilteredMatches, getSeriesMaxDiscount]
  );

  useEffect(() => {
    if (
      (sortOrder === 'price' && !hasAnyVerifiedPrices) ||
      (sortOrder === 'discount' && !hasAnyVerifiedDiscounts)
    ) {
      setSortOrder('relevance');
    }
  }, [sortOrder, hasAnyVerifiedPrices, hasAnyVerifiedDiscounts]);

  const filteredMatches = useMemo(() => {
    if (sortOrder === 'price' && hasAnyVerifiedPrices) {
      return [...baseFilteredMatches].sort((a, b) => {
        const priceA = getSeriesMinPrice(a.series);
        const priceB = getSeriesMinPrice(b.series);
        if (priceA === null && priceB === null) return 0;
        if (priceA === null) return 1;
        if (priceB === null) return -1;
        return priceA - priceB;
      });
    }
    if (sortOrder === 'discount' && hasAnyVerifiedDiscounts) {
      return [...baseFilteredMatches].sort(
        (a, b) => getSeriesMaxDiscount(b.series) - getSeriesMaxDiscount(a.series)
      );
    }
    return baseFilteredMatches;
  }, [
    baseFilteredMatches,
    sortOrder,
    hasAnyVerifiedPrices,
    hasAnyVerifiedDiscounts,
    getSeriesMinPrice,
    getSeriesMaxDiscount,
  ]);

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
              {regionCfg.flag} {regionCfg.label} ({regionCfg.currency})
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <h1
                id="search-results-heading"
                className="font-display text-2xl font-extrabold uppercase tracking-tight text-white sm:text-3xl"
              >
                Resultados: “{outcome.parsed.rawQuery}”
              </h1>
              {outcome.parsed.requestedVolume !== null && (
                <span className="rounded-lg border border-violet-400/45 bg-[#7C3AED]/25 px-2.5 py-1 text-xs font-bold text-violet-100">
                  Tomo #{outcome.parsed.requestedVolume}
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

        {/* Filtros rápidos: botones compactos con icono en responsiva (< md), barra completa en escritorio */}
        {outcome.matches.length > 0 && (
          <div className="mt-4 border-b border-white/10 pb-4">
            {/* Barra responsiva (< md) con botones de icono desplegables */}
            <div ref={mobileFilterBarRef} className="relative md:hidden">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setMobileFilterMenu((prev) => (prev === 'genre' ? null : 'genre'))
                  }
                  aria-expanded={mobileFilterMenu === 'genre'}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    activeFilter !== 'Todos' || mobileFilterMenu === 'genre'
                      ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white'
                      : 'border-white/12 bg-white/[0.04] text-gray-200 hover:text-white'
                  }`}
                >
                  <Tags className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
                  <span>{activeFilter === 'Todos' ? 'Géneros' : activeFilter}</span>
                  <ChevronDown
                    className={`h-3 w-3 shrink-0 transition-transform ${
                      mobileFilterMenu === 'genre' ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setMobileFilterMenu((prev) => (prev === 'format' ? null : 'format'))
                  }
                  aria-expanded={mobileFilterMenu === 'format'}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    formatFilter !== 'Todos' || mobileFilterMenu === 'format'
                      ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white'
                      : 'border-white/12 bg-white/[0.04] text-gray-200 hover:text-white'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
                  <span>{formatFilter === 'Todos' ? 'Edición' : formatFilter}</span>
                  <ChevronDown
                    className={`h-3 w-3 shrink-0 transition-transform ${
                      mobileFilterMenu === 'format' ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setMobileFilterMenu((prev) => (prev === 'budget' ? null : 'budget'))
                  }
                  aria-expanded={mobileFilterMenu === 'budget'}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    budgetFilter !== 'all' || mobileFilterMenu === 'budget'
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                      : 'border-white/12 bg-white/[0.04] text-gray-200 hover:text-white'
                  }`}
                >
                  <Wallet className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                  <span>
                    {budgetFilter === 'all'
                      ? 'Precio'
                      : budgetFilter === 'budget'
                        ? budgetPresets.budgetLabel
                        : budgetPresets.midLabel}
                  </span>
                  <ChevronDown
                    className={`h-3 w-3 shrink-0 transition-transform ${
                      mobileFilterMenu === 'budget' ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setMobileFilterMenu((prev) => (prev === 'sort' ? null : 'sort'))
                  }
                  aria-expanded={mobileFilterMenu === 'sort'}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    sortOrder !== 'relevance' || mobileFilterMenu === 'sort'
                      ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white'
                      : 'border-white/12 bg-white/[0.04] text-gray-200 hover:text-white'
                  }`}
                >
                  <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
                  <span>
                    {sortOrder === 'relevance'
                      ? 'Ordenar'
                      : sortOrder === 'price'
                        ? 'Menor precio'
                        : 'Mayor desc.'}
                  </span>
                  <ChevronDown
                    className={`h-3 w-3 shrink-0 transition-transform ${
                      mobileFilterMenu === 'sort' ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {(activeFilter !== 'Todos' ||
                  formatFilter !== 'Todos' ||
                  budgetFilter !== 'all' ||
                  sortOrder !== 'relevance') && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFilter('Todos');
                      setFormatFilter('Todos');
                      setBudgetFilter('all');
                      setSortOrder('relevance');
                      setMobileFilterMenu(null);
                    }}
                    aria-label="Restablecer filtros"
                    title="Restablecer filtros"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] text-gray-300 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              {mobileFilterMenu && (
                <div
                  role="listbox"
                  aria-label="Opciones de filtro"
                  className="mt-2 rounded-xl border border-white/15 bg-[#121224]/98 p-1.5 shadow-[0_18px_42px_rgba(0,0,0,0.85)] backdrop-blur-xl"
                >
                  {mobileFilterMenu === 'genre' &&
                    FILTER_TABS.map((tab) => {
                      const active = activeFilter === tab;
                      return (
                        <button
                          key={`m-tab-${tab}`}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            setActiveFilter(tab);
                            setMobileFilterMenu(null);
                          }}
                          className={`flex min-h-[36px] w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs font-semibold transition-colors ${
                            active ? 'bg-[#7C3AED]/25 text-white' : 'text-gray-300 hover:bg-white/[0.06]'
                          }`}
                        >
                          <span>{tab}</span>
                          {active && <Check className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />}
                        </button>
                      );
                    })}

                  {mobileFilterMenu === 'format' &&
                    FORMAT_FILTERS.map((fmt) => {
                      const active = formatFilter === fmt;
                      return (
                        <button
                          key={`m-fmt-${fmt}`}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            setFormatFilter(fmt);
                            setMobileFilterMenu(null);
                          }}
                          className={`flex min-h-[36px] w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs font-semibold transition-colors ${
                            active ? 'bg-[#7C3AED]/25 text-white' : 'text-gray-300 hover:bg-white/[0.06]'
                          }`}
                        >
                          <span>{fmt}</span>
                          {active && <Check className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />}
                        </button>
                      );
                    })}

                  {mobileFilterMenu === 'budget' &&
                    (
                      [
                        { id: 'all', label: 'Todos los precios' },
                        { id: 'budget', label: budgetPresets.budgetLabel },
                        { id: 'mid', label: budgetPresets.midLabel },
                      ] as Array<{ id: BudgetFilter; label: string }>
                    ).map((opt) => {
                      const active = budgetFilter === opt.id;
                      return (
                        <button
                          key={`m-budget-${opt.id}`}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            setBudgetFilter(opt.id);
                            setMobileFilterMenu(null);
                          }}
                          className={`flex min-h-[36px] w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-emerald-500/20 text-emerald-100'
                              : 'text-gray-300 hover:bg-white/[0.06]'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {active && <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />}
                        </button>
                      );
                    })}

                  {mobileFilterMenu === 'sort' &&
                    (
                      [
                        { id: 'relevance', label: 'Relevancia', disabled: false },
                        { id: 'price', label: 'Menor precio', disabled: !hasAnyVerifiedPrices },
                        {
                          id: 'discount',
                          label: 'Mayor descuento',
                          disabled: !hasAnyVerifiedDiscounts,
                        },
                      ] as Array<{ id: ResultsSortOrder; label: string; disabled: boolean }>
                    ).map((opt) => {
                      const active = sortOrder === opt.id;
                      return (
                        <button
                          key={`m-sort-${opt.id}`}
                          type="button"
                          role="option"
                          aria-selected={active}
                          disabled={opt.disabled}
                          onClick={() => {
                            if (opt.disabled) return;
                            setSortOrder(opt.id);
                            setMobileFilterMenu(null);
                          }}
                          className={`flex min-h-[36px] w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                            active ? 'bg-[#7C3AED]/25 text-white' : 'text-gray-300 hover:bg-white/[0.06]'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {active && <Check className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />}
                        </button>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Vista escritorio (md+): filtros horizontales completos */}
            <div className="hidden md:block space-y-3">
              <div className="flex flex-row items-center justify-between gap-3">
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

                <label
                  title={
                    !hasAnyVerifiedPrices || !hasAnyVerifiedDiscounts
                      ? 'Algunas opciones de orden por precio o descuento están desactivadas porque no hay suficientes ofertas verificadas en estos resultados.'
                      : undefined
                  }
                  className="flex min-h-[34px] items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-gray-300 shrink-0"
                >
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
                    <option
                      value="price"
                      disabled={!hasAnyVerifiedPrices}
                      title={
                        !hasAnyVerifiedPrices
                          ? 'Desactivado: no hay precios verificados en estos resultados'
                          : 'Ordenar por menor precio total verificado (incluye envío)'
                      }
                      className="bg-[#121222] text-white disabled:text-gray-500"
                    >
                      Menor precio
                    </option>
                    <option
                      value="discount"
                      disabled={!hasAnyVerifiedDiscounts}
                      title={
                        !hasAnyVerifiedDiscounts
                          ? 'Desactivado: no hay descuentos verificados en estos resultados'
                          : 'Ordenar por mayor descuento verificado'
                      }
                      className="bg-[#121222] text-white disabled:text-gray-500"
                    >
                      Mayor descuento
                    </option>
                  </select>
                </label>
              </div>

              <div className="flex flex-row flex-wrap items-center justify-between gap-2.5">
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
              const titleSlug = getSeriesTitleSlug(series.seriesTitle);
              const reqVol = outcome.parsed.requestedVolume;
              const specialEntryForCard = findSpecialCatalogEntry({
                seriesId: series.seriesId,
                title: series.seriesTitle,
                volumeNumber: reqVol ?? 1,
              });
              const fallbackSpecialRows = specialEntryForCard
                ? buildSpecialFixedPriceRecords(specialEntryForCard, series.seriesId, region)
                : [];
              const mergedBatchRows = [
                ...(batchSeriesPrices[series.seriesId] || []),
                ...(titleSlug ? batchSeriesPrices[titleSlug] || [] : []),
                ...fallbackSpecialRows,
              ].filter((row) => row.region === region && row.price > 0);
              const volPool =
                reqVol !== null
                  ? resolveVolumePricesFromSeriesRows(mergedBatchRows, [], reqVol)
                  : mergedBatchRows;
              const preferredCurr =
                volPool.find((r) => r.currency === regionCfg.currency)?.currency ||
                volPool[0]?.currency ||
                regionCfg.currency;
              const sortedVolPool = [...volPool]
                .filter((r) => r.currency === preferredCurr)
                .sort((a, b) => a.price - b.price);
              const bestBatchRow =
                sortedVolPool.find((r) => r.in_stock !== false) ||
                sortedVolPool[0] ||
                null;
              const batchDrop = bestBatchRow
                ? calculatePriceDrop(bestBatchRow.price, bestBatchRow.previous_price)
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

                      <p className="mt-0.5 text-xs text-[#B4B9C7]">
                        {(() => {
                          const totalVolCount = Math.max(
                            series.totalVolumes || 0,
                            series.availableVolumes.length
                          );
                          const statusLabel =
                            series.publicationStatus || meta?.publicationStatus || 'En publicación';
                          const volRangeLabel = `${totalVolCount} ${
                            totalVolCount === 1 ? 'tomo' : 'tomos'
                          } (Tomo 1${totalVolCount > 1 ? `–${totalVolCount}` : ''})`;
                          return (
                            <>
                              Mangaka: <strong className="text-gray-200">{series.author}</strong> ·{' '}
                              <span className="font-semibold text-violet-200">{volRangeLabel}</span>{' '}
                              · {statusLabel}
                            </>
                          );
                        })()}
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
                            <span className="text-[11px] text-[#B4B9C7]">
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
                                bestBatchRow.price,
                                bestBatchRow.currency
                              )}
                            </span>
                          </div>
                        </>
                      ) : (
                        <span className="text-xs font-semibold text-gray-300">
                          Ver precio en tienda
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
            <p className="text-xs text-[#B4B9C7]">
              ¿Buscas otra serie o edición distinta para{' '}
              <strong className="text-gray-200">“{outcome.parsed.rawQuery}”</strong>?
            </p>
            <button
              type="button"
              onClick={() => setManualExternalNonce((n) => n + 1)}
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

        {/* Sin coincidencias en el catálogo local — Estado vacío útil con respaldo "Consultar precio en la página" */}
        {outcome.status === 'no_match' && !externalLoading && !externalResult && !externalError && (
          <div className="mt-5 space-y-5">
            <div className="rounded-xl border border-[#7C3AED]/35 bg-[#0B0B14]/85 p-4 sm:p-5">
              <div className="flex flex-col items-start justify-between gap-3.5 sm:flex-row sm:items-center sm:gap-4">
                <div>
                  <span className="inline-flex items-center rounded-md border border-violet-400/35 bg-[#7C3AED]/20 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-violet-200 sm:text-[11px]">
                    Consultar precio en tiendas
                  </span>
                  <h2 className="mt-2 text-base font-bold text-white">
                    No encontramos “{outcome.parsed.rawQuery}” en el catálogo
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#B4B9C7]">
                    Puedes buscar{' '}
                    <strong className="text-white">“{outcome.parsed.rawQuery}”</strong>{' '}
                    directamente en Buscalibre, Amazon o Mercado Libre:
                  </p>
                </div>
                <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-2.5">
                  <button
                    type="button"
                    onClick={onCorrectSearch}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white hover:border-violet-400/50 whitespace-nowrap sm:min-h-[38px] sm:w-auto"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Corregir búsqueda</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setManualExternalNonce((n) => n + 1)}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6D28D9] whitespace-nowrap sm:min-h-[38px] sm:w-auto"
                  >
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Buscar ficha externa</span>
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {SPECIAL_STORE_ORDER.map((storeKey) => {
                  const storeLabel = STORE_FALLBACK_SEARCH[storeKey].nombre;
                  const href = buildFallbackAffiliateSearchUrl(
                    storeKey,
                    outcome.parsed.rawQuery,
                    region
                  );
                  return (
                    <a
                      key={storeKey}
                      href={href}
                      target="_blank"
                      rel="nofollow sponsored noopener noreferrer"
                      onClick={() => onTrackOfferClick(outcome.parsed.rawQuery, storeLabel)}
                      className="inline-flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-violet-400/40 bg-[#7C3AED]/18 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:border-violet-300 hover:bg-[#7C3AED]/35"
                    >
                      <span>Buscar en {storeLabel}</span>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-violet-200" aria-hidden="true" />
                    </a>
                  );
                })}
              </div>
            </div>

            <StoreOfferList
              title={outcome.parsed.seriesQuery || outcome.parsed.rawQuery}
              volumeNumber={outcome.parsed.requestedVolume}
              region={region}
              isEmptyCatalogFallback
              onTrackOfferClick={onTrackOfferClick}
            />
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
                className="space-y-3.5 rounded-xl border border-white/10 bg-[#0B0B14]/75 p-4 text-xs text-gray-300 sm:space-y-4 sm:p-5 sm:text-sm"
              >
                <div className="flex items-center gap-2.5 sm:gap-3">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-violet-400 sm:h-5 sm:w-5" aria-hidden="true" />
                  <span className="leading-snug">
                    Buscando ediciones y tiendas para <strong className="text-white">“{query}”</strong> en {regionCfg.label}...
                  </span>
                </div>
                <div className="flex gap-3 sm:gap-4" aria-hidden="true">
                  <div className="animate-tenkai-shimmer h-28 w-20 shrink-0 rounded-xl border border-white/10 sm:h-36 sm:w-24" />
                  <div className="flex-1 space-y-2 pt-0.5 sm:space-y-2.5 sm:pt-1">
                    <div className="animate-tenkai-shimmer h-4 w-3/4 rounded-md sm:w-48" />
                    <div className="animate-tenkai-shimmer h-3 w-1/2 rounded-md sm:w-32" />
                    <div className="animate-tenkai-shimmer h-3 w-full rounded-md" />
                    <div className="animate-tenkai-shimmer h-3 w-4/5 rounded-md" />
                  </div>
                </div>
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
                      savedIds={savedIds}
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
