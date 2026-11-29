import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  RotateCcw,
  Sparkles,
  Tag,
} from 'lucide-react';
import {
  CATALOG_VERIFIED_AT,
  REGIONS,
  formatPrice,
  formatVerifiedDate,
  getBestOffer,
  getBudgetPresetLabels,
  getOfferBreakdown,
} from '../data/mangas.js';
import { BudgetFilter, Editorial, FormatFilter, Genre, MangaItem, RegionCode } from '../types/manga';
import { MangaCoverArt } from './MangaCoverArt';

export type SortOption = 'discount' | 'popularity' | 'price';

interface ComparatorSectionProps {
  mangas: MangaItem[];
  liveCovers: Record<number, string>;
  region: RegionCode;
  genreFilter: 'Todos' | Genre;
  onGenreChange: (genre: 'Todos' | Genre) => void;
  editorialFilter: 'Todas' | Editorial;
  onEditorialChange: (editorial: 'Todas' | Editorial) => void;
  formatFilter: FormatFilter;
  onFormatChange: (format: FormatFilter) => void;
  budgetFilter: BudgetFilter;
  onBudgetChange: (budget: BudgetFilter) => void;
  onlyDeals: boolean;
  onOnlyDealsChange: (val: boolean) => void;
  sortBy: SortOption;
  onSortChange: (sort: SortOption) => void;
  searchQuery: string;
  onResetFilters: () => void;
  onSelectManga: (manga: MangaItem) => void;
  savedIds: string[];
  onToggleSave: (manga: MangaItem) => void;
  onTrackOfferClick: (mangaTitle: string, store: string) => void;
  userId?: string | null;
  onOpenAuth?: (mode: 'login' | 'register') => void;
}

const GENRES: ('Todos' | Genre)[] = [
  'Todos',
  'Deportes',
  'Shonen',
  'Comedia romántica',
  'Seinen',
];
const EDITORIALS: ('Todas' | Editorial)[] = ['Todas', 'Panini', 'Ivrea', 'Norma', 'Planeta'];
const FORMAT_FILTERS: FormatFilter[] = [
  'Todos',
  'Tomo individual',
  'Pack inicio',
  'Box Set',
  'Edición coleccionista',
];

export function ComparatorSection({
  mangas,
  liveCovers,
  region,
  genreFilter,
  onGenreChange,
  editorialFilter,
  onEditorialChange,
  formatFilter,
  onFormatChange,
  budgetFilter,
  onBudgetChange,
  onlyDeals,
  onOnlyDealsChange,
  sortBy,
  onSortChange,
  searchQuery,
  onResetFilters,
  onSelectManga,
  savedIds,
  onToggleSave,
  onTrackOfferClick,
  userId = null,
  onOpenAuth,
}: ComparatorSectionProps) {
  const [showAllMangas, setShowAllMangas] = useState(false);

  useEffect(() => {
    setShowAllMangas(false);
  }, [genreFilter, editorialFilter, formatFilter, budgetFilter, onlyDeals, sortBy, searchQuery]);

  const displayedMangas = showAllMangas ? mangas : mangas.slice(0, 3);
  const hasMore = mangas.length > 3;

  const regionConfig = REGIONS[region];
  const budgetPresets = getBudgetPresetLabels(region);
  const hasActiveFilters =
    genreFilter !== 'Todos' ||
    editorialFilter !== 'Todas' ||
    formatFilter !== 'Todos' ||
    budgetFilter !== 'all' ||
    onlyDeals ||
    searchQuery.trim() !== '';

  return (
    <section
      id="comparativas"
      className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8 lg:py-16"
    >
      {/* Encabezado */}
      <div className="mb-6 flex flex-col gap-4 md:mb-8 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-violet-400">
            Comparador en vivo · {regionConfig.flag} {regionConfig.label}
          </p>
          <h2 className="font-display mt-1.5 text-2xl font-extrabold uppercase tracking-tight text-white sm:text-4xl">
            Compara precios en tiendas oficiales
          </h2>
          <p className="mt-1.5 text-xs text-[#9CA3AF] sm:text-sm">
            {regionConfig.storesNote}. Catálogo verificado el{' '}
            <span className="font-medium text-gray-200">
              {formatVerifiedDate(CATALOG_VERIFIED_AT)}
            </span>
            . Mostrando{' '}
            <span className="font-mono-nums font-semibold text-white">{mangas.length}</span>{' '}
            {mangas.length === 1 ? 'edición disponible' : 'ediciones disponibles'}.
          </p>
        </div>

        {/* Ordenamiento y filtro rápido de ofertas */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onOnlyDealsChange(!onlyDeals)}
            aria-pressed={onlyDeals}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
              onlyDeals
                ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white shadow-[0_0_16px_rgba(124,58,237,0.35)]'
                : 'border-white/10 bg-white/5 text-gray-300 hover:border-white/25 hover:text-white'
            }`}
          >
            <Tag className="h-3.5 w-3.5 text-violet-300" />
            <span>Ofertas ≥18%</span>
          </button>

          <label className="flex min-h-[40px] flex-1 items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-gray-300 sm:flex-initial">
            <span className="text-[#9CA3AF] whitespace-nowrap">Ordenar:</span>
            <select
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as SortOption)}
              aria-label="Ordenar comparativas"
              className="bg-transparent font-semibold text-white focus:outline-none cursor-pointer"
            >
              <option value="discount" className="bg-[#121222] text-white">
                Mayor descuento
              </option>
              <option value="popularity" className="bg-[#121222] text-white">
                Popularidad
              </option>
              <option value="price" className="bg-[#121222] text-white">
                Menor precio
              </option>
            </select>
          </label>
        </div>
      </div>

      {/* Barra de Filtros Animados */}
      <div className="mb-7 space-y-3 rounded-2xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-md sm:mb-8 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#9CA3AF] whitespace-nowrap">Género:</span>
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#0B0B14]/70 p-1">
                {GENRES.map((genre) => {
                  const active = genreFilter === genre;
                  return (
                    <button
                      key={genre}
                      type="button"
                      onClick={() => onGenreChange(genre)}
                      className={`min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#7C3AED] text-white shadow-sm'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {genre}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#9CA3AF] whitespace-nowrap">Editorial:</span>
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#0B0B14]/70 p-1">
                {EDITORIALS.map((ed) => {
                  const active = editorialFilter === ed;
                  return (
                    <button
                      key={ed}
                      type="button"
                      onClick={() => onEditorialChange(ed)}
                      className={`min-h-[34px] rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 sm:px-3 ${
                        active
                          ? 'bg-white/15 text-white'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {ed}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="flex min-h-[38px] items-center justify-center gap-1.5 self-start rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:border-violet-400/40 hover:text-white lg:self-auto whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Limpiar filtros</span>
            </button>
          )}
        </div>

        {/* Fila inferior: Formato / Edición y Presupuesto */}
        <div className="flex flex-col gap-3 border-t border-white/10 pt-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#9CA3AF] whitespace-nowrap">Formato:</span>
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#0B0B14]/70 p-1">
              {FORMAT_FILTERS.map((fmt) => {
                const active = formatFilter === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onFormatChange(fmt)}
                    className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#7C3AED]/85 text-white shadow-sm'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    {fmt}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#9CA3AF] whitespace-nowrap">
              Presupuesto:
            </span>
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#0B0B14]/70 p-1">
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
                    onClick={() => onBudgetChange(opt.id)}
                    className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                        : 'text-[#9CA3AF] hover:text-white'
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

      {/* Cuadrícula Animada */}
      {mangas.length === 0 ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/5 px-6 py-14 text-center backdrop-blur-md sm:py-16"
        >
          <Sparkles className="mb-3 h-8 w-8 text-violet-400" />
          <h3 className="text-lg font-bold text-white">No encontramos mangas con esos filtros</h3>
          <p className="mt-1 max-w-md text-sm text-[#9CA3AF]">
            Prueba cambiando la editorial, desactivando el filtro de ofertas o limpiando tu búsqueda
            actual.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-5 min-h-[42px] rounded-full bg-[#7C3AED] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#6D28D9]"
          >
            Ver todo el catálogo
          </button>
        </motion.div>
      ) : (
        <>
          <motion.div layout className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 xl:grid-cols-3">
            <AnimatePresence mode="popLayout">
              {displayedMangas.map((manga) => {
                const { bestOffer, maxDiscountPct, sortedOffers } = getBestOffer(manga, region);
                const bestBreakdown = getOfferBreakdown(bestOffer);
                const isSaved = savedIds.includes(manga.id);

                return (
                  <motion.article
                    layout
                    key={manga.id}
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                    className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-md transition-colors duration-200 hover:border-violet-400/35 hover:bg-white/[0.07] hover:shadow-[0_18px_40px_rgba(11,11,20,0.75)] sm:p-5"
                  >
                    <div>
                      <div className="flex gap-3.5 sm:gap-4">
                        <button
                          type="button"
                          onClick={() => onSelectManga(manga)}
                          className="w-20 shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded-xl sm:w-28"
                        >
                          <MangaCoverArt
                            manga={manga}
                            coverUrl={liveCovers[manga.malId]}
                            showBadge={false}
                            showTitleOverlay={false}
                            className="border border-white/10 shadow-md"
                          />
                        </button>

                        <div className="flex min-w-0 flex-1 flex-col justify-between">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onSelectManga(manga)}
                                className="min-w-0 text-left focus-visible:outline-none focus-visible:underline"
                              >
                                <h3 className="font-display truncate text-lg font-extrabold uppercase leading-tight tracking-wide text-white transition-colors group-hover:text-violet-200 sm:text-xl">
                                  {manga.title}
                                </h3>
                              </button>

                              <button
                                type="button"
                                onClick={() => onToggleSave(manga)}
                                title="Guardar en mi Vault"
                                aria-label={
                                  isSaved
                                    ? `Quitar ${manga.title} de Mi Vault`
                                    : `Guardar ${manga.title} en Mi Vault`
                                }
                                aria-pressed={isSaved}
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                                  isSaved
                                    ? 'border-violet-400/50 bg-[#7C3AED]/25 text-violet-300'
                                    : 'border-white/10 bg-white/5 text-gray-400 hover:border-violet-400/40 hover:text-white'
                                }`}
                              >
                                <Bookmark
                                  className={`h-4 w-4 ${isSaved ? 'fill-violet-300' : ''}`}
                                />
                              </button>
                            </div>

                            <p className="mt-1 truncate text-xs text-[#9CA3AF]">
                              <span>{manga.genre}</span>
                              <span aria-hidden="true" className="mx-1.5 text-white/30">
                                ·
                              </span>
                              <span>{manga.editorial}</span>
                              <span aria-hidden="true" className="mx-1.5 text-white/30">
                                ·
                              </span>
                              <span>{manga.volumeLabel}</span>
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-violet-200/80">
                              {manga.editionName}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-gray-400">{manga.author}</p>
                          </div>

                          <div className="mt-3 flex items-baseline justify-between gap-2 border-t border-white/10 pt-2.5">
                            <div>
                              <span className="block text-[11px] text-[#9CA3AF]">
                                {bestBreakdown.hasKnownTotal
                                  ? 'Mejor total conocido'
                                  : 'Desde (producto)'}
                              </span>
                              <span className="font-mono-nums text-base font-bold text-white sm:text-lg">
                                {formatPrice(
                                  bestBreakdown.hasKnownTotal && bestBreakdown.totalPrice !== null
                                    ? bestBreakdown.totalPrice
                                    : bestOffer.price,
                                  region
                                )}
                              </span>
                            </div>
                            {maxDiscountPct > 0 && (
                              <span className="font-mono-nums rounded-md border border-emerald-400/25 bg-emerald-500/15 px-2 py-1 text-[11px] font-bold text-emerald-300 whitespace-nowrap sm:text-xs">
                                Ahorra {maxDiscountPct}%
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Mini-tabla comparativa de tiendas oficiales */}
                      <div className="mt-4 overflow-hidden rounded-xl border border-white/10 bg-[#0B0B14]/75">
                        <div className="divide-y divide-white/[0.07]">
                          {sortedOffers.map((offer, index) => {
                            const isBest = index === 0;
                            const breakdown = getOfferBreakdown(offer);
                            return (
                              <div
                                key={offer.store}
                                className={`flex items-center justify-between gap-2 px-3 py-2.5 ${
                                  isBest ? 'bg-[#7C3AED]/12' : ''
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    {isBest && (
                                      <Check
                                        aria-hidden="true"
                                        className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                                      />
                                    )}
                                    <span
                                      className={`truncate text-xs font-semibold ${
                                        isBest ? 'text-white' : 'text-gray-300'
                                      }`}
                                    >
                                      {offer.store}
                                    </span>
                                  </div>
                                  <p className="truncate text-[11px] text-[#9CA3AF]">
                                    {offer.shipping} · Verif. {formatVerifiedDate(offer.verifiedAt)}
                                  </p>
                                </div>

                                <div className="flex items-center gap-2 shrink-0 sm:gap-2.5">
                                  <div className="text-right">
                                    {offer.originalPrice && offer.originalPrice > offer.price && (
                                      <span className="font-mono-nums block text-[10px] text-gray-500 line-through">
                                        {formatPrice(offer.originalPrice, region)}
                                      </span>
                                    )}
                                    <span
                                      className={`font-mono-nums block text-xs font-bold ${
                                        isBest ? 'text-emerald-300' : 'text-gray-200'
                                      }`}
                                    >
                                      {formatPrice(breakdown.productPrice, region)}
                                    </span>
                                    <span className="font-mono-nums block text-[10px] text-[#9CA3AF]">
                                      {breakdown.hasKnownTotal && breakdown.totalPrice !== null
                                        ? `Total: ${formatPrice(breakdown.totalPrice, region)}`
                                        : 'Envío aparte'}
                                    </span>
                                  </div>

                                  <a
                                    href={offer.url}
                                    target="_blank"
                                    rel="sponsored noopener noreferrer"
                                    aria-label={`Comprar ${manga.title} (${manga.editionName}, ${manga.volumeLabel}) en ${offer.store}`}
                                    onClick={() => onTrackOfferClick(manga.title, offer.store)}
                                    className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
                                      isBest
                                        ? 'bg-[#7C3AED] text-white shadow-[0_0_14px_rgba(124,58,237,0.4)] hover:bg-[#6D28D9]'
                                        : 'border border-white/10 bg-white/5 text-gray-200 hover:border-violet-400/40 hover:text-white'
                                    }`}
                                  >
                                    <span>Ver oferta</span>
                                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                                  </a>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Acciones inferiores de tarjeta */}
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectManga(manga)}
                        className="min-h-[36px] flex-1 rounded-lg py-1.5 text-center text-xs font-medium text-[#9CA3AF] transition-colors hover:bg-white/5 hover:text-white"
                      >
                        Ver ficha completa
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleSave(manga)}
                        className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          isSaved
                            ? 'bg-[#7C3AED]/20 text-violet-200'
                            : 'text-violet-300 hover:bg-white/5 hover:text-white'
                        }`}
                      >
                        {isSaved ? 'En mi Vault' : 'Guardar en mi Vault'}
                      </button>
                    </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </motion.div>

          {hasMore && !showAllMangas && (
            <div className="mt-8 text-center">
              <button
                type="button"
                onClick={() => {
                  if (!userId) {
                    if (onOpenAuth) onOpenAuth('login');
                  } else {
                    setShowAllMangas(true);
                  }
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-[0_0_20px_rgba(124,58,237,0.4)] transition-all hover:from-violet-500 hover:to-indigo-500 hover:shadow-[0_0_25px_rgba(124,58,237,0.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              >
                <span>Ver más mangas ({mangas.length - 3} más disponibles)</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </button>
              {!userId && (
                <p className="mt-2 text-xs text-gray-400">
                  Inicia sesión para ver todos los resultados del catálogo completo.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
