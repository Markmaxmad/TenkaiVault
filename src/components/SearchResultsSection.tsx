import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Bookmark,
  Check,
  Clock,
  Globe,
  Layers,
  Loader2,
  PencilLine,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  REGIONS,
  formatPrice,
  formatVerifiedDate,
  getBestOffer,
  getOfferBreakdown,
} from '../data/mangas.js';
import { searchMangaCatalog } from '../lib/mangaSearch';
import { searchMangaWithGoogle } from '../services/geminiSearch';
import {
  GroundedMangaResult,
  MangaItem,
  MangaSearchResult,
  RegionCode,
} from '../types/manga';
import { MangaCoverArt } from './MangaCoverArt';

interface SearchResultsSectionProps {
  query: string;
  externalSearchNonce: number;
  region: RegionCode;
  catalog: MangaItem[];
  liveCovers: Record<number, string>;
  savedIds: string[];
  onSelectSeriesTitle: (seriesTitle: string) => void;
  onSelectCatalogManga: (manga: MangaItem) => void;
  onToggleSaveCatalogManga: (manga: MangaItem) => void;
  onToggleSaveExternalManga: (item: GroundedMangaResult) => void;
  onCorrectSearch: () => void;
  onClearSearch: () => void;
  onTrackOfferClick: (mangaTitle: string, store: string) => void;
}

const REGION_MAP = REGIONS as Record<
  RegionCode,
  { code: string; label: string; currency: string; flag: string; storesNote: string }
>;

export function SearchResultsSection({
  query,
  externalSearchNonce,
  region,
  catalog,
  liveCovers,
  savedIds,
  onSelectSeriesTitle,
  onSelectCatalogManga,
  onToggleSaveCatalogManga,
  onToggleSaveExternalManga,
  onCorrectSearch,
  onClearSearch,
  onTrackOfferClick,
}: SearchResultsSectionProps) {
  const outcome = useMemo(() => searchMangaCatalog(query, catalog), [query, catalog]);
  const primaryMatch = outcome.status === 'exact_series' ? outcome.matches[0] : null;
  const primarySeries = primaryMatch?.series ?? null;
  const requestedVolume = outcome.parsed.requestedVolume;

  const [selectedEditionName, setSelectedEditionName] = useState<string>('');
  const [selectedVolumeNum, setSelectedVolumeNum] = useState<number | null>(null);

  // Estado del complemento externo (Google Search / IA) para títulos fuera del catálogo
  const [externalResult, setExternalResult] = useState<MangaSearchResult | null>(null);
  const [externalLoading, setExternalLoading] = useState(false);
  const [externalError, setExternalError] = useState<string | null>(null);

  // Sincroniza edición y tomo seleccionados cuando cambia la serie o la consulta
  useEffect(() => {
    if (!primarySeries) {
      setSelectedEditionName('');
      setSelectedVolumeNum(null);
      return;
    }

    let preferredEdition = primarySeries.editions[0];
    let preferredVolume = preferredEdition?.items[0]?.volumeNumber ?? null;

    if (requestedVolume !== null) {
      const editionWithVol = primarySeries.editions.find((ed) =>
        ed.items.some((item) => item.volumeNumber === requestedVolume)
      );
      if (editionWithVol) {
        preferredEdition = editionWithVol;
        preferredVolume = requestedVolume;
      }
    }

    setSelectedEditionName(preferredEdition?.editionName || '');
    setSelectedVolumeNum(preferredVolume);
  }, [primarySeries, requestedVolume, query]);

  // Limpia complemento externo cuando cambia a una coincidencia local o cambia la consulta
  useEffect(() => {
    setExternalResult(null);
    setExternalError(null);
    setExternalLoading(false);
  }, [query, region]);

  const runExternalSearch = async (targetQuery: string) => {
    const clean = targetQuery.trim();
    if (!clean) return;
    setExternalLoading(true);
    setExternalError(null);
    try {
      const res = await searchMangaWithGoogle(clean, region);
      setExternalResult(res);
    } catch {
      setExternalError(
        'No se pudo completar la consulta externa. Revisa tu conexión o corrige la búsqueda.'
      );
    } finally {
      setExternalLoading(false);
    }
  };

  // Si el usuario envió directamente una búsqueda sin coincidencias en catálogo, lanzamos el complemento externo
  useEffect(() => {
    if (externalSearchNonce > 0 && outcome.status === 'no_match' && query.trim().length >= 2) {
      void runExternalSearch(query);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSearchNonce, outcome.status, query, region]);

  if (outcome.status === 'empty') {
    return null;
  }

  const regionCfg = REGION_MAP[region];

  const activeEdition =
    primarySeries?.editions.find((ed) => ed.editionName === selectedEditionName) ||
    primarySeries?.editions[0] ||
    null;

  const activeItem =
    activeEdition?.items.find((item) => item.volumeNumber === selectedVolumeNum) ||
    activeEdition?.items[0] ||
    null;

  const requestedVolExistsAnywhere =
    requestedVolume !== null && primarySeries
      ? primarySeries.items.some((i) => i.volumeNumber === requestedVolume)
      : true;

  return (
    <section
      id="resultados-busqueda"
      aria-labelledby="search-results-heading"
      className="relative mx-auto max-w-7xl px-4 pb-8 pt-2 sm:px-6 lg:px-8"
    >
      <div className="rounded-2xl border border-violet-400/25 bg-[#121222]/90 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-xl sm:p-6">
        {/* Cabecera de resultados integrados */}
        <div className="flex flex-col gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-violet-300">
              Búsqueda integrada · {regionCfg.flag} {regionCfg.label} ({regionCfg.currency})
            </p>
            <h2
              id="search-results-heading"
              className="font-display mt-1 text-xl font-extrabold uppercase tracking-tight text-white sm:text-2xl"
            >
              Resultados para “{outcome.parsed.rawQuery}”
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onCorrectSearch}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-gray-200 transition-colors hover:border-violet-400/50 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              <PencilLine className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
              <span>Corregir búsqueda</span>
            </button>
            <button
              type="button"
              onClick={onClearSearch}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-gray-400 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cerrar resultados</span>
            </button>
          </div>
        </div>

        {/* Anuncio accesible de estado */}
        <div className="sr-only" aria-live="polite">
          {outcome.status === 'exact_series' && primarySeries
            ? `Mostrando ${primarySeries.seriesTitle} con ${primarySeries.editions.length} ediciones disponibles en ${regionCfg.label}.`
            : outcome.status === 'ambiguous'
            ? `Se encontraron ${outcome.matches.length} series posibles para ${outcome.parsed.rawQuery}.`
            : `Sin coincidencias en el catálogo local para ${outcome.parsed.rawQuery}.`}
        </div>

        {/* 1. COINCIDENCIA DE SERIE PRINCIPAL */}
        {outcome.status === 'exact_series' && primarySeries && activeEdition && activeItem && (
          <div className="mt-5 space-y-5">
            {primaryMatch?.matchedAlias && (
              <div className="flex items-center gap-2 rounded-xl border border-violet-400/25 bg-[#7C3AED]/12 px-3.5 py-2.5 text-xs text-violet-100">
                <Sparkles className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
                <span>
                  Reconocido como alias <strong>“{primaryMatch.matchedAlias}”</strong> → mostrando
                  ediciones oficiales de <strong>{primarySeries.seriesTitle}</strong>.
                </span>
              </div>
            )}

            {/* Selector separado por EDICIONES (nunca mezcla precios de ediciones distintas) */}
            <div className="space-y-3 rounded-xl border border-white/10 bg-[#0B0B14]/70 p-3.5 sm:p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gray-300">
                  <Layers className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                  <span>
                    Ediciones disponibles ({primarySeries.editions.length}) — precios separados por
                    edición
                  </span>
                </span>
                <span className="text-[11px] text-[#9CA3AF]">
                  Editorial principal: {activeEdition.editorial}
                </span>
              </div>

              <div
                role="tablist"
                aria-label={`Ediciones de ${primarySeries.seriesTitle}`}
                className="flex flex-wrap gap-2"
              >
                {primarySeries.editions.map((ed) => {
                  const isActive = ed.editionName === activeEdition.editionName;
                  return (
                    <button
                      key={ed.editionName}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setSelectedEditionName(ed.editionName);
                        const matchVol =
                          requestedVolume !== null
                            ? ed.items.find((i) => i.volumeNumber === requestedVolume)
                            : undefined;
                        setSelectedVolumeNum(
                          (matchVol ?? ed.items[0])?.volumeNumber ?? null
                        );
                      }}
                      className={`min-h-[38px] rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                        isActive
                          ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white shadow-[0_0_16px_rgba(124,58,237,0.3)]'
                          : 'border-white/10 bg-white/5 text-gray-300 hover:border-white/25 hover:text-white'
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

              {/* Selector de TOMOS dentro de la edición elegida */}
              <div className="border-t border-white/10 pt-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-gray-300">
                    {requestedVolume === null
                      ? `Tomos disponibles en ${activeEdition.editionName} (elige el tomo que buscas):`
                      : requestedVolExistsAnywhere
                      ? `Tomos disponibles en ${activeEdition.editionName}:`
                      : `El Tomo #${requestedVolume} no está verificado en el catálogo local. Tomos disponibles:`}
                  </span>
                </div>

                <div
                  role="group"
                  aria-label={`Tomos disponibles de ${activeEdition.editionName}`}
                  className="flex flex-wrap gap-2"
                >
                  {activeEdition.items.map((item) => {
                    const isSelected = item.id === activeItem.id;
                    const { bestOffer } = getBestOffer(item, region);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedVolumeNum(item.volumeNumber)}
                        className={`flex min-h-[36px] items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                          isSelected
                            ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                            : 'border-white/10 bg-white/5 text-gray-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <span>{item.volumeLabel}</span>
                        <span className="font-mono-nums text-[11px] opacity-85">
                          · desde {formatPrice(bestOffer.price, region)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {requestedVolume !== null && !requestedVolExistsAnywhere && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
                    <span>
                      ¿Necesitas específicamente el Tomo #{requestedVolume}? Puedes consultarlo fuera
                      del catálogo verificado.
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void runExternalSearch(`${primarySeries.seriesTitle} vol ${requestedVolume}`)
                      }
                      className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-amber-300/40 bg-amber-500/20 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                    >
                      <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Buscar Tomo #{requestedVolume} en tiendas externas</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Ficha del tomo y edición seleccionados + tabla de ofertas verificadas */}
            {(() => {
              const { bestOffer, maxDiscountPct, sortedOffers } = getBestOffer(activeItem, region);
              const bestBreakdown = getOfferBreakdown(bestOffer);
              const isSaved = savedIds.includes(activeItem.id);

              return (
                <article className="grid grid-cols-1 gap-5 rounded-2xl border border-white/10 bg-[#0B0B14]/85 p-4 sm:p-5 lg:grid-cols-[190px_1fr]">
                  <div className="mx-auto w-40 lg:mx-0 lg:w-full">
                    <MangaCoverArt
                      manga={activeItem}
                      coverUrl={liveCovers[activeItem.malId]}
                      sizes="md"
                      className="border border-white/15 shadow-lg"
                    />
                    <button
                      type="button"
                      onClick={() => onToggleSaveCatalogManga(activeItem)}
                      aria-pressed={isSaved}
                      className={`mt-3 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                        isSaved
                          ? 'border-violet-400/50 bg-[#7C3AED]/25 text-white'
                          : 'border-white/15 bg-white/5 text-gray-200 hover:border-violet-400/50 hover:text-white'
                      }`}
                    >
                      <Bookmark
                        className={`h-3.5 w-3.5 ${isSaved ? 'fill-violet-300 text-violet-300' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{isSaved ? 'Guardado en Mi Vault' : 'Guardar en mi Vault'}</span>
                    </button>
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-violet-300">
                          {activeItem.genre} · {activeItem.subgenre} · {activeItem.editorial}
                        </p>
                        <h3 className="font-display mt-1 text-2xl font-extrabold uppercase tracking-tight text-white">
                          {activeItem.seriesTitle} — {activeItem.volumeLabel}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#9CA3AF]">
                          {activeItem.editionName} · {activeItem.format} · {activeItem.pages} págs. ·
                          Autor: {activeItem.author}
                        </p>
                      </div>

                      <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2 text-right">
                        <span className="block text-[11px] text-emerald-200/80">
                          {bestBreakdown.hasKnownTotal ? 'Mejor total verificado' : 'Menor precio base'}
                        </span>
                        <span className="font-mono-nums text-lg font-extrabold text-emerald-300">
                          {formatPrice(
                            bestBreakdown.hasKnownTotal && bestBreakdown.totalPrice !== null
                              ? bestBreakdown.totalPrice
                              : bestOffer.price,
                            region
                          )}
                        </span>
                        {maxDiscountPct > 0 && (
                          <span className="ml-2 text-xs font-bold text-emerald-300">
                            (-{maxDiscountPct}%)
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="mt-3 text-sm leading-relaxed text-gray-300">
                      {activeItem.synopsis}
                    </p>

                    {/* Encabezado de precisión de precios */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
                      <span className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                        <span>
                          Catálogo verificado el{' '}
                          <strong className="text-gray-200">
                            {formatVerifiedDate(activeItem.verifiedAt)}
                          </strong>{' '}
                          (no es scraping en vivo de tiendas).
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectCatalogManga(activeItem)}
                        className="font-semibold text-violet-300 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded"
                      >
                        Abrir ficha completa
                      </button>
                    </div>

                    {/* Tabla de ofertas ordenadas por costo total */}
                    <div className="mt-2.5 overflow-hidden rounded-xl border border-white/10 bg-[#10101D]">
                      <div className="divide-y divide-white/[0.07]">
                        {sortedOffers.map((offer, idx) => {
                          const breakdown = getOfferBreakdown(offer);
                          const isBest = idx === 0;
                          return (
                            <div
                              key={offer.store}
                              className={`flex flex-col gap-3 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4 ${
                                isBest ? 'bg-[#7C3AED]/12' : ''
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
                                  <span className="text-sm font-semibold text-white">
                                    {offer.store}
                                  </span>
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                      offer.inStock
                                        ? 'bg-emerald-500/15 text-emerald-300'
                                        : 'bg-amber-500/15 text-amber-200'
                                    }`}
                                  >
                                    {offer.inStock ? 'En stock' : 'Consultar stock'}
                                  </span>
                                  <span className="text-[11px] text-gray-400">
                                    · Verif. {formatVerifiedDate(offer.verifiedAt)}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-xs text-[#9CA3AF]">
                                  {offer.shipping}
                                  {breakdown.shippingCost !== null && breakdown.shippingCost > 0
                                    ? ` · Envío: ${formatPrice(breakdown.shippingCost, region)}`
                                    : breakdown.shippingCost === 0
                                    ? ' · Envío incluido'
                                    : ' · Coste de envío no confirmado hasta carrito'}
                                </p>
                              </div>

                              <div className="flex items-center justify-between gap-3 sm:justify-end">
                                <div className="text-left sm:text-right">
                                  <div className="flex items-baseline gap-2 sm:justify-end">
                                    {offer.originalPrice && offer.originalPrice > offer.price && (
                                      <span className="font-mono-nums text-xs text-gray-500 line-through">
                                        {formatPrice(offer.originalPrice, region)}
                                      </span>
                                    )}
                                    <span className="font-mono-nums text-sm font-bold text-white">
                                      Producto: {formatPrice(breakdown.productPrice, region)}
                                    </span>
                                  </div>
                                  <p
                                    className={`font-mono-nums text-[11px] ${
                                      breakdown.hasKnownTotal
                                        ? 'font-semibold text-emerald-300'
                                        : 'text-amber-200/90'
                                    }`}
                                  >
                                    {breakdown.hasKnownTotal && breakdown.totalPrice !== null
                                      ? `Total estimado con envío: ${formatPrice(
                                          breakdown.totalPrice,
                                          region
                                        )}`
                                      : 'Envío aparte (coste final en tienda)'}
                                  </p>
                                </div>

                                <a
                                  href={offer.url}
                                  target="_blank"
                                  rel="sponsored noopener noreferrer"
                                  aria-label={`Comprar ${activeItem.seriesTitle} ${activeItem.editionName} ${activeItem.volumeLabel} en ${offer.store}`}
                                  onClick={() =>
                                    onTrackOfferClick(
                                      `${activeItem.seriesTitle} (${activeItem.volumeLabel})`,
                                      offer.store
                                    )
                                  }
                                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                                    isBest
                                      ? 'bg-[#7C3AED] text-white shadow-[0_0_16px_rgba(124,58,237,0.4)] hover:bg-[#6D28D9]'
                                      : 'border border-white/15 bg-white/5 text-white hover:border-violet-400/50'
                                  }`}
                                >
                                  <span>Ver oferta</span>
                                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                                </a>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })()}
          </div>
        )}

        {/* 2. CONSULTA AMBIGUA — MOSTRAR OPCIONES PARA ELEGIR */}
        {outcome.status === 'ambiguous' && (
          <div className="mt-5 space-y-4">
            <p className="text-sm text-gray-300">
              Encontramos varias series posibles para{' '}
              <strong className="text-white">“{outcome.parsed.rawQuery}”</strong>. Elige una para
              ver sus ediciones y precios separados por tomo:
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {outcome.matches.slice(0, 6).map(({ series }) => {
                const coverSrc = liveCovers[series.malId] || series.cover;
                return (
                  <button
                    key={series.seriesId}
                    type="button"
                    onClick={() => onSelectSeriesTitle(series.seriesTitle)}
                    className="flex items-center gap-3.5 rounded-xl border border-white/10 bg-[#0B0B14]/80 p-3 text-left transition-all hover:border-violet-400/50 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
                  >
                    {coverSrc ? (
                      <img
                        src={coverSrc}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-16 w-12 shrink-0 rounded-lg border border-white/10 object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#1B1333] text-[10px] font-bold text-violet-300">
                        MANGA
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-bold text-white">
                        {series.seriesTitle}
                      </h3>
                      <p className="truncate text-xs text-[#9CA3AF]">
                        {series.genre} · {series.subgenre} · {series.author}
                      </p>
                      <p className="mt-1 text-[11px] font-semibold text-violet-300">
                        {series.editions.length}{' '}
                        {series.editions.length === 1 ? 'edición' : 'ediciones'} ·{' '}
                        {series.availableVolumes.length}{' '}
                        {series.availableVolumes.length === 1 ? 'tomo' : 'tomos'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. SIN RESULTADOS EN CATÁLOGO LOCAL */}
        {outcome.status === 'no_match' && !externalLoading && !externalResult && !externalError && (
          <div className="mt-5 flex flex-col items-start justify-between gap-4 rounded-xl border border-white/10 bg-[#0B0B14]/80 p-5 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-base font-bold text-white">
                No encontramos “{outcome.parsed.rawQuery}” en el catálogo local
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">
                Prueba escribiendo solo el nombre de la serie (por ejemplo: Naruto, Haikyu, Blue Lock
                o Slam Dunk) o consulta fuentes externas como complemento.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onCorrectSearch}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white hover:border-violet-400/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Corregir búsqueda</span>
              </button>
              <button
                type="button"
                onClick={() => void runExternalSearch(outcome.parsed.rawQuery)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_16px_rgba(124,58,237,0.4)] hover:bg-[#6D28D9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Buscar en fuentes externas</span>
              </button>
            </div>
          </div>
        )}

        {/* COMPLEMENTO EXTERNO (GOOGLE SEARCH / IA) */}
        {(externalLoading || externalError || externalResult) && (
          <div className="mt-5 space-y-4 border-t border-white/10 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300">
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Complemento externo (Google Search / IA) — fuera del catálogo local</span>
              </span>
              {externalResult?.isDemoMode && (
                <span className="rounded-md border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-200">
                  Precios no verificados — consultar en librería
                </span>
              )}
            </div>

            {externalLoading && (
              <div
                role="status"
                className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0B0B14]/75 p-5 text-sm text-gray-300"
              >
                <Loader2 className="h-5 w-5 animate-spin text-violet-400" aria-hidden="true" />
                <span>Consultando información externa y librerías en {regionCfg.label}...</span>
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
                  const isSaved = savedIds.includes(item.id);
                  const coverSrc = item.coverUrl || item.fallbackCoverUrl;
                  return (
                    <article
                      key={item.id}
                      className="grid grid-cols-1 gap-4 rounded-2xl border border-white/10 bg-[#0B0B14]/85 p-4 lg:grid-cols-[150px_1fr]"
                    >
                      <div className="mx-auto w-32 lg:mx-0 lg:w-full">
                        {coverSrc ? (
                          <img
                            src={coverSrc}
                            alt={`Portada de ${item.seriesTitle}`}
                            referrerPolicy="no-referrer"
                            className="aspect-[2/3] w-full rounded-xl border border-white/15 object-cover shadow-md"
                          />
                        ) : (
                          <div className="flex aspect-[2/3] w-full items-center justify-center rounded-xl border border-white/15 bg-[#1B1333] p-3 text-center text-xs font-bold text-violet-200">
                            {item.seriesTitle}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => onToggleSaveExternalManga(item)}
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
                      </div>

                      <div className="min-w-0">
                        <p className="text-xs font-medium text-violet-300">
                          {item.genre} · {item.editorialEs}
                        </p>
                        <h4 className="font-display mt-0.5 text-xl font-extrabold uppercase text-white">
                          {item.seriesTitle} — {item.volumeLabel}
                        </h4>
                        <p className="mt-1 text-xs text-[#9CA3AF]">
                          {item.editionType} · {item.totalVolumes} · Autor: {item.author}
                        </p>
                        <p className="mt-2.5 text-sm leading-relaxed text-gray-300">
                          {item.synopsis}
                        </p>

                        <div className="mt-3 divide-y divide-white/[0.07] overflow-hidden rounded-xl border border-white/10 bg-[#10101D]">
                          {item.stores.map((offer) => (
                            <div
                              key={offer.store}
                              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-semibold text-white">
                                    {offer.store}
                                  </span>
                                  {!offer.priceVerified && (
                                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                                      No verificado
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[#9CA3AF]">
                                  {offer.shipping} ·{' '}
                                  {offer.inStock === true
                                    ? 'En stock'
                                    : offer.inStock === false
                                    ? 'Sin stock'
                                    : 'Disponibilidad por confirmar'}
                                </p>
                              </div>

                              <div className="flex items-center gap-3">
                                <span className="font-mono-nums text-xs font-semibold text-gray-200">
                                  {offer.priceText}
                                </span>
                                <a
                                  href={offer.buyUrl}
                                  target="_blank"
                                  rel="sponsored noopener noreferrer"
                                  aria-label={`Consultar ${item.seriesTitle} en ${offer.store}`}
                                  onClick={() => onTrackOfferClick(item.seriesTitle, offer.store)}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white hover:border-violet-400/50"
                                >
                                  <span>Consultar</span>
                                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                                </a>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
