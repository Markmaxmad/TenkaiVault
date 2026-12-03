import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  BellRing,
  Bookmark,
  BookOpen,
  Check,
  Clock,
  Compass,
  Globe,
  Layers,
  Loader2,
  Mail,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Star,
  Tablet,
  TrendingDown,
  X,
} from 'lucide-react';
import {
  REGIONS,
  RELATED_SERIES_GRAPH,
  SERIES_METADATA,
  formatPrice,
  formatVerifiedDate,
  getBestOffer,
  getOfferBreakdown,
} from '../data/mangas.js';
import {
  getStockAlertForItem,
  removeStockAlert,
  saveStockAlert,
} from '../lib/supabase.js';
import { SeriesGroup } from '../lib/mangaSearch';
import { searchMangaWithGoogle } from '../services/geminiSearch';
import {
  MangaItem,
  MangaSearchResult,
  RegionCode,
  SeriesMetadata,
  StockAlertRecord,
} from '../types/manga';
import { MangaCoverArt } from './MangaCoverArt';
import { ImageWithFallback } from './ImageWithFallback';
import {
  buildProfessionalFallbackMessage,
  fetchVolumeCover,
  getCachedCatalogBookCover,
  VolumeCoverResult,
} from '../services/coverService';
import {
  buildVolumePurchaseLinks,
  calculatePriceDrop,
  fetchLiveMangaPrices,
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
  LiveSeriesVolumesInfo,
} from '../services/volumeCatalogService';

interface MangaDetailViewProps {
  series: SeriesGroup;
  allSeries: SeriesGroup[];
  initialEditionName?: string | null;
  initialVolumeNumber?: number | null;
  requestedVolume?: number | null;
  cameFromResults?: boolean;
  region: RegionCode;
  onRegionChange: (region: RegionCode) => void;
  liveCovers: Record<number, string>;
  liveCatalogCovers?: Record<number, string>;
  savedIds: string[];
  userId?: string | null;
  userEmail?: string | null;
  onVolumeOrEditionChange?: (volumeNumber: number | null, editionName: string) => void;
  onToggleSave: (manga: MangaItem) => void;
  onSelectRelatedSeries: (series: SeriesGroup) => void;
  onBackToCatalog: () => void;
  onBackToResults?: () => void;
  onTrackOfferClick: (mangaTitle: string, store: string) => void;
  onNotifyToast?: (message: string) => void;
}

const REGION_MAP = REGIONS as Record<
  RegionCode,
  { code: RegionCode; label: string; currency: string; flag: string; storesNote: string }
>;

const METADATA_DICT = SERIES_METADATA as Record<string, SeriesMetadata>;

export function MangaDetailView({
  series,
  allSeries,
  initialEditionName,
  initialVolumeNumber,
  requestedVolume = null,
  cameFromResults = false,
  region,
  onRegionChange,
  liveCovers,
  liveCatalogCovers = {},
  savedIds,
  userId = null,
  userEmail = null,
  onVolumeOrEditionChange,
  onToggleSave,
  onSelectRelatedSeries,
  onBackToCatalog,
  onBackToResults,
  onTrackOfferClick,
  onNotifyToast,
}: MangaDetailViewProps) {
  const [selectedEditionName, setSelectedEditionName] = useState<string>(() => {
    if (
      initialEditionName &&
      series.editions.some((e) => e.editionName === initialEditionName)
    ) {
      return initialEditionName;
    }
    if (requestedVolume !== null) {
      const matchEd = series.editions.find((e) =>
        e.items.some((i) => i.volumeNumber === requestedVolume)
      );
      if (matchEd) return matchEd.editionName;
    }
    return series.editions[0]?.editionName || '';
  });

  const [selectedVolumeNum, setSelectedVolumeNum] = useState<number | null>(() => {
    const startVol = initialVolumeNumber ?? requestedVolume;
    if (startVol !== null) return startVol;
    return series.editions[0]?.items[0]?.volumeNumber ?? 1;
  });

  const [userPickedCatalogVol, setUserPickedCatalogVol] = useState(false);
  const [missingVolResult, setMissingVolResult] = useState<MangaSearchResult | null>(null);
  const [missingVolLoading, setMissingVolLoading] = useState(false);

  const [activeAlert, setActiveAlert] = useState<StockAlertRecord | null>(null);
  const [alertFormOpen, setAlertFormOpen] = useState(false);
  const [alertEmail, setAlertEmail] = useState(userEmail || '');
  const [alertError, setAlertError] = useState<string | null>(null);
  const [alertSaving, setAlertSaving] = useState(false);

  const alertSectionRef = useRef<HTMLDivElement | null>(null);
  const alertEmailInputRef = useRef<HTMLInputElement | null>(null);

  const [volumeCoverResult, setVolumeCoverResult] = useState<VolumeCoverResult | null>(null);
  const [coverLoading, setCoverLoading] = useState(false);

  const [seriesSupabasePrices, setSeriesSupabasePrices] = useState<MangaPriceRecord[]>([]);
  const [seriesBatchDoneKey, setSeriesBatchDoneKey] = useState<string | null>(null);
  const [livePricesResult, setLivePricesResult] = useState<LivePricesResult>({
    prices: [],
    source: 'none',
  });
  const [livePricesLoading, setLivePricesLoading] = useState(false);

  const [liveVolumesInfo, setLiveVolumesInfo] = useState<LiveSeriesVolumesInfo | null>(null);
  const [liveVolumesLoading, setLiveVolumesLoading] = useState(false);
  const [volumeRangeIdx, setVolumeRangeIdx] = useState(0);
  const [jumpVolumeInput, setJumpVolumeInput] = useState('');
  const [refreshVolumesNonce, setRefreshVolumesNonce] = useState(0);

  useEffect(() => {
    setUserPickedCatalogVol(false);
    setMissingVolResult(null);
    setVolumeRangeIdx(0);
    setJumpVolumeInput('');
    setSelectedEditionName(() => {
      if (
        initialEditionName &&
        series.editions.some((e) => e.editionName === initialEditionName)
      ) {
        return initialEditionName;
      }
      if (requestedVolume !== null) {
        const matchEd = series.editions.find((e) =>
          e.items.some((i) => i.volumeNumber === requestedVolume)
        );
        if (matchEd) return matchEd.editionName;
      }
      return series.editions[0]?.editionName || '';
    });
    const nextStart = initialVolumeNumber ?? requestedVolume ?? series.editions[0]?.items[0]?.volumeNumber ?? 1;
    setSelectedVolumeNum(nextStart);
  }, [series.seriesId, requestedVolume, initialEditionName, initialVolumeNumber]);

  const activeEdition = series.editions.find((e) => e.editionName === selectedEditionName) || series.editions[0];
  const exactEditionItem = activeEdition?.items.find((i) => i.volumeNumber === selectedVolumeNum) || null;
  const activeItem = exactEditionItem || activeEdition?.items[0] || series.items[0];
  const targetCoverVolume =
    !userPickedCatalogVol && requestedVolume !== null
      ? requestedVolume
      : selectedVolumeNum ?? activeItem?.volumeNumber ?? 1;

  // Sincronizar la cantidad exacta de tomos actualmente a la venta para esta serie
  useEffect(() => {
    const controller = new AbortController();
    setLiveVolumesLoading(true);

    const staticMeta = METADATA_DICT[series.seriesId];
    const minFromLocal = Math.max(
      1,
      ...series.availableVolumes,
      staticMeta ? parseInt(staticMeta.totalVolumesLabel, 10) || 1 : 1
    );

    async function loadLiveVolumes() {
      try {
        const info = await fetchLiveSeriesVolumes(series.seriesTitle, {
          malId: series.malId || null,
          alternateTitles: [series.japaneseTitle, ...series.aliases],
          minKnownVolumes: minFromLocal,
          knownStatus: staticMeta?.publicationStatus,
          forceRefresh: refreshVolumesNonce > 0,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setLiveVolumesInfo(info);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      } finally {
        if (!controller.signal.aborted) {
          setLiveVolumesLoading(false);
        }
      }
    }

    void loadLiveVolumes();
    return () => {
      controller.abort();
    };
  }, [series.seriesId, series.seriesTitle, series.japaneseTitle, series.malId, series.aliases, series.availableVolumes, refreshVolumesNonce]);

  const liveAltTitlesRef = useRef<string[]>([]);
  liveAltTitlesRef.current = liveVolumesInfo?.alternateTitles || [];

  useEffect(() => {
    if (!activeItem) return;
    const controller = new AbortController();
    setVolumeCoverResult(null);
    setCoverLoading(true);

    async function loadCover() {
      try {
        const altPool = Array.from(
          new Set(
            [
              series.japaneseTitle,
              ...series.aliases,
              ...liveAltTitlesRef.current,
            ].filter(Boolean)
          )
        );
        const res = await fetchVolumeCover(series.seriesTitle, targetCoverVolume, {
          signal: controller.signal,
          alternateTitles: altPool,
        });
        if (!controller.signal.aborted) {
          setVolumeCoverResult(res.source !== 'fallback' ? res : null);

          // Precarga silenciosa del tomo siguiente para cambio instantáneo al navegar
          if (typeof targetCoverVolume === 'number' && targetCoverVolume >= 0) {
            const nextVol = targetCoverVolume + 1;
            const knownNext = liveVolumesInfo?.availableVolumes?.includes(nextVol);
            if (knownNext) {
              void fetchVolumeCover(series.seriesTitle, nextVol, {
                signal: controller.signal,
                alternateTitles: altPool,
                skipAiVerification: true,
              }).catch(() => undefined);
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setVolumeCoverResult(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setCoverLoading(false);
        }
      }
    }
    void loadCover();
    return () => {
      controller.abort();
    };
  }, [series.seriesId, series.seriesTitle, series.japaneseTitle, series.aliases, targetCoverVolume, activeItem?.id]);

  const seriesLookupKeys = useMemo(
    () =>
      Array.from(
        new Set([series.seriesId, getSeriesTitleSlug(series.seriesTitle)].filter(Boolean))
      ),
    [series.seriesId, series.seriesTitle]
  );

  // Única consulta en lote en Supabase por `series_id` para todos los tomos de la serie
  useEffect(() => {
    const controller = new AbortController();
    const currentBatchKey = series.seriesId;
    setSeriesSupabasePrices([]);
    setSeriesBatchDoneKey(null);

    fetchMangaPricesBySeriesIds(seriesLookupKeys, controller.signal)
      .then((batchMap) => {
        if (controller.signal.aborted) return;
        const deduped = new Map<string, MangaPriceRecord>();
        for (const key of seriesLookupKeys) {
          for (const row of batchMap[key] || []) {
            deduped.set(row.id, row);
          }
        }
        setSeriesSupabasePrices(
          Array.from(deduped.values()).sort((a, b) => a.current_price - b.current_price)
        );
        setSeriesBatchDoneKey(currentBatchKey);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setSeriesSupabasePrices([]);
          setSeriesBatchDoneKey(currentBatchKey);
        }
      });

    return () => {
      controller.abort();
    };
  }, [series.seriesId, seriesLookupKeys]);

  useEffect(() => {
    if (!activeItem) return;
    const volNum = targetCoverVolume ?? activeItem.volumeNumber;
    const titleSlug = getSeriesTitleSlug(series.seriesTitle);
    const lookupKeys = Array.from(
      new Set(
        [
          exactEditionItem?.id || '',
          `${series.seriesId}-${volNum}`,
          titleSlug ? `${titleSlug}-${volNum}` : '',
          volumeCoverResult?.isbn || '',
        ].filter(Boolean)
      )
    );

    const matchedFromBatch = resolveVolumePricesFromSeriesRows(
      seriesSupabasePrices,
      lookupKeys,
      volNum
    );
    if (matchedFromBatch.length > 0) {
      setLivePricesResult({ prices: matchedFromBatch, source: 'supabase' });
      setLivePricesLoading(false);
      return;
    }

    if (seriesBatchDoneKey !== series.seriesId) {
      setLivePricesLoading(true);
      return;
    }

    const controller = new AbortController();
    setLivePricesLoading(true);

    async function loadFallbackPrice() {
      try {
        const res = await fetchLiveMangaPrices({
          keys: lookupKeys,
          seriesId: series.seriesId,
          volumeNumber: volNum,
          isbn: volumeCoverResult?.isbn || null,
          fallbackQuery: `${series.seriesTitle.replace(/\([^)]*\)/g, '').trim()} Vol. ${volNum} manga`,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setLivePricesResult(res);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setLivePricesResult({ prices: [], source: 'none' });
        }
      } finally {
        if (!controller.signal.aborted) {
          setLivePricesLoading(false);
        }
      }
    }

    void loadFallbackPrice();
    return () => {
      controller.abort();
    };
  }, [
    activeItem?.id,
    exactEditionItem?.id,
    activeItem?.volumeNumber,
    series.seriesId,
    series.seriesTitle,
    targetCoverVolume,
    volumeCoverResult?.isbn,
    seriesSupabasePrices,
    seriesBatchDoneKey,
  ]);

  const relatedRecommendations = useMemo(() => {
    const curated = RELATED_SERIES_GRAPH[series.seriesId] || [];
    const byId = new Map<string, SeriesGroup>();
    for (const s of allSeries) byId.set(s.seriesId, s);

    const results: Array<{ series: SeriesGroup; reason: string }> = [];
    const usedIds = new Set<string>([series.seriesId]);

    for (const entry of curated) {
      const target = byId.get(entry.seriesId);
      if (target && !usedIds.has(target.seriesId)) {
        usedIds.add(target.seriesId);
        results.push({ series: target, reason: entry.reason });
      }
    }

    if (results.length < 4) {
      const sameGenrePool = allSeries
        .filter((s) => !usedIds.has(s.seriesId) && s.genre === series.genre)
        .concat(allSeries.filter((s) => !usedIds.has(s.seriesId) && s.genre !== series.genre));

      for (const candidate of sameGenrePool) {
        if (results.length >= 4) break;
        if (usedIds.has(candidate.seriesId)) continue;
        usedIds.add(candidate.seriesId);
        results.push({
          series: candidate,
          reason:
            candidate.genre === series.genre
              ? `Mismo género: ${candidate.genre} (${candidate.subgenre})`
              : `Recomendado para tu colección de ${candidate.genre}`,
        });
      }
    }

    return results.slice(0, 4);
  }, [series.seriesId, series.genre, allSeries]);

  useEffect(() => {
    if (!activeItem) return;
    const existing = getStockAlertForItem({
      mangaId: activeItem.id,
      region,
    }) as StockAlertRecord | null;
    setActiveAlert(existing);
    setAlertFormOpen(false);
    setAlertError(null);
    setAlertEmail(existing?.email || userEmail || '');
  }, [activeItem?.id, region, userEmail]);

  const staticMeta = METADATA_DICT[series.seriesId];

  const allAvailableVolumes = useMemo(() => {
    const volSet = new Set<number>();
    if (liveVolumesInfo?.availableVolumes) {
      for (const v of liveVolumesInfo.availableVolumes) volSet.add(v);
    } else {
      const minFromMeta = staticMeta ? parseInt(staticMeta.totalVolumesLabel, 10) || 1 : 1;
      for (let i = 1; i <= Math.max(1, minFromMeta); i += 1) volSet.add(i);
    }
    if (activeEdition) {
      for (const item of activeEdition.items) {
        volSet.add(item.volumeNumber);
      }
    }
    if (requestedVolume === 0 || selectedVolumeNum === 0) {
      volSet.add(0);
    }
    return Array.from(volSet).sort((a, b) => a - b);
  }, [liveVolumesInfo?.availableVolumes, activeEdition, staticMeta, requestedVolume, selectedVolumeNum]);

  const effectiveVolumeNumber = targetCoverVolume ?? selectedVolumeNum ?? activeItem?.volumeNumber ?? 1;
  const effectiveVolumeLabel = `Tomo #${effectiveVolumeNumber}`;

  const VOLUME_PAGE_SIZE = 24;
  const volumeRanges = useMemo(() => {
    if (allAvailableVolumes.length <= VOLUME_PAGE_SIZE) return [];
    const chunks: Array<{ label: string; volumes: number[] }> = [];
    for (let i = 0; i < allAvailableVolumes.length; i += VOLUME_PAGE_SIZE) {
      const slice = allAvailableVolumes.slice(i, i + VOLUME_PAGE_SIZE);
      chunks.push({
        label: `${slice[0]}–${slice[slice.length - 1]}`,
        volumes: slice,
      });
    }
    return chunks;
  }, [allAvailableVolumes]);

  useEffect(() => {
    if (volumeRanges.length === 0) return;
    const targetIdx = volumeRanges.findIndex((r) => r.volumes.includes(effectiveVolumeNumber));
    if (targetIdx >= 0) {
      setVolumeRangeIdx(targetIdx);
    }
  }, [effectiveVolumeNumber, volumeRanges]);

  const dynamicStoreLinks = useMemo(
    () => buildVolumePurchaseLinks(series.seriesTitle, effectiveVolumeNumber, region),
    [series.seriesTitle, effectiveVolumeNumber, region]
  );

  if (!activeEdition || !activeItem) {
    return null;
  }

  const liveCount = liveVolumesInfo?.totalVolumes ?? null;
  const resolvedPublicationStatus =
    liveVolumesInfo?.publicationStatus && liveVolumesInfo.publicationStatus !== 'Desconocido'
      ? liveVolumesInfo.publicationStatus
      : staticMeta?.publicationStatus || 'En emisión';

  const resolvedTotalLabel =
    liveCount !== null
      ? resolvedPublicationStatus === 'Finalizado'
        ? `${liveCount} tomos (completa)`
        : `${liveCount} tomos a la venta actualmente`
      : staticMeta?.totalVolumesLabel || `${series.availableVolumes.length} tomos catalogados`;

  const resolvedReleaseYear = liveVolumesInfo?.releaseYear ?? staticMeta?.releaseYear ?? null;

  const meta: SeriesMetadata = {
    releaseYear: resolvedReleaseYear ?? 0,
    publicationStatus: resolvedPublicationStatus,
    totalVolumesLabel: resolvedTotalLabel,
    communityScore: staticMeta?.communityScore ?? 9.1,
    starterGuide:
      staticMeta?.starterGuide ||
      `Comienza por el Tomo #1 en formato ${activeEdition.format} o selecciona arriba el volumen exacto que te falte en tu estantería.`,
  };

  const visibleVolumesInGrid =
    volumeRanges.length > 0
      ? volumeRanges[Math.min(volumeRangeIdx, volumeRanges.length - 1)]?.volumes || allAvailableVolumes
      : allAvailableVolumes;

  const regionCfg = REGION_MAP[region];
  const { bestOffer, maxDiscountPct, sortedOffers } = getBestOffer(activeItem, region);
  const bestBreakdown = getOfferBreakdown(bestOffer);
  const hasCuratedPricedOffers = Boolean(
    exactEditionItem && sortedOffers.some((o) => o.price > 0)
  );

  const livePrices = livePricesResult.prices;
  const bestLivePrice = livePrices[0] ?? null;
  const bestLiveDrop = bestLivePrice
    ? calculatePriceDrop(bestLivePrice.current_price, bestLivePrice.previous_price)
    : { hasDrop: false, discountPct: 0 };
  const hasAnyLiveStock = livePrices.some((priceRow) => priceRow.in_stock);
  const isSaved = savedIds.includes(activeItem.id) || savedIds.includes(series.seriesId);
  const hasAnyStock = hasCuratedPricedOffers
    ? livePrices.length > 0
      ? hasAnyLiveStock || sortedOffers.some((offer) => offer.inStock)
      : sortedOffers.some((offer) => offer.inStock)
    : true;

  const handleOpenStockAlertForm = () => {
    setAlertError(null);
    setAlertEmail((prev) => prev || activeAlert?.email || userEmail || '');
    setAlertFormOpen(true);
    window.setTimeout(() => {
      alertSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      alertEmailInputRef.current?.focus();
    }, 60);
  };

  const handleSubmitStockAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = alertEmail.trim();
    const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
    if (!isValidEmail) {
      setAlertError('Ingresa un correo electrónico válido para poder avisarte.');
      alertEmailInputRef.current?.focus();
      return;
    }

    setAlertSaving(true);
    setAlertError(null);
    try {
      const saved = (await saveStockAlert({
        userId,
        email: trimmed,
        mangaId: activeItem.id,
        mangaTitle: series.seriesTitle,
        editionName: activeEdition.editionName,
        volumeLabel: activeItem.volumeLabel,
        region,
      })) as StockAlertRecord;
      setActiveAlert(saved);
      setAlertFormOpen(false);
      onNotifyToast?.(
        `Alerta de stock activada para ${trimmed} (${series.seriesTitle} · ${activeItem.volumeLabel}).`
      );
    } catch {
      setAlertError('No pudimos guardar la alerta en este momento. Intenta nuevamente.');
    } finally {
      setAlertSaving(false);
    }
  };

  const handleCancelStockAlert = async () => {
    if (!activeAlert) return;
    await removeStockAlert({
      mangaId: activeItem.id,
      region,
      email: activeAlert.email,
    });
    setActiveAlert(null);
    setAlertFormOpen(false);
    onNotifyToast?.('Alerta de stock cancelada.');
  };

  const requestedVolExistsAnywhere =
    requestedVolume !== null
      ? series.items.some((i) => i.volumeNumber === requestedVolume)
      : true;

  const kindleDomain =
    region === 'ES' ? 'amazon.es' : region === 'MX' ? 'amazon.com.mx' : 'amazon.com';
  const kindleUrl = `https://www.${kindleDomain}/s?k=${encodeURIComponent(
    `${series.seriesTitle.replace(/\([^)]*\)/g, '').trim()} ${effectiveVolumeLabel} manga`
  )}&i=digital-text`;

  const handleLookupMissingVolume = async () => {
    if (requestedVolume === null) return;
    setMissingVolLoading(true);
    try {
      const res = await searchMangaWithGoogle(
        `${series.seriesTitle} vol ${requestedVolume}`,
        region
      );
      setMissingVolResult(res);
    } finally {
      setMissingVolLoading(false);
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      aria-labelledby="manga-detail-title"
      className="relative mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
    >
      {/* Barra superior: Volver al catálogo + Selector de región */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onBackToCatalog}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
            <span>Volver al catálogo</span>
          </button>

          {cameFromResults && onBackToResults && (
            <button
              type="button"
              onClick={onBackToResults}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-transparent px-3 py-2 text-xs font-medium text-gray-300 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap shrink-0"
            >
              <span>Volver a resultados</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#121222] p-1">
          {(['ES', 'MX', 'LATAM'] as RegionCode[]).map((code) => {
            const r = REGION_MAP[code];
            const active = code === region;
            return (
              <button
                key={code}
                type="button"
                onClick={() => onRegionChange(code)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#7C3AED] text-white'
                    : 'text-[#9CA3AF] hover:bg-white/5 hover:text-white'
                }`}
              >
                {r.flag} {code === 'LATAM' ? 'USD' : code}
              </button>
            );
          })}
        </div>
      </div>

      {/* Contenedor principal de la Ficha Dedicada del Manga */}
      <div className="space-y-8 rounded-2xl border border-white/12 bg-[#111120] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.65)] sm:p-7">

        {/* 1. CABECERA (HERO DEL MANGA) */}
        <div className="grid grid-cols-1 gap-6 border-b border-white/10 pb-7 md:grid-cols-[210px_1fr]">
          {/* Portada destacada + Guardar en Mi Vault */}
          <div className="mx-auto w-48 md:mx-0 md:w-full">
            {(() => {
              const catalogNumericId = series.seriesId.startsWith('catalog-')
                ? Number(series.seriesId.replace('catalog-', ''))
                : 0;
              const catalogBatchCover = catalogNumericId
                ? liveCatalogCovers[catalogNumericId] || ''
                : '';
              const baseSeriesCover =
                liveCovers[activeItem.malId] ||
                catalogBatchCover ||
                activeItem.cover ||
                liveVolumesInfo?.coverUrl ||
                '';

              const hasRenderableCover = Boolean(
                volumeCoverResult?.coverUrl || baseSeriesCover
              );
              const showingCoverFallback = Boolean(
                !coverLoading &&
                  hasRenderableCover &&
                  targetCoverVolume !== null &&
                  targetCoverVolume !== 1 &&
                  (volumeCoverResult?.isSeriesFallback ||
                    (!volumeCoverResult &&
                      targetCoverVolume !== activeItem.volumeNumber &&
                      Boolean(baseSeriesCover)))
              );
              const coverFallbackNotice = showingCoverFallback
                ? volumeCoverResult?.fallbackMessage ||
                  buildProfessionalFallbackMessage(targetCoverVolume)
                : null;

              return (
                <>
                  <MangaCoverArt
                    key={`${series.seriesId}-vol-${targetCoverVolume ?? 'serie'}`}
                    manga={activeItem}
                    coverUrl={
                      volumeCoverResult?.coverUrl ||
                      (!coverLoading ||
                      targetCoverVolume === null ||
                      targetCoverVolume === 1 ||
                      targetCoverVolume === activeItem.volumeNumber
                        ? baseSeriesCover || undefined
                        : undefined)
                    }
                    fallbackUrls={
                      coverLoading && targetCoverVolume !== null && targetCoverVolume !== 1
                        ? []
                        : [
                            ...(volumeCoverResult?.fallbackUrls || []),
                            ...(catalogBatchCover ? [catalogBatchCover] : []),
                            ...(liveVolumesInfo?.coverUrl ? [liveVolumesInfo.coverUrl] : []),
                          ]
                    }
                    isLoading={coverLoading}
                    isSeriesFallback={showingCoverFallback}
                    fallbackMessage={coverFallbackNotice}
                    displayVolumeNumber={targetCoverVolume}
                    sizes="lg"
                    showBadge={false}
                    className="border border-white/15 shadow-[0_18px_40px_rgba(0,0,0,0.7)]"
                  />
                  {showingCoverFallback && coverFallbackNotice && (
                    <p
                      role="note"
                      className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-snug text-amber-100"
                    >
                      {coverFallbackNotice}
                    </p>
                  )}
                </>
              );
            })()}
            <button
              type="button"
              onClick={() => onToggleSave(activeItem)}
              aria-pressed={isSaved}
              className={`mt-3.5 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                isSaved
                  ? 'border-violet-400/50 bg-[#7C3AED]/25 text-white'
                  : 'border-white/15 bg-white/5 text-gray-200 hover:border-violet-400/50 hover:text-white'
              }`}
            >
              <Bookmark
                className={`h-4 w-4 ${isSaved ? 'fill-violet-300 text-violet-300' : ''}`}
                aria-hidden="true"
              />
              <span>{isSaved ? 'Guardado en Mi Vault' : 'Guardar en mi Vault'}</span>
            </button>

            {!hasAnyStock && (
              <button
                type="button"
                onClick={handleOpenStockAlertForm}
                className={`mt-2.5 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  activeAlert
                    ? 'border border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                    : 'bg-[#7C3AED] text-white shadow-[0_0_18px_rgba(124,58,237,0.45)] hover:bg-[#6D28D9]'
                }`}
              >
                {activeAlert ? (
                  <BellRing className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {activeAlert ? 'Alerta de stock activa' : 'Recibir alerta de stock'}
                </span>
              </button>
            )}
          </div>

          {/* Info principal, etiquetas moradas y puntuación */}
          <div className="min-w-0 space-y-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                {/* Etiquetas de género en tonos morados */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-violet-400/40 bg-[#7C3AED]/25 px-2.5 py-1 text-xs font-semibold text-violet-100">
                    {series.genre}
                  </span>
                  <span className="rounded-md border border-violet-400/25 bg-[#7C3AED]/10 px-2.5 py-1 text-xs font-medium text-violet-200">
                    {series.subgenre}
                  </span>
                  <span className="rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-gray-300">
                    {meta.publicationStatus}
                  </span>
                </div>

                <h1
                  id="manga-detail-title"
                  className="font-display mt-3 text-3xl font-extrabold uppercase tracking-tight text-white sm:text-4xl"
                >
                  {series.seriesTitle}
                  <span className="ml-2.5 text-xl font-bold text-violet-300 sm:text-2xl">
                    · {effectiveVolumeLabel}
                  </span>
                </h1>

                <p className="mt-1.5 text-xs text-[#9CA3AF] sm:text-sm">
                  {series.japaneseTitle}
                  {resolvedReleaseYear ? ` · Estreno del manga: ${resolvedReleaseYear}` : ''} ·{' '}
                  <strong className="text-violet-200">{meta.totalVolumesLabel}</strong>
                </p>
              </div>

              {/* Puntuación y mejor precio / disponibilidad */}
              <div className="flex flex-col items-start gap-2 rounded-xl border border-violet-400/25 bg-[#16152B] px-4 py-3 lg:items-end lg:shrink-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-200">
                  <Star
                    className="h-4 w-4 fill-amber-400 text-amber-400"
                    aria-hidden="true"
                  />
                  <span className="font-mono-nums text-sm font-bold text-white">
                    {meta.communityScore.toFixed(1)}/10
                  </span>
                  <span className="text-gray-400">·</span>
                  <span className={hasAnyStock ? 'text-emerald-300' : 'text-amber-300'}>
                    {hasAnyStock ? 'Compra recomendada' : 'Agotado temporalmente'}
                  </span>
                </div>

                {bestLivePrice ? (
                  <div className="flex flex-col items-start gap-1 lg:items-end">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-[11px] text-[#9CA3AF]">
                        {bestLivePrice.store_name}:
                      </span>
                      {bestLiveDrop.hasDrop && bestLivePrice.previous_price !== null && (
                        <span className="font-mono-nums text-xs text-gray-500 line-through">
                          {formatCurrencyPrice(
                            bestLivePrice.previous_price,
                            bestLivePrice.currency
                          )}
                        </span>
                      )}
                      <span className="font-mono-nums text-xl font-extrabold text-emerald-300">
                        {formatCurrencyPrice(bestLivePrice.current_price, bestLivePrice.currency)}
                      </span>
                      {bestLiveDrop.hasDrop && (
                        <span className="font-mono-nums inline-flex items-center gap-1 rounded-md border border-emerald-400/60 bg-gradient-to-r from-[#7C3AED] to-emerald-500 px-2 py-0.5 text-[11px] font-extrabold text-white shadow-[0_0_14px_rgba(16,185,129,0.4)]">
                          <TrendingDown className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>¡Bajó de precio! -{bestLiveDrop.discountPct}%</span>
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-[#9CA3AF]">
                      {formatRelativeHours(bestLivePrice.last_updated)}
                    </span>
                  </div>
                ) : hasCuratedPricedOffers ? (
                  <div className="flex items-baseline gap-2">
                    <span className="text-[11px] text-[#9CA3AF]">
                      {hasAnyStock
                        ? bestBreakdown.hasKnownTotal
                          ? 'Mejor total'
                          : 'Desde'
                        : 'Precio ref.'}
                      :
                    </span>
                    <span
                      className={`font-mono-nums text-xl font-extrabold ${
                        hasAnyStock ? 'text-emerald-300' : 'text-gray-300'
                      }`}
                    >
                      {formatPrice(
                        bestBreakdown.hasKnownTotal && bestBreakdown.totalPrice !== null
                          ? bestBreakdown.totalPrice
                          : bestOffer.price,
                        region
                      )}
                    </span>
                    {hasAnyStock && maxDiscountPct > 0 && (
                      <span className="font-mono-nums rounded bg-emerald-500/20 px-1.5 py-0.5 text-xs font-bold text-emerald-300">
                        -{maxDiscountPct}%
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col items-start gap-0.5 lg:items-end">
                    <span className="text-sm font-bold text-violet-200">
                      {dynamicStoreLinks.length} tiendas para {effectiveVolumeLabel}
                    </span>
                    <span className="text-[11px] text-[#9CA3AF]">
                      Enlaces directos en {regionCfg.label}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* 2. SINOPSIS Y FICHA TÉCNICA */}
            <div className="space-y-4">
              <div>
                <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-violet-300">
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sinopsis del manga</span>
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-gray-200 sm:text-[15px]">
                  {series.seriesId.startsWith('catalog-') && liveVolumesInfo?.synopsis
                    ? liveVolumesInfo.synopsis
                    : activeItem.synopsis}
                </p>
              </div>

              {/* Datos clave en línea: Mangaka, Editorial, Formato, Extensión */}
              <dl className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#0B0B14]/75 p-4 sm:grid-cols-4">
                <div>
                  <dt className="text-[11px] uppercase tracking-wider text-[#9CA3AF]">
                    Mangaka (Autor)
                  </dt>
                  <dd className="mt-0.5 text-xs font-bold text-white sm:text-sm">
                    {activeItem.author || liveVolumesInfo?.author || series.author}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wider text-[#9CA3AF]">
                    Editorial
                  </dt>
                  <dd className="mt-0.5 text-xs font-bold text-white sm:text-sm">
                    {activeEdition.editorial}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wider text-[#9CA3AF]">
                    Formato
                  </dt>
                  <dd className="mt-0.5 text-xs font-bold text-white sm:text-sm">
                    {activeEdition.editionName}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wider text-[#9CA3AF]">
                    Extensión
                  </dt>
                  <dd className="mt-0.5 text-xs font-bold text-white sm:text-sm">
                    {activeItem.pages} páginas · {effectiveVolumeLabel}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>

        {/* Selector de Ediciones y Todos los Tomos actualmente a la venta */}
        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex flex-wrap items-center gap-2 text-sm font-bold text-white">
                <Layers className="h-4 w-4 text-violet-400" aria-hidden="true" />
                <span>Elige edición y tomo exacto para comprar</span>
                <span className="rounded-md border border-violet-400/40 bg-[#7C3AED]/20 px-2 py-0.5 text-[11px] font-bold text-violet-200">
                  {liveVolumesLoading
                    ? 'Actualizando tomos...'
                    : `${allAvailableVolumes.length} ${
                        allAvailableVolumes.length === 1 ? 'tomo' : 'tomos'
                      } a la venta`}
                </span>
              </h2>
              <p className="mt-0.5 text-xs text-[#9CA3AF]">
                Selecciona cualquier tomo publicado para ver su portada exacta y sus enlaces directos de compra.
              </p>
            </div>

            <button
              type="button"
              disabled={liveVolumesLoading}
              onClick={() => setRefreshVolumesNonce((n) => n + 1)}
              className="inline-flex min-h-[34px] items-center gap-1.5 self-start rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-gray-200 transition-colors hover:border-violet-400/50 hover:text-white disabled:opacity-60 sm:self-auto"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-violet-300 ${liveVolumesLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{liveVolumesLoading ? 'Comprobando...' : 'Actualizar tomos'}</span>
            </button>
          </div>

          {series.editions.length > 1 && (
            <div
              role="tablist"
              aria-label={`Ediciones de ${series.seriesTitle}`}
              className="flex flex-wrap gap-2"
            >
              {series.editions.map((ed) => {
                const active = ed.editionName === activeEdition.editionName;
                return (
                  <button
                    key={ed.editionName}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setSelectedEditionName(ed.editionName);
                      const matchVol =
                        selectedVolumeNum !== null
                          ? ed.items.find((i) => i.volumeNumber === selectedVolumeNum)
                          : undefined;
                      const nextVol = matchVol ? matchVol.volumeNumber : selectedVolumeNum;
                      if (matchVol) {
                        setSelectedVolumeNum(matchVol.volumeNumber);
                      }
                      onVolumeOrEditionChange?.(nextVol, ed.editionName);
                    }}
                    className={`min-h-[38px] rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                      active
                        ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white'
                        : 'border-white/10 bg-white/[0.04] text-gray-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <span>{ed.editionName}</span>
                    <span className="ml-2 text-[11px] font-normal text-violet-200/80">
                      ({ed.editorial})
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-[#0B0B14]/70 p-3.5 sm:p-4">
            <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {volumeRanges.length > 0 &&
                  volumeRanges.map((range, idx) => {
                    const activeRange = idx === volumeRangeIdx;
                    return (
                      <button
                        key={range.label}
                        type="button"
                        onClick={() => setVolumeRangeIdx(idx)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          activeRange
                            ? 'bg-[#7C3AED] text-white'
                            : 'border border-white/10 bg-white/[0.04] text-[#9CA3AF] hover:text-white'
                        }`}
                      >
                        Tomos {range.label}
                      </button>
                    );
                  })}
                {volumeRanges.length === 0 && (
                  <span className="text-xs font-medium text-[#9CA3AF]">
                    Tomos publicados actualmente ({allAvailableVolumes.length}):
                  </span>
                )}
              </div>

              {allAvailableVolumes.length > 10 && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsedNum = parseInt(jumpVolumeInput, 10);
                    if (Number.isFinite(parsedNum) && allAvailableVolumes.includes(parsedNum)) {
                      setUserPickedCatalogVol(true);
                      setSelectedVolumeNum(parsedNum);
                      setJumpVolumeInput('');
                      onVolumeOrEditionChange?.(parsedNum, activeEdition.editionName);
                    }
                  }}
                  className="flex items-center gap-1.5"
                >
                  <label htmlFor="detail-jump-vol" className="text-[11px] text-[#9CA3AF]">
                    Ir al tomo:
                  </label>
                  <input
                    id="detail-jump-vol"
                    type="number"
                    min={allAvailableVolumes[0] ?? 1}
                    max={allAvailableVolumes[allAvailableVolumes.length - 1] ?? 1}
                    value={jumpVolumeInput}
                    onChange={(e) => setJumpVolumeInput(e.target.value)}
                    placeholder={`#${effectiveVolumeNumber}`}
                    className="h-8 w-20 rounded-lg border border-white/15 bg-[#121222] px-2.5 text-xs text-white placeholder-[#9CA3AF] focus:border-[#7C3AED] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-8 rounded-lg border border-violet-400/35 bg-[#7C3AED]/20 px-2.5 text-[11px] font-semibold text-white hover:bg-[#7C3AED]/35"
                  >
                    Ir
                  </button>
                </form>
              )}
            </div>

            <div
              role="group"
              aria-label={`Selector de tomos de ${series.seriesTitle}`}
              className="flex flex-wrap gap-2"
            >
              {visibleVolumesInGrid.map((volNum) => {
                const selected = volNum === effectiveVolumeNumber;
                const curatedMatch = activeEdition.items.find((i) => i.volumeNumber === volNum);
                const curatedBest =
                  curatedMatch && getBestOffer(curatedMatch, region).bestOffer.price > 0
                    ? getBestOffer(curatedMatch, region).bestOffer
                    : null;
                const titleSlug = getSeriesTitleSlug(series.seriesTitle);
                const batchVolBest = resolveVolumePricesFromSeriesRows(
                  seriesSupabasePrices,
                  [
                    curatedMatch?.id || '',
                    `${series.seriesId}-${volNum}`,
                    titleSlug ? `${titleSlug}-${volNum}` : '',
                  ].filter(Boolean),
                  volNum
                )[0];

                return (
                  <button
                    key={volNum}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setUserPickedCatalogVol(true);
                      setSelectedVolumeNum(volNum);
                      onVolumeOrEditionChange?.(volNum, activeEdition.editionName);
                    }}
                    className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                      selected
                        ? 'border-emerald-400/70 bg-[#7C3AED]/35 text-white shadow-[0_0_14px_rgba(124,58,237,0.35)]'
                        : 'border-white/10 bg-white/[0.04] text-gray-300 hover:border-violet-400/45 hover:text-white'
                    }`}
                  >
                    <span>Tomo #{volNum}</span>
                    {batchVolBest ? (
                      <span className="font-mono-nums text-[10px] text-emerald-300">
                        · {formatCurrencyPrice(batchVolBest.current_price, batchVolBest.currency)}
                      </span>
                    ) : curatedBest ? (
                      <span className="font-mono-nums text-[10px] text-emerald-300">
                        · {formatPrice(curatedBest.price, region)}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {liveVolumesLoading && (
              <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-violet-300">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                <span>Verificando la cantidad exacta de tomos a la venta actualmente...</span>
              </p>
            )}

            {missingVolResult && missingVolResult.results[0] && (
              <div className="mt-3 flex flex-col gap-4 rounded-xl border border-violet-400/30 bg-[#15132B] p-4 text-xs sm:flex-row sm:items-start">
                <div className="aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-lg border border-white/15 shadow-md">
                  <ImageWithFallback
                    src={missingVolResult.results[0].coverUrl}
                    fallbackUrls={[
                      missingVolResult.results[0].fallbackCoverUrl,
                      ...(missingVolResult.results[0].fallbackCoverUrls || []),
                    ]}
                    alt={`Portada de ${missingVolResult.results[0].seriesTitle} ${missingVolResult.results[0].volumeLabel}`}
                    title={missingVolResult.results[0].seriesTitle}
                    volumeNumber={missingVolResult.results[0].volumeNumber}
                    compact
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-white">
                    {missingVolResult.results[0].seriesTitle} —{' '}
                    {missingVolResult.results[0].volumeLabel}
                  </p>
                  <p className="mt-1 text-gray-300">{missingVolResult.results[0].synopsis}</p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {missingVolResult.results[0].stores.map((st) => (
                      <a
                        key={st.store}
                        href={st.buyUrl}
                        target="_blank"
                        rel="sponsored noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-semibold text-violet-200 hover:border-violet-400/50 hover:text-white"
                      >
                        <span>{st.store}</span>
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3. MÓDULO "DÓNDE COMPRAR" (FÍSICO, DIGITAL Y ALERTA DE STOCK) */}
        <div
          id="donde-comprar-manga"
          ref={alertSectionRef}
          className="scroll-mt-24 space-y-4 border-t border-white/10 pt-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="flex items-center gap-2 text-base font-bold text-white sm:text-lg">
                  <ShoppingBag className="h-4 w-4 text-violet-400" aria-hidden="true" />
                  <span>
                    Dónde comprar {series.seriesTitle} ({effectiveVolumeLabel})
                  </span>
                </h2>
                {livePricesResult.source === 'supabase' && (
                  <span className="rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                    Precios en vivo · Supabase
                  </span>
                )}
                {livePricesResult.source === 'google-books-fallback' && (
                  <span className="rounded-md border border-violet-400/35 bg-[#7C3AED]/15 px-2 py-0.5 text-[11px] font-semibold text-violet-200">
                    Referencia Google Books API
                  </span>
                )}
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#9CA3AF]">
                <Clock className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                <span>
                  {regionCfg.storesNote} · Verificado el{' '}
                  <strong className="text-gray-200">
                    {formatVerifiedDate(activeItem.verifiedAt)}
                  </strong>
                  .
                </span>
              </p>
            </div>

            {!hasAnyStock && !alertFormOpen && (
              <button
                type="button"
                onClick={handleOpenStockAlertForm}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_18px_rgba(124,58,237,0.45)] transition-colors hover:bg-[#6D28D9] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                <span>
                  {activeAlert ? 'Gestionar alerta de stock' : 'Recibir alerta de stock'}
                </span>
              </button>
            )}
          </div>

          {/* Aviso destacado cuando ninguna tienda registrada tiene stock */}
          {!hasAnyStock && (
            <div className="flex flex-col gap-3 rounded-xl border border-amber-400/35 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-bold text-amber-100">
                  Sin existencias actualmente en tiendas registradas de {regionCfg.label}
                </p>
                <p className="mt-0.5 text-xs text-amber-100/85">
                  Este tomo está agotado o pendiente de reimpresión. Registra tu email para recibir
                  aviso en cuanto vuelva a estar disponible en alguna tienda.
                </p>
              </div>
              {!alertFormOpen && !activeAlert && (
                <button
                  type="button"
                  onClick={handleOpenStockAlertForm}
                  className="inline-flex min-h-[38px] items-center gap-2 self-start rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#6D28D9] whitespace-nowrap shrink-0 sm:self-auto"
                >
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Recibir alerta de stock</span>
                </button>
              )}
            </div>
          )}

          {/* Formulario inline para suscribirse a la alerta de stock por correo */}
          {alertFormOpen && (
            <motion.form
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              onSubmit={handleSubmitStockAlert}
              className="rounded-xl border border-violet-400/45 bg-[#16142E] p-4 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                    <Mail className="h-4 w-4 text-violet-300" aria-hidden="true" />
                    <span>
                      Recibir alerta de stock — {series.seriesTitle} ({activeItem.volumeLabel})
                    </span>
                  </h3>
                  <p className="mt-1 text-xs text-gray-300">
                    Te enviaremos un aviso cuando esta edición ({activeEdition.editionName}) vuelva
                    a tener existencias en alguna tienda registrada de {regionCfg.label}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAlertFormOpen(false);
                    setAlertError(null);
                  }}
                  aria-label="Cerrar formulario de alerta"
                  className="rounded-lg p-1 text-gray-400 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <label htmlFor="stock-alert-email" className="sr-only">
                  Correo electrónico para alerta de stock
                </label>
                <input
                  id="stock-alert-email"
                  ref={alertEmailInputRef}
                  type="email"
                  required
                  value={alertEmail}
                  onChange={(e) => {
                    setAlertEmail(e.target.value);
                    if (alertError) setAlertError(null);
                  }}
                  placeholder="tu@correo.com"
                  className="min-h-[42px] flex-1 rounded-xl border border-white/15 bg-[#0B0B14] px-3.5 text-sm text-white placeholder-[#9CA3AF] focus:border-[#7C3AED] focus:outline-none focus:ring-2 focus-visible:ring-[#7C3AED]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={alertSaving}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#6D28D9] disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{alertSaving ? 'Guardando...' : 'Notificarme por email'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAlertFormOpen(false);
                      setAlertError(null);
                    }}
                    className="min-h-[42px] rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-gray-300 transition-colors hover:text-white whitespace-nowrap shrink-0"
                  >
                    Cancelar
                  </button>
                </div>
              </div>

              {alertError && (
                <p role="alert" className="mt-2 text-xs font-medium text-rose-300">
                  {alertError}
                </p>
              )}
            </motion.form>
          )}

          {/* Confirmación cuando ya hay una alerta activa para este tomo y región */}
          {activeAlert && !alertFormOpen && (
            <div className="flex flex-col gap-3 rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
                <div>
                  <p className="text-xs font-bold text-emerald-200 sm:text-sm">
                    Alerta de stock activa para {activeAlert.email}
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-100/80">
                    Te avisaremos cuando {series.seriesTitle} ({activeItem.volumeLabel}) vuelva a
                    estar disponible en alguna tienda de {regionCfg.label}.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleOpenStockAlertForm}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:border-violet-400/50"
                >
                  Cambiar email
                </button>
                <button
                  type="button"
                  onClick={() => void handleCancelStockAlert()}
                  className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/20"
                >
                  Cancelar alerta
                </button>
              </div>
            </div>
          )}

          <div className="divide-y divide-white/[0.08] overflow-hidden rounded-xl border border-white/10 bg-[#0B0B14]/85">
            {livePricesLoading && livePrices.length === 0 && (
              <div className="px-4 py-4">
                <div className="h-12 animate-pulse rounded-xl border border-white/10 bg-white/[0.03]" />
              </div>
            )}

            {livePrices.map((priceRow, idx) => {
              const drop = calculatePriceDrop(priceRow.current_price, priceRow.previous_price);
              const isBestLive = idx === 0 && priceRow.in_stock;

              return (
                <div
                  key={priceRow.id}
                  className={`flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between ${
                    isBestLive ? 'bg-[#7C3AED]/12' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {isBestLive && (
                        <Check
                          className="h-4 w-4 shrink-0 text-emerald-400"
                          aria-hidden="true"
                        />
                      )}
                      <span className="text-sm font-bold text-white">{priceRow.store_name}</span>
                      <span className="rounded border border-violet-400/30 bg-[#7C3AED]/15 px-2 py-0.5 text-[11px] font-medium text-violet-200">
                        {priceRow.is_google_fallback
                          ? 'Google Books · Referencia oficial'
                          : `${effectiveVolumeLabel} · Rastreado en vivo`}
                      </span>
                      {drop.hasDrop && (
                        <span className="font-mono-nums inline-flex items-center gap-1 rounded border border-emerald-400/60 bg-gradient-to-r from-[#7C3AED] to-emerald-500 px-2 py-0.5 text-[11px] font-extrabold text-white shadow-[0_0_14px_rgba(16,185,129,0.35)]">
                          <TrendingDown className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>¡Bajó de precio! -{drop.discountPct}%</span>
                        </span>
                      )}
                      {!priceRow.in_stock && (
                        <span className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                          Sin existencias
                        </span>
                      )}
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-[#9CA3AF]">
                      <Clock className="h-3 w-3 shrink-0 text-violet-300" aria-hidden="true" />
                      <span>
                        {priceRow.in_stock ? 'En stock' : 'Sin stock'} ·{' '}
                        {formatRelativeHours(priceRow.last_updated)}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                    <div className="text-left sm:text-right">
                      <div className="flex items-baseline gap-2 sm:justify-end">
                        {drop.hasDrop && priceRow.previous_price !== null && (
                          <span className="font-mono-nums text-xs text-gray-500 line-through">
                            {formatCurrencyPrice(priceRow.previous_price, priceRow.currency)}
                          </span>
                        )}
                        <span
                          className={`font-mono-nums text-base font-extrabold ${
                            priceRow.in_stock ? 'text-emerald-300' : 'text-gray-400'
                          }`}
                        >
                          {formatCurrencyPrice(priceRow.current_price, priceRow.currency)}
                        </span>
                      </div>
                      <p className="font-mono-nums text-[11px] text-[#9CA3AF]">
                        {priceRow.is_google_fallback
                          ? 'Precio oficial de referencia'
                          : 'Precio verificado en tienda'}
                      </p>
                    </div>

                    <a
                      href={priceRow.product_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Comprar ${series.seriesTitle} (${activeItem.volumeLabel}) en ${priceRow.store_name}`}
                      onClick={() =>
                        onTrackOfferClick(
                          `${series.seriesTitle} (${activeItem.volumeLabel})`,
                          priceRow.store_name
                        )
                      }
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                        isBestLive
                          ? 'bg-[#7C3AED] text-white shadow-[0_0_16px_rgba(124,58,237,0.4)] hover:bg-[#6D28D9]'
                          : 'border border-violet-400/35 bg-[#7C3AED]/20 text-white hover:bg-[#7C3AED]/35'
                      }`}
                    >
                      <span>Comprar en {priceRow.store_name}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              );
            })}

            {livePricesResult.source !== 'supabase' &&
              hasCuratedPricedOffers &&
              sortedOffers.map((offer, idx) => {
                const breakdown = getOfferBreakdown(offer);
                const isBest = livePrices.length === 0 && idx === 0 && offer.inStock;
                const offerDiscountPct =
                  offer.originalPrice && offer.originalPrice > offer.price
                    ? Math.round(((offer.originalPrice - offer.price) / offer.originalPrice) * 100)
                    : 0;

                return (
                  <div
                    key={offer.store}
                    className={`flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between ${
                      isBest ? 'bg-[#7C3AED]/10' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {isBest && (
                          <Check
                            className="h-4 w-4 shrink-0 text-emerald-400"
                            aria-hidden="true"
                          />
                        )}
                        <span className="text-sm font-bold text-white">{offer.store}</span>
                        <span className="rounded border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-gray-200">
                          {effectiveVolumeLabel} Físico · {activeEdition.editionName}
                        </span>
                        {!offer.inStock && (
                          <span className="rounded border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                            Sin existencias
                          </span>
                        )}
                        {offer.inStock && offerDiscountPct > 0 && (
                          <span className="font-mono-nums rounded bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                            Oferta -{offerDiscountPct}%
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#9CA3AF]">
                        {offer.inStock ? 'En stock' : 'Sin stock'} · {offer.shipping} · Verif.{' '}
                        {formatVerifiedDate(offer.verifiedAt)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                      <div className="text-left sm:text-right">
                        <div className="flex items-baseline gap-2 sm:justify-end">
                          {offer.originalPrice && offer.originalPrice > offer.price && (
                            <span className="font-mono-nums text-xs text-gray-500 line-through">
                              {formatPrice(offer.originalPrice, region)}
                            </span>
                          )}
                          <span
                            className={`font-mono-nums text-base font-extrabold ${
                              offer.inStock ? 'text-white' : 'text-gray-400'
                            }`}
                          >
                            {formatPrice(breakdown.productPrice, region)}
                          </span>
                        </div>
                        <p
                          className={`font-mono-nums text-[11px] ${
                            !offer.inStock
                              ? 'text-amber-300/90'
                              : breakdown.hasKnownTotal
                              ? 'text-emerald-300'
                              : 'text-amber-200/90'
                          }`}
                        >
                          {!offer.inStock
                            ? 'Reposición pendiente'
                            : breakdown.hasKnownTotal && breakdown.totalPrice !== null
                            ? `Total estimado: ${formatPrice(breakdown.totalPrice, region)}`
                            : 'Envío aparte según carrito'}
                        </p>
                      </div>

                      {offer.inStock ? (
                        <a
                          href={getVolumeSpecificOfferUrl(offer.url, effectiveVolumeNumber)}
                          target="_blank"
                          rel="sponsored noopener noreferrer"
                          aria-label={`Comprar en ${offer.store} ${series.seriesTitle} (${effectiveVolumeLabel})`}
                          onClick={() =>
                            onTrackOfferClick(
                              `${series.seriesTitle} (${effectiveVolumeLabel})`,
                              offer.store
                            )
                          }
                          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                            isBest
                              ? 'bg-[#7C3AED] text-white shadow-[0_0_16px_rgba(124,58,237,0.4)] hover:bg-[#6D28D9]'
                              : 'border border-violet-400/35 bg-[#7C3AED]/20 text-white hover:bg-[#7C3AED]/35'
                          }`}
                        >
                          <span>Comprar en {offer.store}</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <div className="flex items-center gap-2">
                          {!activeAlert && (
                            <button
                              type="button"
                              onClick={handleOpenStockAlertForm}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#7C3AED] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#6D28D9] whitespace-nowrap shrink-0"
                            >
                              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Recibir alerta de stock</span>
                            </button>
                          )}
                          <a
                            href={getVolumeSpecificOfferUrl(offer.url, effectiveVolumeNumber)}
                            target="_blank"
                            rel="sponsored noopener noreferrer"
                            aria-label={`Consultar disponibilidad de ${series.seriesTitle} en ${offer.store}`}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-gray-300 transition-colors hover:border-white/30 hover:text-white whitespace-nowrap shrink-0"
                          >
                            <span>Consultar</span>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

            {livePricesResult.source !== 'supabase' &&
              !hasCuratedPricedOffers &&
              dynamicStoreLinks.map((storeLink, idx) => (
                <div
                  key={storeLink.store}
                  className={`flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between ${
                    idx === 0 && livePrices.length === 0 ? 'bg-[#7C3AED]/10' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-white">{storeLink.store}</span>
                      <span className="rounded border border-violet-400/30 bg-[#7C3AED]/15 px-2 py-0.5 text-[11px] font-medium text-violet-200">
                        {effectiveVolumeLabel} específico
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#9CA3AF]">
                      Búsqueda directa para {series.seriesTitle} {effectiveVolumeLabel} · {storeLink.shippingNote}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <span className="text-xs font-medium text-gray-300">
                      Precio en tienda
                    </span>
                    <a
                      href={storeLink.buyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Comprar ${series.seriesTitle} ${effectiveVolumeLabel} en ${storeLink.store}`}
                      onClick={() =>
                        onTrackOfferClick(
                          `${series.seriesTitle} (${effectiveVolumeLabel})`,
                          storeLink.store
                        )
                      }
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                        idx === 0 && livePrices.length === 0
                          ? 'bg-[#7C3AED] text-white shadow-[0_0_16px_rgba(124,58,237,0.4)] hover:bg-[#6D28D9]'
                          : 'border border-violet-400/35 bg-[#7C3AED]/20 text-white hover:bg-[#7C3AED]/35'
                      }`}
                    >
                      <span>Comprar en {storeLink.store}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              ))}

            {/* Opción Digital Kindle (transparente sin inventar precios) */}
            <div className="flex flex-col gap-3 bg-[#0E0E1A] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Tablet className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
                  <span className="text-sm font-bold text-white">Edición Digital Kindle</span>
                  <span className="rounded border border-violet-400/25 bg-[#7C3AED]/10 px-2 py-0.5 text-[11px] font-medium text-violet-200">
                    Digital · Lectura inmediata
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#9CA3AF]">
                  Disponible en catálogo digital de Amazon ({kindleDomain}) · Precio sujeto a tienda
                </p>
              </div>

              <div className="flex items-center justify-between gap-4 sm:justify-end">
                <span className="text-xs font-medium text-[#9CA3AF]">Precio en tienda</span>
                <a
                  href={kindleUrl}
                  target="_blank"
                  rel="sponsored noopener noreferrer"
                  onClick={() =>
                    onTrackOfferClick(
                      `${series.seriesTitle} (${activeItem.volumeLabel} Digital)`,
                      'Kindle'
                    )
                  }
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0"
                >
                  <span>Consultar digital</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* 4. GUÍA RÁPIDA DE COMPRA / POR DÓNDE EMPEZAR */}
        <aside className="rounded-2xl border border-violet-400/35 bg-gradient-to-br from-[#7C3AED]/15 via-[#181433] to-[#111120] p-5">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-violet-400/35 bg-[#7C3AED]/25 text-violet-200">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-violet-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Guía rápida de compra · Por dónde empezar</span>
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-gray-100">{meta.starterGuide}</p>
            </div>
          </div>
        </aside>

        {/* Botón inferior de retorno */}
        <div className="flex justify-start border-t border-white/10 pt-5">
          <button
            type="button"
            onClick={onBackToCatalog}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
            <span>Volver al catálogo</span>
          </button>
        </div>
      </div>

      {/* 5. APARTADO DE "MANGAS RELACIONADOS Y RECOMENDACIONES" (ANTES DEL FOOTER) */}
      {relatedRecommendations.length > 0 && (
        <section
          aria-labelledby="related-mangas-heading"
          className="mt-8 rounded-2xl border border-white/12 bg-[#111120] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.55)] sm:p-7"
        >
          <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                Mangas relacionados para tu colección
              </p>
              <h2
                id="related-mangas-heading"
                className="font-display mt-1 text-2xl font-extrabold uppercase tracking-tight text-white sm:text-3xl"
              >
                Si te gusta {series.seriesTitle}, también te recomendamos
              </h2>
            </div>
            <span className="text-xs text-[#9CA3AF]">
              Precios orientativos desde en {regionCfg.flag} {regionCfg.label}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {relatedRecommendations.map(({ series: relSeries, reason }) => {
              const primaryItem = relSeries.items[0];
              const relMinPrice = Math.min(
                ...relSeries.items.map((item) => {
                  const best = getBestOffer(item, region).bestOffer;
                  return getOfferBreakdown(best).totalPrice ?? best.price;
                })
              );

              return (
                <button
                  key={relSeries.seriesId}
                  type="button"
                  onClick={() => {
                    onSelectRelatedSeries(relSeries);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0B0B14]/85 p-3.5 text-left transition-[transform,border-color,background-color,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:-translate-y-1 hover:border-violet-400/50 hover:bg-[#16142A] hover:shadow-[0_14px_32px_-10px_rgba(124,58,237,0.35),0_0_0_1px_rgba(167,139,250,0.16)] motion-reduce:hover:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
                >
                  <div>
                    <MangaCoverArt
                      manga={primaryItem}
                      coverUrl={(() => {
                        const relCatId = relSeries.seriesId.startsWith('catalog-')
                          ? Number(relSeries.seriesId.replace('catalog-', ''))
                          : 0;
                        return (
                          liveCovers[relSeries.malId] ||
                          (relCatId
                            ? liveCatalogCovers[relCatId] || getCachedCatalogBookCover(relCatId)
                            : '') ||
                          primaryItem.cover ||
                          undefined
                        );
                      })()}
                      displayVolumeNumber={1}
                      sizes="md"
                      showBadge={false}
                      className="w-full border border-white/10 shadow-md"
                    />

                    <p className="mt-3 text-[11px] font-semibold leading-snug text-violet-300">
                      {reason}
                    </p>
                    <h3 className="mt-1 line-clamp-1 text-base font-bold text-white transition-colors group-hover:text-violet-200">
                      {relSeries.seriesTitle}
                    </h3>
                    <p className="mt-0.5 line-clamp-1 text-xs text-[#9CA3AF]">
                      {relSeries.author}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5">
                    <span className="font-mono-nums text-xs font-bold text-emerald-300">
                      {relMinPrice > 0 ? `Desde ${formatPrice(relMinPrice, region)}` : 'Ver tomos a la venta'}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-violet-300 transition-colors group-hover:text-white">
                      <span>Ver ficha</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </motion.section>
  );
}

function getVolumeSpecificOfferUrl(url: string, volumeNumber: number): string {
  try {
    const parsed = new URL(url);
    for (const param of ['k', 'busqueda', 'q']) {
      const val = parsed.searchParams.get(param);
      if (val) {
        let updated = val;
        if (/\b(vol|tomo|volume|#)\s*\d+/i.test(updated)) {
          updated = updated.replace(/\b(vol|tomo|volume|#)\s*\d+/i, `$1 ${volumeNumber}`);
        } else if (/\b\d+\b/.test(updated)) {
          updated = updated.replace(/\b\d+\b/, String(volumeNumber));
        } else {
          updated = `${updated} ${volumeNumber}`;
        }
        parsed.searchParams.set(param, updated);
      }
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

