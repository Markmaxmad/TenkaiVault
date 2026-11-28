import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  BellRing,
  Bookmark,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Globe,
  Layers,
  Mail,
  ShoppingBag,
  Sparkles,
  Star,
  Tablet,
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
  buildInitialBannerSlides,
  fetchSpoilerFreeBannerSlides,
} from '../services/mangaImages';
import {
  BannerSlide,
  MangaItem,
  MangaSearchResult,
  RegionCode,
  SeriesMetadata,
  StockAlertRecord,
} from '../types/manga';
import { MangaCoverArt } from './MangaCoverArt';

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
  savedIds: string[];
  userId?: string | null;
  userEmail?: string | null;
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
  savedIds,
  userId = null,
  userEmail = null,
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
    if (startVol !== null) {
      const hasVol = series.items.some((i) => i.volumeNumber === startVol);
      if (hasVol) return startVol;
    }
    return series.editions[0]?.items[0]?.volumeNumber ?? null;
  });

  const [missingVolResult, setMissingVolResult] = useState<MangaSearchResult | null>(null);
  const [missingVolLoading, setMissingVolLoading] = useState(false);

  const [activeAlert, setActiveAlert] = useState<StockAlertRecord | null>(null);
  const [alertFormOpen, setAlertFormOpen] = useState(false);
  const [alertEmail, setAlertEmail] = useState(userEmail || '');
  const [alertError, setAlertError] = useState<string | null>(null);
  const [alertSaving, setAlertSaving] = useState(false);

  // Estado del carrusel hero sin spoilers
  const [bannerSlides, setBannerSlides] = useState<BannerSlide[]>(() =>
    buildInitialBannerSlides({
      seriesId: series.seriesId,
      seriesTitle: series.seriesTitle,
      author: series.author,
      genre: series.genre,
      fallbackCover: series.cover,
      liveCover: liveCovers[series.malId],
    })
  );
  const [slideIndex, setSlideIndex] = useState(0);
  const [bannerPaused, setBannerPaused] = useState(false);
  const [slideFallbackState, setSlideFallbackState] = useState<
    Record<string, 'primary' | 'fallback' | 'broken'>
  >({});

  const alertSectionRef = useRef<HTMLDivElement | null>(null);
  const alertEmailInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let nextEd = series.editions[0]?.editionName || '';
    if (
      initialEditionName &&
      series.editions.some((e) => e.editionName === initialEditionName)
    ) {
      nextEd = initialEditionName;
    } else if (requestedVolume !== null) {
      const edWithVol = series.editions.find((e) =>
        e.items.some((i) => i.volumeNumber === requestedVolume)
      );
      if (edWithVol) nextEd = edWithVol.editionName;
    }
    setSelectedEditionName(nextEd);

    const activeEdObj =
      series.editions.find((e) => e.editionName === nextEd) || series.editions[0];
    const targetVol = initialVolumeNumber ?? requestedVolume;
    if (targetVol !== null && activeEdObj?.items.some((i) => i.volumeNumber === targetVol)) {
      setSelectedVolumeNum(targetVol);
    } else {
      setSelectedVolumeNum(activeEdObj?.items[0]?.volumeNumber ?? null);
    }
    setMissingVolResult(null);
    setMissingVolLoading(false);
  }, [series, initialEditionName, initialVolumeNumber, requestedVolume]);

  const activeEdition =
    series.editions.find((ed) => ed.editionName === selectedEditionName) ||
    series.editions[0];

  const activeItem =
    activeEdition?.items.find((item) => item.volumeNumber === selectedVolumeNum) ||
    activeEdition?.items[0];

  useEffect(() => {
    const controller = new AbortController();
    const initial = buildInitialBannerSlides({
      seriesId: series.seriesId,
      seriesTitle: series.seriesTitle,
      author: series.author,
      genre: series.genre,
      fallbackCover: series.cover,
      liveCover: liveCovers[series.malId],
    });
    setBannerSlides(initial);
    setSlideIndex(0);
    setSlideFallbackState({});

    void fetchSpoilerFreeBannerSlides(
      {
        seriesId: series.seriesId,
        seriesTitle: series.seriesTitle,
        malId: series.malId,
        author: series.author,
        genre: series.genre,
        fallbackCover: series.cover,
        liveCover: liveCovers[series.malId],
      },
      controller.signal
    ).then((resolved) => {
      if (!controller.signal.aborted && resolved.length > 0) {
        setBannerSlides(resolved);
      }
    });

    return () => controller.abort();
  }, [series.seriesId, series.seriesTitle, series.malId, series.author, series.genre, series.cover, liveCovers]);

  useEffect(() => {
    if (bannerPaused || bannerSlides.length <= 1) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % bannerSlides.length);
    }, 4800);
    return () => window.clearInterval(timer);
  }, [bannerPaused, bannerSlides.length]);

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

  if (!activeEdition || !activeItem) {
    return null;
  }

  const meta: SeriesMetadata = METADATA_DICT[series.seriesId] || {
    releaseYear: 2020,
    publicationStatus: 'En emisión',
    totalVolumesLabel: `${series.availableVolumes.length} tomos catalogados`,
    communityScore: 9.0,
    starterGuide: `Comienza por el Tomo #1 en formato ${activeEdition.format} comparando el coste total con envío incluido.`,
  };

  const regionCfg = REGION_MAP[region];
  const { bestOffer, maxDiscountPct, sortedOffers } = getBestOffer(activeItem, region);
  const bestBreakdown = getOfferBreakdown(bestOffer);
  const isSaved = savedIds.includes(activeItem.id);
  const hasAnyStock = sortedOffers.some((offer) => offer.inStock);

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
    `${series.seriesTitle} ${activeItem.volumeLabel} manga`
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
        {/* 0. BANNER SUPERIOR DESLIZANTE (CARRUSEL HERO SIN SPOILERS) */}
        {bannerSlides.length > 0 && (
          <div
            onMouseEnter={() => setBannerPaused(true)}
            onMouseLeave={() => setBannerPaused(false)}
            className="relative h-[230px] overflow-hidden rounded-2xl border border-white/12 bg-[#0B0B14] sm:h-[280px] lg:h-[310px]"
            aria-roledescription="carousel"
            aria-label={`Galería inicial sin spoilers de ${series.seriesTitle}`}
          >
            {(() => {
              const safeIndex = slideIndex % bannerSlides.length;
              const currentSlide = bannerSlides[safeIndex];
              const fbState = slideFallbackState[currentSlide.id] || 'primary';
              const resolvedUrl =
                fbState === 'broken'
                  ? ''
                  : fbState === 'fallback'
                  ? currentSlide.fallbackUrl
                  : currentSlide.imageUrl || currentSlide.fallbackUrl;

              const handleSlideImgError = () => {
                setSlideFallbackState((prev) => {
                  const curr = prev[currentSlide.id] || 'primary';
                  if (
                    curr === 'primary' &&
                    currentSlide.fallbackUrl &&
                    currentSlide.fallbackUrl !== currentSlide.imageUrl
                  ) {
                    return { ...prev, [currentSlide.id]: 'fallback' };
                  }
                  return { ...prev, [currentSlide.id]: 'broken' };
                });
              };

              return (
                <>
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={currentSlide.id}
                      initial={{ opacity: 0, scale: 1.02 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute inset-0"
                    >
                      {resolvedUrl ? (
                        <>
                          {/* Fondo atmosférico desenfocado para adaptar portadas verticales a banner panorámico */}
                          <img
                            src={resolvedUrl}
                            alt=""
                            aria-hidden="true"
                            referrerPolicy="no-referrer"
                            onError={handleSlideImgError}
                            className="h-full w-full scale-110 object-cover opacity-45 blur-xl"
                          />
                          {/* Composición editorial nítida a la derecha en tablet/escritorio */}
                          <div className="pointer-events-none absolute inset-y-4 right-6 hidden items-center gap-3 sm:flex lg:right-14">
                            <div className="relative h-full aspect-[2/3] overflow-hidden rounded-xl border border-white/20 bg-[#141226] shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
                              <img
                                src={resolvedUrl}
                                alt={currentSlide.caption}
                                referrerPolicy="no-referrer"
                                onError={handleSlideImgError}
                                className="h-full w-full object-cover"
                              />
                            </div>
                          </div>
                        </>
                      ) : (
                        <div
                          className="h-full w-full"
                          style={{
                            background: `radial-gradient(circle at 75% 35%, ${activeItem.accentColor}55, #0B0B14 75%)`,
                          }}
                        />
                      )}
                    </motion.div>
                  </AnimatePresence>

                  {/* Degradados oscuros para fundirse orgánicamente y garantizar lectura AA */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0B14]/95 via-[#0B0B14]/80 to-transparent"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#111120] via-[#0B0B14]/35 to-transparent"
                  />

                  {/* Contenido superpuesto del banner */}
                  <div className="relative z-10 flex h-full flex-col justify-between p-5 sm:max-w-[66%] sm:p-7">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md border border-violet-400/45 bg-[#7C3AED]/30 px-2.5 py-1 text-[11px] font-semibold text-violet-100 backdrop-blur-md">
                        {series.genre}
                      </span>
                      <span className="rounded-md border border-white/15 bg-black/45 px-2.5 py-1 text-[11px] font-medium text-gray-200 backdrop-blur-md">
                        {currentSlide.badgeLabel}
                      </span>
                    </div>

                    <div>
                      <p className="text-[11px] font-medium text-violet-300">
                        {currentSlide.caption} · {currentSlide.sourceLabel}
                      </p>
                      <h2 className="font-display mt-1 text-2xl font-extrabold uppercase tracking-tight text-white sm:text-4xl">
                        {series.seriesTitle}
                      </h2>

                      <div className="mt-3.5 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            alertSectionRef.current?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'start',
                            })
                          }
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.5)] transition-colors hover:bg-[#6D28D9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        >
                          <span>Ir a opciones de compra</span>
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Flechas de navegación e indicadores inferiores */}
                  {bannerSlides.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setSlideIndex(
                            (prev) => (prev - 1 + bannerSlides.length) % bannerSlides.length
                          )
                        }
                        aria-label="Imagen anterior del banner"
                        className="absolute left-2.5 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-md transition-colors hover:border-violet-400/60 hover:bg-[#7C3AED]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:left-3"
                      >
                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setSlideIndex((prev) => (prev + 1) % bannerSlides.length)
                        }
                        aria-label="Siguiente imagen del banner"
                        className="absolute right-2.5 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur-md transition-colors hover:border-violet-400/60 hover:bg-[#7C3AED]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:right-3"
                      >
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </button>

                      <div className="absolute bottom-3 right-4 z-20 flex items-center gap-1.5 sm:right-6">
                        {bannerSlides.map((slide, idx) => {
                          const isCurrent = idx === safeIndex;
                          return (
                            <button
                              key={slide.id}
                              type="button"
                              onClick={() => setSlideIndex(idx)}
                              aria-label={`Ver imagen ${idx + 1} de ${bannerSlides.length}`}
                              aria-pressed={isCurrent}
                              className={`h-2 rounded-full transition-all ${
                                isCurrent
                                  ? 'w-6 bg-[#7C3AED] shadow-[0_0_8px_rgba(124,58,237,0.8)]'
                                  : 'w-2 bg-white/35 hover:bg-white/65'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* 1. CABECERA (HERO DEL MANGA) */}
        <div className="grid grid-cols-1 gap-6 border-b border-white/10 pb-7 md:grid-cols-[210px_1fr]">
          {/* Portada destacada + Guardar en Mi Vault */}
          <div className="mx-auto w-48 md:mx-0 md:w-full">
            <MangaCoverArt
              manga={activeItem}
              coverUrl={liveCovers[activeItem.malId]}
              sizes="lg"
              showBadge={false}
              className="border border-white/15 shadow-[0_18px_40px_rgba(0,0,0,0.7)]"
            />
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
                    · {activeItem.volumeLabel}
                  </span>
                </h1>

                <p className="mt-1.5 text-xs text-[#9CA3AF] sm:text-sm">
                  {series.japaneseTitle} · Estreno del manga: {meta.releaseYear} ·{' '}
                  {meta.totalVolumesLabel}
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
                  {activeItem.synopsis}
                </p>
              </div>

              {/* Datos clave en línea: Mangaka, Editorial, Formato, Extensión */}
              <dl className="grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#0B0B14]/75 p-4 sm:grid-cols-4">
                <div>
                  <dt className="text-[11px] uppercase tracking-wider text-[#9CA3AF]">
                    Mangaka (Autor)
                  </dt>
                  <dd className="mt-0.5 text-xs font-bold text-white sm:text-sm">
                    {activeItem.author}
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
                    {activeItem.pages} páginas · {activeItem.volumeLabel}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>

        {/* Selector de Ediciones y Tomos disponibles */}
        <div className="space-y-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-white">
              <Layers className="h-4 w-4 text-violet-400" aria-hidden="true" />
              <span>Elige edición y tomo ({series.editions.length})</span>
            </h2>
            <span className="text-xs text-[#9CA3AF]">
              Precios separados por edición para comparar con exactitud
            </span>
          </div>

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
                      requestedVolume !== null
                        ? ed.items.find((i) => i.volumeNumber === requestedVolume)
                        : undefined;
                    setSelectedVolumeNum((matchVol ?? ed.items[0])?.volumeNumber ?? null);
                  }}
                  className={`min-h-[38px] rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                    active
                      ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white'
                      : 'border-white/10 bg-white/[0.04] text-gray-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span>{ed.editionName}</span>
                  <span className="ml-2 text-[11px] font-normal text-violet-200/80">
                    ({ed.editorial} · {ed.items.length}{' '}
                    {ed.items.length === 1 ? 'tomo' : 'tomos'})
                  </span>
                </button>
              );
            })}
          </div>

          <div>
            <p className="mb-2 text-xs text-[#9CA3AF]">
              {requestedVolume === null
                ? `Tomos verificados en ${activeEdition.editionName}:`
                : requestedVolExistsAnywhere
                ? `Tomos verificados en ${activeEdition.editionName}:`
                : `El Tomo #${requestedVolume} no está verificado en catálogo local. Tomos disponibles:`}
            </p>
            <div
              role="group"
              aria-label={`Tomos de ${activeEdition.editionName}`}
              className="flex flex-wrap gap-2"
            >
              {activeEdition.items.map((item) => {
                const selected = item.id === activeItem.id;
                const { bestOffer: volBest } = getBestOffer(item, region);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSelectedVolumeNum(item.volumeNumber)}
                    className={`flex min-h-[36px] items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                      selected
                        ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                        : 'border-white/10 bg-white/[0.04] text-gray-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <span>{item.volumeLabel}</span>
                    <span className="font-mono-nums text-[11px] opacity-85">
                      · desde {formatPrice(volBest.price, region)}
                    </span>
                  </button>
                );
              })}
            </div>

            {requestedVolume !== null && !requestedVolExistsAnywhere && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100">
                <span>
                  ¿Buscas específicamente el Tomo #{requestedVolume}? Consúltalo en librerías externas.
                </span>
                <button
                  type="button"
                  disabled={missingVolLoading}
                  onClick={() => void handleLookupMissingVolume()}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-300/40 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500/30 disabled:opacity-60"
                >
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {missingVolLoading
                      ? 'Consultando...'
                      : `Buscar Tomo #${requestedVolume} fuera del catálogo`}
                  </span>
                </button>
              </div>
            )}

            {missingVolResult && missingVolResult.results[0] && (
              <div className="mt-3 rounded-xl border border-violet-400/30 bg-[#15132B] p-4 text-xs">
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
              <h2 className="flex items-center gap-2 text-base font-bold text-white sm:text-lg">
                <ShoppingBag className="h-4 w-4 text-violet-400" aria-hidden="true" />
                <span>
                  Dónde comprar {series.seriesTitle} ({activeItem.volumeLabel})
                </span>
              </h2>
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
            {sortedOffers.map((offer, idx) => {
              const breakdown = getOfferBreakdown(offer);
              const isBest = idx === 0 && offer.inStock;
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
                        {activeItem.volumeLabel} Físico · {activeEdition.editionName}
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
                        href={offer.url}
                        target="_blank"
                        rel="sponsored noopener noreferrer"
                        aria-label={`Comprar ahora ${series.seriesTitle} (${activeItem.volumeLabel}) en ${offer.store}`}
                        onClick={() =>
                          onTrackOfferClick(
                            `${series.seriesTitle} (${activeItem.volumeLabel})`,
                            offer.store
                          )
                        }
                        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                          isBest
                            ? 'bg-[#7C3AED] text-white shadow-[0_0_16px_rgba(124,58,237,0.4)] hover:bg-[#6D28D9]'
                            : 'border border-violet-400/35 bg-[#7C3AED]/20 text-white hover:bg-[#7C3AED]/35'
                        }`}
                      >
                        <span>{isBest ? 'Comprar ahora' : 'Ver oferta'}</span>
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
                          href={offer.url}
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
                      coverUrl={liveCovers[relSeries.malId]}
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
                      Desde {formatPrice(relMinPrice, region)}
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
