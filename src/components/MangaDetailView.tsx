import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  BellRing,
  Bookmark,
  BookOpen,
  Clock,
  Compass,
  Mail,
  Package,
  ShoppingBag,
  Sparkles,
  Star,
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
import { getExtendedCatalogSynopsis } from '../data/mangaCatalog';
import {
  getStockAlertForItem,
  removeStockAlert,
  saveStockAlert,
} from '../lib/supabase.js';
import { SeriesGroup } from '../lib/mangaSearch';
import {
  MangaItem,
  RegionCode,
  SeriesMetadata,
  StockAlertRecord,
} from '../types/manga';
import { MangaCoverArt } from './MangaCoverArt';
import { StoreOfferList } from './StoreOfferList';
import { VolumePickerButton } from './VolumePickerButton';
import {
  isLikelyEnglishText,
  translateSynopsisToSpanish,
} from '../services/translateService';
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
  fetchStorePricesByMangaSlug,
  formatCurrencyPrice,
  formatRelativeHours,
  getSeriesTitleSlug,
  isPriceRecordsStale,
  LivePricesResult,
  MangaPriceRecord,
  resolveVolumePricesFromSeriesRows,
  shouldAttemptOnDemandPriceSync,
  triggerOnDemandPriceUpdate,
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
  routeSyncId?: number;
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
  routeSyncId = 0,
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
  const [supabaseStorePrices, setSupabaseStorePrices] = useState<MangaPriceRecord[]>([]);
  const [livePricesResult, setLivePricesResult] = useState<LivePricesResult>({
    prices: [],
    source: 'none',
  });
  const [livePricesLoading, setLivePricesLoading] = useState(false);
  const [translatedSynopsisMap, setTranslatedSynopsisMap] = useState<Record<string, string>>({});

  const [liveVolumesInfo, setLiveVolumesInfo] = useState<LiveSeriesVolumesInfo | null>(null);
  const [liveVolumesLoading, setLiveVolumesLoading] = useState(false);
  const [refreshVolumesNonce, setRefreshVolumesNonce] = useState(0);

  useEffect(() => {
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
    const nextStart =
      initialVolumeNumber ?? requestedVolume ?? series.editions[0]?.items[0]?.volumeNumber ?? 1;
    setSelectedVolumeNum(nextStart);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series.seriesId, routeSyncId]);

  const activeEdition = series.editions.find((e) => e.editionName === selectedEditionName) || series.editions[0];
  const exactEditionItem = activeEdition?.items.find((i) => i.volumeNumber === selectedVolumeNum) || null;
  const activeItem = exactEditionItem || activeEdition?.items[0] || series.items[0];
  const targetCoverVolume = selectedVolumeNum ?? activeItem?.volumeNumber ?? 1;

  // Sincronizar la cantidad exacta de tomos actualmente a la venta para esta serie
  useEffect(() => {
    const controller = new AbortController();
    setLiveVolumesLoading(true);

    const staticMeta = METADATA_DICT[series.seriesId];
    const minFromLocal = Math.max(
      1,
      series.totalVolumes || 0,
      ...series.availableVolumes,
      staticMeta ? parseInt(staticMeta.totalVolumesLabel, 10) || 1 : 1
    );

    async function loadLiveVolumes() {
      try {
        const info = await fetchLiveSeriesVolumes(series.seriesTitle, {
          malId: series.malId || null,
          alternateTitles: [series.japaneseTitle, ...series.aliases],
          minKnownVolumes: minFromLocal,
          knownStatus:
            staticMeta?.publicationStatus ||
            (series.publicationStatus === 'En publicación' ? 'En emisión' : series.publicationStatus),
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

    setLivePricesResult({ prices: [], source: 'none' });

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

  useEffect(() => {
    const controller = new AbortController();
    const rawVol = targetCoverVolume ?? activeItem?.volumeNumber ?? 1;
    const effectiveVol = typeof rawVol === 'number' && rawVol >= 0 ? rawVol : 1;
    const titleSlug = getSeriesTitleSlug(series.seriesTitle);
    const primarySlug = titleSlug || series.seriesId;
    const aliasSlugs = (series.aliases || []).map((a) => getSeriesTitleSlug(a)).filter(Boolean);
    const fallbackSlugs = Array.from(
      new Set([series.seriesId, activeItem?.id || '', ...aliasSlugs].filter(Boolean))
    );

    async function loadAndSyncStorePrices() {
      setSupabaseStorePrices([]);

      try {
        const initialRows = await fetchStorePricesByMangaSlug({
          mangaSlug: primarySlug,
          volumeNumber: effectiveVol,
          fallbackSlugs,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        setSupabaseStorePrices(initialRows);

        const needsSync =
          initialRows.length === 0 || isPriceRecordsStale(initialRows, 24);
        if (needsSync && shouldAttemptOnDemandPriceSync(primarySlug, effectiveVol)) {
          const didUpdate = await triggerOnDemandPriceUpdate({
            slug: primarySlug,
            title: series.seriesTitle,
            volumeNumber: effectiveVol,
            region,
            fallbackSlugs,
            signal: controller.signal,
          });
          if (didUpdate && !controller.signal.aborted) {
            const refreshedRows = await fetchStorePricesByMangaSlug({
              mangaSlug: primarySlug,
              volumeNumber: effectiveVol,
              fallbackSlugs,
              signal: controller.signal,
            });
            if (!controller.signal.aborted && refreshedRows.length > 0) {
              setSupabaseStorePrices(refreshedRows);
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setSupabaseStorePrices([]);
        }
      }
    }

    void loadAndSyncStorePrices();
    return () => controller.abort();
  }, [
    series.seriesId,
    series.seriesTitle,
    series.aliases,
    activeItem?.id,
    activeItem?.volumeNumber,
    targetCoverVolume,
    region,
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

  const effectiveVolumeNumber = targetCoverVolume ?? selectedVolumeNum ?? activeItem?.volumeNumber ?? 1;
  const effectiveVolumeLabel = `Tomo #${effectiveVolumeNumber}`;
  const computedSaveId =
    series.seriesId.startsWith('catalog-')
      ? effectiveVolumeNumber === 1
        ? series.seriesId
        : `${series.seriesId}-vol-${effectiveVolumeNumber}`
      : exactEditionItem && exactEditionItem.volumeNumber === effectiveVolumeNumber
        ? exactEditionItem.id
        : `${series.seriesId}-vol-${effectiveVolumeNumber}`;

  useEffect(() => {
    if (!activeItem) return;
    const existing = getStockAlertForItem({
      mangaId: computedSaveId,
      region,
    }) as StockAlertRecord | null;
    setActiveAlert(existing);
    setAlertFormOpen(false);
    setAlertError(null);
    setAlertEmail(existing?.email || userEmail || '');
  }, [activeItem?.id, computedSaveId, region, userEmail]);

  const staticMeta = METADATA_DICT[series.seriesId];

  const allAvailableVolumes = useMemo(() => {
    const volSet = new Set<number>(series.availableVolumes);
    const baselineMax = Math.max(
      1,
      series.totalVolumes || 0,
      staticMeta ? parseInt(staticMeta.totalVolumesLabel, 10) || 1 : 1
    );
    for (let i = 1; i <= baselineMax; i += 1) {
      volSet.add(i);
    }
    if (liveVolumesInfo?.availableVolumes) {
      for (const v of liveVolumesInfo.availableVolumes) volSet.add(v);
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
  }, [
    liveVolumesInfo?.availableVolumes,
    activeEdition,
    staticMeta,
    series.availableVolumes,
    series.totalVolumes,
    requestedVolume,
    selectedVolumeNum,
  ]);

  const dynamicStoreLinks = useMemo(
    () => buildVolumePurchaseLinks(series.seriesTitle, effectiveVolumeNumber, region),
    [series.seriesTitle, effectiveVolumeNumber, region]
  );

  const isPackEditionName = (editionName: string, format: string): boolean => {
    const combined = `${editionName} ${format}`.toLowerCase();
    return (
      combined.includes('pack') ||
      combined.includes('box set') ||
      combined.includes('cofre') ||
      combined.includes('3 en 1') ||
      combined.includes('2 en 1') ||
      combined.includes('remix') ||
      combined.includes('ómnibus') ||
      combined.includes('omnibus') ||
      combined.includes('kanzenban') ||
      combined.includes('maximum') ||
      combined.includes('deluxe') ||
      combined.includes('master edition') ||
      combined.includes('cartoné') ||
      combined.includes('cartone')
    );
  };

  const baseIndividualEdition = useMemo(
    () =>
      series.editions.find((e) => !isPackEditionName(e.editionName, e.format)) ||
      series.editions[0],
    [series.editions]
  );

  const packEditions = useMemo(
    () =>
      series.editions.filter(
        (e) =>
          e.editionName !== baseIndividualEdition?.editionName &&
          isPackEditionName(e.editionName, e.format)
      ),
    [series.editions, baseIndividualEdition]
  );

  const rawSynopsisCandidate = useMemo(() => {
    const cur = activeItem?.synopsis?.trim() || '';
    const live = liveVolumesInfo?.synopsis?.trim() || '';
    const extendedCatalog = getExtendedCatalogSynopsis(series.seriesTitle) || '';
    if (
      extendedCatalog &&
      (!cur ||
        cur.startsWith('Consulta todos los tomos') ||
        isLikelyEnglishText(cur) ||
        cur.length < extendedCatalog.length - 40)
    ) {
      return extendedCatalog;
    }
    // Si la sinopsis local ya está en español real, jamás sobrescribirla con inglés de AniList
    if (cur && !isLikelyEnglishText(cur) && !cur.startsWith('Consulta todos los tomos')) {
      return cur;
    }
    return cur || live;
  }, [activeItem?.synopsis, liveVolumesInfo?.synopsis, series.seriesTitle]);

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

  const displaySynopsis =
    (rawSynopsisCandidate && translatedSynopsisMap[rawSynopsisCandidate]) ||
    rawSynopsisCandidate;

  if (!activeEdition || !activeItem) {
    return null;
  }

  const liveCount = liveVolumesInfo?.totalVolumes ?? null;
  const knownSeriesTotal = Math.max(liveCount ?? 0, series.totalVolumes ?? 0);
  const resolvedPublicationStatus =
    series.publicationStatus ||
    (liveVolumesInfo?.publicationStatus && liveVolumesInfo.publicationStatus !== 'Desconocido'
      ? liveVolumesInfo.publicationStatus
      : staticMeta?.publicationStatus || 'En publicación');

  const resolvedTotalLabel =
    knownSeriesTotal > 0
      ? resolvedPublicationStatus === 'Finalizado'
        ? `${knownSeriesTotal} tomos (completa)`
        : `${knownSeriesTotal} tomos publicados`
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

  const regionCfg = REGION_MAP[region];
  const { bestOffer, maxDiscountPct, sortedOffers } = getBestOffer(activeItem, region);
  const bestBreakdown = getOfferBreakdown(bestOffer);
  const hasCuratedPricedOffers = Boolean(
    exactEditionItem && sortedOffers.some((o) => o.price > 0)
  );

  const livePrices =
    supabaseStorePrices.length > 0 && livePricesResult.source !== 'supabase'
      ? supabaseStorePrices
      : livePricesResult.prices;
  const bestLivePrice = livePrices[0] ?? null;
  const bestLiveDrop = bestLivePrice
    ? calculatePriceDrop(bestLivePrice.current_price, bestLivePrice.previous_price)
    : { hasDrop: false, discountPct: 0 };
  const hasAnyLiveStock = livePrices.some((priceRow) => priceRow.in_stock !== false);
  const currentSaveId = computedSaveId;
  const isSaved =
    savedIds.includes(currentSaveId) ||
    (effectiveVolumeNumber === 1 && savedIds.includes(series.seriesId));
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
  const activeDisplayCoverUrl = volumeCoverResult?.coverUrl || baseSeriesCover || '';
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
        mangaId: currentSaveId,
        mangaTitle: series.seriesTitle,
        editionName: activeEdition.editionName,
        volumeLabel: effectiveVolumeLabel,
        region,
      })) as StockAlertRecord;
      setActiveAlert(saved);
      setAlertFormOpen(false);
      onNotifyToast?.(
        `Alerta de stock activada para ${trimmed} (${series.seriesTitle} · ${effectiveVolumeLabel}).`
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
      mangaId: currentSaveId,
      region,
      email: activeAlert.email,
    });
    setActiveAlert(null);
    setAlertFormOpen(false);
    onNotifyToast?.('Alerta de stock cancelada.');
  };

  const getVolumePriceLabel = (volNum: number): string | null => {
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

    if (batchVolBest) {
      return formatCurrencyPrice(batchVolBest.current_price, batchVolBest.currency);
    }
    if (curatedBest) {
      return formatPrice(curatedBest.price, region);
    }
    return null;
  };

  const handleSelectVolumeFromPicker = (volNum: number) => {
    setSelectedVolumeNum(volNum);
    const currentIsPack =
      activeEdition && isPackEditionName(activeEdition.editionName, activeEdition.format);
    if (currentIsPack && baseIndividualEdition) {
      setSelectedEditionName(baseIndividualEdition.editionName);
      onVolumeOrEditionChange?.(volNum, baseIndividualEdition.editionName);
    } else {
      onVolumeOrEditionChange?.(volNum, activeEdition.editionName);
    }
  };

  const handleSelectPackEdition = (editionName: string) => {
    const targetEd = series.editions.find((e) => e.editionName === editionName);
    if (!targetEd) return;
    const isAlreadyActive = activeEdition.editionName === editionName;
    if (isAlreadyActive && baseIndividualEdition && baseIndividualEdition.editionName !== editionName) {
      setSelectedEditionName(baseIndividualEdition.editionName);
      onVolumeOrEditionChange?.(selectedVolumeNum, baseIndividualEdition.editionName);
      return;
    }
    setSelectedEditionName(editionName);
    const firstPackVol = targetEd.items[0]?.volumeNumber ?? selectedVolumeNum ?? 1;
    setSelectedVolumeNum(firstPackVol);
    onVolumeOrEditionChange?.(firstPackVol, editionName);
  };

  const isPackActive = isPackEditionName(activeEdition.editionName, activeEdition.format);

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      aria-labelledby="manga-detail-title"
      className="relative mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8"
    >
      {/* Barra superior: Volver al catálogo (izq.) + Selector de región (der.) en una fila */}
      <div className="mb-5 flex flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onBackToCatalog}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:gap-2 sm:px-3.5"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
            <span className="sm:hidden">Volver</span>
            <span className="hidden sm:inline">Volver al catálogo</span>
          </button>

          {cameFromResults && onBackToResults && (
            <button
              type="button"
              onClick={onBackToResults}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-white/10 bg-transparent px-2.5 py-2 text-xs font-medium text-gray-300 transition-colors hover:border-white/25 hover:text-white whitespace-nowrap shrink-0 sm:px-3"
            >
              <span className="sm:hidden">Resultados</span>
              <span className="hidden sm:inline">Volver a resultados</span>
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 rounded-xl border border-white/10 bg-[#121222] p-1 sm:gap-1.5">
          {(['ES', 'MX', 'LATAM'] as RegionCode[]).map((code) => {
            const r = REGION_MAP[code];
            const active = code === region;
            return (
              <button
                key={code}
                type="button"
                onClick={() => onRegionChange(code)}
                className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 sm:px-2.5 sm:text-xs ${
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
        <div className="grid grid-cols-1 gap-5 border-b border-white/10 pb-6 sm:gap-6 sm:pb-7 md:grid-cols-[255px_1fr]">
          {/* Portada destacada + Guardar en Mi Vault + Selector de tomo + Paquetes */}
          <div className="mx-auto flex w-full max-w-[300px] flex-col items-center md:relative md:mx-0 md:max-w-none md:items-stretch">
            <div className="w-44 sm:w-48 md:w-full">
              {(() => {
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
            </div>

            <button
              type="button"
              onClick={() =>
                onToggleSave({
                  ...activeItem,
                  id: currentSaveId,
                  seriesId: series.seriesId,
                  seriesTitle: series.seriesTitle,
                  volumeNumber: effectiveVolumeNumber,
                  volumeLabel: `Tomo #${effectiveVolumeNumber}`,
                  title: `${series.seriesTitle} Tomo #${effectiveVolumeNumber}`,
                  cover: activeDisplayCoverUrl || activeItem.cover,
                })
              }
              aria-pressed={isSaved}
              className={`mt-3.5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] md:min-h-[42px] ${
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

            {/* Selector de tomos debajo de Guardar en mi Vault (ventana abre arriba al lado de la portada en escritorio) */}
            <div className="mt-2.5 w-full">
              <VolumePickerButton
                seriesTitle={series.seriesTitle}
                selectedVolume={effectiveVolumeNumber}
                availableVolumes={allAvailableVolumes}
                loadingVolumes={liveVolumesLoading}
                onSelectVolume={handleSelectVolumeFromPicker}
                onRefreshVolumes={() => setRefreshVolumesNonce((n) => n + 1)}
                getVolumePriceLabel={getVolumePriceLabel}
                fullWidth
                anchorToCoverTop
                popoverAlign="right"
              />
            </div>

            {/* Sin pack registrado directamente debajo del botón de seleccionar tomo */}
            {packEditions.length === 0 && (
              <div className="mt-2.5 flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-[#151428]/75 px-3 py-2.5 text-left">
                <Package className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold leading-snug text-gray-300">
                    No tenemos pack de inicio registrado
                  </p>
                  <p className="text-[10px] text-[#9CA3AF]">
                    Disponible en tomos individuales
                  </p>
                </div>
              </div>
            )}

            {/* Paquete único directamente debajo del botón de seleccionar tomo */}
            {packEditions.length === 1 && (
              <button
                type="button"
                onClick={() => handleSelectPackEdition(packEditions[0].editionName)}
                aria-pressed={activeEdition.editionName === packEditions[0].editionName}
                className={`mt-2.5 flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                  activeEdition.editionName === packEditions[0].editionName
                    ? 'border-amber-400/70 bg-amber-500/15 shadow-[0_0_18px_rgba(245,158,11,0.2)]'
                    : 'border-white/12 bg-[#16142A]/85 hover:border-amber-400/45 hover:bg-[#1B1835]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Package className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-bold text-white">
                      {packEditions[0].editionName}
                    </span>
                    <span className="block truncate text-[10px] text-[#9CA3AF]">
                      {activeEdition.editionName === packEditions[0].editionName
                        ? 'Paquete activo · Toca para volver'
                        : 'Paquete disponible'}
                    </span>
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    activeEdition.editionName === packEditions[0].editionName
                      ? 'bg-amber-400/25 text-amber-200'
                      : 'bg-white/10 text-gray-200'
                  }`}
                >
                  {activeEdition.editionName === packEditions[0].editionName ? 'Activo' : 'Ver'}
                </span>
              </button>
            )}

            {/* Apartado de paquetes cuando hay más de uno disponible */}
            {packEditions.length > 1 && (
              <div className="mt-2.5 w-full rounded-xl border border-amber-400/25 bg-[#16142A]/90 p-2.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Paquetes disponibles</span>
                  </span>
                  <span className="font-mono-nums rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                    {packEditions.length}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {packEditions.map((pack) => {
                    const active = activeEdition.editionName === pack.editionName;
                    return (
                      <button
                        key={pack.editionName}
                        type="button"
                        onClick={() => handleSelectPackEdition(pack.editionName)}
                        aria-pressed={active}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                          active
                            ? 'border-amber-400/75 bg-amber-500/20 text-white'
                            : 'border-white/10 bg-[#0B0B14]/70 text-gray-200 hover:border-amber-400/45 hover:text-white'
                        }`}
                      >
                        <span className="min-w-0 truncate font-semibold">{pack.editionName}</span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            active ? 'bg-amber-400/25 text-amber-200' : 'text-violet-300'
                          }`}
                        >
                          {active ? 'Activo' : 'Ver'}
                        </span>
                      </button>
                    );
                  })}

                  {isPackActive && baseIndividualEdition && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEditionName(baseIndividualEdition.editionName);
                        onVolumeOrEditionChange?.(selectedVolumeNum, baseIndividualEdition.editionName);
                      }}
                      className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-center text-[11px] font-semibold text-gray-300 transition-colors hover:border-violet-400/40 hover:text-white"
                    >
                      Volver a tomos individuales
                    </button>
                  )}
                </div>
              </div>
            )}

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
              <div className="min-w-0 text-center md:text-left">
                {/* Etiquetas de género en tonos morados */}
                <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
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
                  className="font-display mt-3 text-2xl font-extrabold uppercase tracking-tight text-white [text-wrap:balance] sm:text-3xl lg:text-4xl"
                >
                  {series.seriesTitle}
                  <span className="ml-2 text-lg font-bold text-violet-300 sm:ml-2.5 sm:text-2xl">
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
              <div className="flex flex-col items-center gap-2 rounded-xl border border-violet-400/25 bg-[#16152B] px-4 py-3 text-center md:items-start md:text-left lg:items-end lg:text-right lg:shrink-0">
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
                  {displaySynopsis}
                </p>
              </div>

              {/* Datos clave en línea: Mangaka, Editorial, Formato, Páginas */}
              <dl className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#0B0B14]/75 p-4 sm:grid-cols-4">
                <div>
                  <dt className="text-[11px] uppercase tracking-wider text-[#9CA3AF]">
                    Mangaka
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
                    Páginas
                  </dt>
                  <dd className="mt-0.5 text-xs font-bold text-white sm:text-sm">
                    {activeItem.pages} págs.
                  </dd>
                </div>
              </dl>

              {/* Guía de lectura y resumen de edición aprovechando el espacio bajo la ficha técnica */}
              <div className="rounded-xl border border-violet-400/30 bg-gradient-to-br from-[#7C3AED]/15 via-[#181433] to-[#0E0E1C] p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-400/35 bg-[#7C3AED]/25 text-violet-200">
                    <Compass className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-violet-300">
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Por dónde empezar</span>
                      </p>
                      <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-violet-200">
                        {isPackActive
                          ? activeEdition.editionName
                          : `${allAvailableVolumes.length} ${
                              allAvailableVolumes.length === 1 ? 'tomo listado' : 'tomos listados'
                            }`}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-gray-100">
                      {meta.starterGuide}
                    </p>
                  </div>
                </div>
              </div>
            </div>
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
              <h2 className="flex items-center gap-2 text-base font-bold text-white sm:text-lg">
                <ShoppingBag className="h-4 w-4 text-violet-400" aria-hidden="true" />
                <span>
                  Dónde comprar ·{' '}
                  {isPackActive ? activeEdition.editionName : effectiveVolumeLabel}
                </span>
              </h2>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#9CA3AF]">
                <Clock className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                <span>
                  {regionCfg.flag} {regionCfg.label} · Actualizado el{' '}
                  <strong className="text-gray-200">
                    {formatVerifiedDate(activeItem.verifiedAt)}
                  </strong>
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
                  {activeAlert ? 'Gestionar alerta' : 'Alerta de stock'}
                </span>
              </button>
            )}
          </div>

          {/* Aviso destacado cuando ninguna tienda registrada tiene stock */}
          {!hasAnyStock && (
            <div className="flex flex-col gap-3 rounded-xl border border-amber-400/35 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-bold text-amber-100">
                  Agotado temporalmente en {regionCfg.label}
                </p>
                <p className="mt-0.5 text-xs text-amber-100/85">
                  Activa un aviso por correo para enterarte cuando vuelva a estar disponible.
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
                      Recibir alerta de stock — {series.seriesTitle} ({effectiveVolumeLabel})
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
                    Te avisaremos cuando {series.seriesTitle} ({effectiveVolumeLabel}) vuelva a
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

          <StoreOfferList
            title={
              isPackActive
                ? `${series.seriesTitle} ${activeEdition.editionName}`
                : series.seriesTitle
            }
            volumeNumber={isPackActive ? null : effectiveVolumeNumber}
            isbn={isPackActive ? null : volumeCoverResult?.isbn || null}
            region={region}
            curatedOffers={exactEditionItem ? exactEditionItem.offers[region] : []}
            livePrices={isPackActive ? [] : livePrices}
            liveLoading={isPackActive ? false : livePricesLoading}
            onTrackOfferClick={onTrackOfferClick}
          />
        </div>
      </div>

      {/* 5. APARTADO DE "MANGAS RELACIONADOS" */}
      {relatedRecommendations.length > 0 && (
        <section
          aria-labelledby="related-mangas-heading"
          className="mt-8 rounded-2xl border border-white/12 bg-[#111120] p-5 shadow-[0_24px_60px_rgba(0,0,0,0.55)] sm:p-7"
        >
          <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                Recomendados
              </p>
              <h2
                id="related-mangas-heading"
                className="font-display mt-1 text-2xl font-extrabold uppercase tracking-tight text-white sm:text-3xl"
              >
                Si te gusta {series.seriesTitle}
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {relatedRecommendations.map(({ series: relSeries, reason }) => {
              const primaryItem = relSeries.items[0];
              const positivePrices = relSeries.items
                .map((item) => {
                  const best = getBestOffer(item, region).bestOffer;
                  return getOfferBreakdown(best).totalPrice ?? best.price;
                })
                .filter((p) => p > 0);
              const relMinPrice = positivePrices.length > 0 ? Math.min(...positivePrices) : 0;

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
                      loading="lazy"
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

