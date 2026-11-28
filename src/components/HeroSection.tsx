import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  BookOpen,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { formatPrice, getBestOffer } from '../data/mangas.js';
import { searchMangaCatalog } from '../lib/mangaSearch';
import { MangaItem, RegionCode } from '../types/manga';
import { MangaCoverArt } from './MangaCoverArt';

interface HeroSectionProps {
  mangas: MangaItem[];
  liveCovers: Record<number, string>;
  region: RegionCode;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSubmitSearch: (queryText: string) => void;
  onSelectSuggestion: (seriesTitle: string) => void;
  onClearSearch: () => void;
  onSelectManga: (manga: MangaItem) => void;
  onQuickFilter: (action: 'deportes' | 'shonen' | 'ofertas' | 'filtro' | 'guias') => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
}

const SAMPLE_PROMPTS = ['Naruto', 'Haikyu', 'Blue Lock', 'Slam Dunk'];

export function HeroSection({
  mangas,
  liveCovers,
  region,
  searchQuery,
  onSearchChange,
  onSubmitSearch,
  onSelectSuggestion,
  onClearSearch,
  onSelectManga,
  onQuickFilter,
  searchInputRef: externalInputRef,
}: HeroSectionProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const internalRef = useRef<HTMLInputElement>(null);
  const inputRef = externalInputRef ?? internalRef;
  const containerRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const catalogSearch = useMemo(
    () => searchMangaCatalog(searchQuery, mangas),
    [searchQuery, mangas]
  );

  const suggestions = catalogSearch.suggestions;
  const showExternalRow =
    searchQuery.trim().length >= 2 && suggestions.length === 0;
  const totalOptions = suggestions.length + (showExternalRow ? 1 : 0);

  useEffect(() => {
    setActiveIndex(-1);
  }, [searchQuery]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const rowOneItems = useMemo(
    () =>
      [
        mangas[0],
        mangas[3],
        mangas[5],
        mangas[7],
        mangas[10],
        mangas[12],
        mangas[14],
        mangas[15],
      ].filter(Boolean),
    [mangas]
  );

  const rowTwoItems = useMemo(
    () =>
      [
        mangas[1],
        mangas[6],
        mangas[9],
        mangas[11],
        mangas[13],
        mangas[4],
        mangas[16],
        mangas[2],
      ].filter(Boolean),
    [mangas]
  );

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = searchQuery.trim();
    if (!clean) return;

    if (activeIndex >= 0 && activeIndex < suggestions.length) {
      const picked = suggestions[activeIndex];
      setDropdownOpen(false);
      onSelectSuggestion(picked.seriesTitle);
      return;
    }

    setDropdownOpen(false);
    onSubmitSearch(clean);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setDropdownOpen(false);
      setActiveIndex(-1);
      return;
    }

    if (!dropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      if (totalOptions > 0) setDropdownOpen(true);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalOptions > 0) {
        setActiveIndex((prev) => (prev + 1) % totalOptions);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalOptions > 0) {
        setActiveIndex((prev) => (prev <= 0 ? totalOptions - 1 : prev - 1));
      }
    }
  };

  const activeDescendantId =
    dropdownOpen && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;

  return (
    <section
      id="inicio"
      className="relative overflow-x-clip pt-4 pb-12 sm:pt-8 sm:pb-16"
    >
      {/* Resplandores radiales púrpura/violeta (#7C3AED y #4C1D95) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-14 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(124,58,237,0.30)_0%,rgba(76,29,149,0.16)_45%,transparent_75%)] blur-3xl sm:h-[540px] sm:w-[980px]"
      />

      {/* Doble carrusel horizontal infinito */}
      <div className="relative mx-auto max-w-[1600px]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-[#0B0B14] to-transparent sm:w-20 lg:w-28"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-[#0B0B14] to-transparent sm:w-20 lg:w-28"
        />

        <div className="marquee-container space-y-3 py-1 sm:space-y-3.5">
          <div className="overflow-hidden">
            <div className="animate-marquee-left gap-3 sm:gap-4">
              {[...rowOneItems, ...rowOneItems].map((manga, idx) => {
                const { bestOffer } = getBestOffer(manga, region);
                return (
                  <button
                    key={`r1-${manga.id}-${idx}`}
                    type="button"
                    onClick={() => onSelectManga(manga)}
                    className="group relative w-[108px] shrink-0 text-left transition-transform duration-200 hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded-xl sm:w-[134px] md:w-[152px]"
                  >
                    <MangaCoverArt
                      manga={manga}
                      coverUrl={liveCovers[manga.malId]}
                      sizes="sm"
                      className="border border-white/10 shadow-[0_12px_28px_rgba(0,0,0,0.65)] group-hover:border-violet-400/50"
                    />
                    <span className="sr-only">
                      Ver comparativa de {manga.title} ({manga.volumeLabel}) desde{' '}
                      {formatPrice(bestOffer.price, region)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative overflow-hidden">
            <div className="animate-marquee-right gap-3 sm:gap-4">
              {[...rowTwoItems, ...rowTwoItems].map((manga, idx) => (
                <button
                  key={`r2-${manga.id}-${idx}`}
                  type="button"
                  onClick={() => onSelectManga(manga)}
                  className="group relative w-[108px] shrink-0 text-left transition-transform duration-200 hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded-xl sm:w-[134px] md:w-[152px]"
                >
                  <MangaCoverArt
                    manga={manga}
                    coverUrl={liveCovers[manga.malId]}
                    sizes="sm"
                    className="border border-white/10 opacity-85 transition-opacity group-hover:opacity-100 group-hover:border-violet-400/50 shadow-[0_12px_28px_rgba(0,0,0,0.65)]"
                  />
                </button>
              ))}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#0B0B14] via-[#0B0B14]/75 to-transparent sm:h-24"
            />
          </div>
        </div>

        {/* Píldoras flotantes cristalinas */}
        <div className="relative z-20 -mt-7 mb-5 flex flex-wrap items-center justify-center gap-2.5 px-4 sm:-mt-10 sm:mb-6 sm:gap-8 md:gap-14">
          <button
            type="button"
            onClick={() => onQuickFilter('deportes')}
            className="flex min-h-[38px] items-center gap-2 rounded-full border border-white/15 bg-[#121222]/85 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/25 whitespace-nowrap shrink-0 sm:px-4 sm:py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            <span aria-hidden="true">⚽</span>
            <span>Deportes</span>
          </button>

          <button
            type="button"
            onClick={() => onQuickFilter('ofertas')}
            className="flex min-h-[38px] items-center gap-2 rounded-full border border-violet-400/30 bg-[#1B1333]/90 px-3.5 py-1.5 text-xs font-medium text-white shadow-[0_0_20px_rgba(124,58,237,0.3)] backdrop-blur-md transition-all duration-200 hover:border-violet-300/60 hover:bg-[#7C3AED]/35 whitespace-nowrap shrink-0 sm:px-4 sm:py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            <span aria-hidden="true">🔥</span>
            <span>Mejor Precio</span>
          </button>

          <button
            type="button"
            onClick={() => onQuickFilter('filtro')}
            className="flex min-h-[38px] items-center gap-2 rounded-full border border-white/15 bg-[#121222]/85 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/25 whitespace-nowrap shrink-0 sm:px-4 sm:py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
            <span>Filtro</span>
          </button>
        </div>
      </div>

      {/* Titular principal animado */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-30 mx-auto max-w-5xl px-4 text-center sm:px-6"
      >
        <h1 className="font-display mx-auto max-w-4xl text-balance text-[clamp(2rem,6vw,4.35rem)] font-extrabold uppercase leading-[0.98] tracking-tight text-white">
          TU PRÓXIMO MANGA DE DEPORTES Y SHONEN, AL MEJOR PRECIO.
        </h1>

        <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-[#9CA3AF] sm:mt-5 sm:text-lg">
          Encuentra tus historias favoritas, compara precios de tiendas de confianza y descubre las
          mejores ofertas sin pagar de más.
        </p>

        {/* Botones rápidos y Buscador integrado sin necesidad de cuenta */}
        <div className="mx-auto mt-6 flex max-w-4xl flex-col items-center gap-4 sm:mt-8">
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onQuickFilter('deportes')}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 sm:px-4 sm:py-2.5 sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              <span aria-hidden="true">⚽</span>
              <span>Deportes</span>
            </button>

            <button
              type="button"
              onClick={() => onQuickFilter('shonen')}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 sm:px-4 sm:py-2.5 sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              <span aria-hidden="true">🔥</span>
              <span>Shonen</span>
            </button>

            <button
              type="button"
              onClick={() => onQuickFilter('guias')}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 sm:px-4 sm:py-2.5 sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              <span aria-hidden="true">📚</span>
              <span>Guías de Compra</span>
            </button>
          </div>

          {/* Buscador accesible con autocompletado integrado */}
          <div ref={containerRef} className="relative w-full max-w-2xl text-left">
            <form onSubmit={handleFormSubmit} role="search" aria-label="Buscar manga por nombre">
              <label htmlFor="tenkai-main-search" className="sr-only">
                Buscar serie o tomo de manga (ej. Naruto, Haikyu, Blue Lock, Slam Dunk)
              </label>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-300"
                />

                <input
                  id="tenkai-main-search"
                  ref={inputRef}
                  type="search"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={dropdownOpen && totalOptions > 0}
                  aria-controls={listboxId}
                  aria-activedescendant={activeDescendantId}
                  value={searchQuery}
                  onFocus={() => {
                    if (searchQuery.trim().length >= 1) setDropdownOpen(true);
                  }}
                  onChange={(e) => {
                    const val = e.target.value;
                    onSearchChange(val);
                    setDropdownOpen(val.trim().length >= 1);
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder="Escribe el nombre de un manga (ej. Naruto, Haikyu, Blue Lock, Slam Dunk)..."
                  className="min-h-[52px] w-full rounded-full border border-violet-400/35 bg-white/[0.06] py-3 pl-11 pr-36 text-sm text-white placeholder-[#9CA3AF] backdrop-blur-md transition-all focus:border-[#7C3AED] focus:bg-[#131326] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/50 sm:pr-40"
                />

                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearSearch();
                      setDropdownOpen(false);
                      inputRef.current?.focus();
                    }}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-28 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-gray-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:right-32"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="submit"
                  className="absolute right-1.5 top-1/2 flex min-h-[40px] -translate-y-1/2 items-center gap-1.5 rounded-full bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_16px_rgba(124,58,237,0.45)] transition-all hover:bg-[#6D28D9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white whitespace-nowrap sm:px-5"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Buscar</span>
                </button>
              </div>
            </form>

            {/* Región viva accesible para lectores de pantalla */}
            <p className="sr-only" aria-live="polite">
              {searchQuery.trim().length >= 1
                ? suggestions.length > 0
                  ? `${suggestions.length} serie(s) coinciden con ${searchQuery}. Usa las flechas para elegir.`
                  : `Sin coincidencias directas en el catálogo para ${searchQuery}.`
                : ''}
            </p>

            {/* Lista desplegable de sugerencias en tiempo real */}
            {dropdownOpen && totalOptions > 0 && (
              <ul
                id={listboxId}
                role="listbox"
                aria-label="Sugerencias de series de manga"
                className="absolute left-0 right-0 z-50 mt-2 max-h-80 overflow-y-auto rounded-2xl border border-white/15 bg-[#121224]/98 p-1.5 shadow-[0_24px_56px_rgba(0,0,0,0.85)] backdrop-blur-xl"
              >
                {suggestions.map((item, idx) => {
                  const isActive = idx === activeIndex;
                  const coverSrc = liveCovers[item.malId] || item.cover;
                  return (
                    <li
                      key={item.seriesId}
                      id={`${listboxId}-opt-${idx}`}
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setDropdownOpen(false);
                        onSelectSuggestion(item.seriesTitle);
                      }}
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition-colors ${
                        isActive ? 'bg-[#7C3AED]/30 text-white' : 'hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {coverSrc ? (
                          <img
                            src={coverSrc}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="h-12 w-9 shrink-0 rounded-md border border-white/10 object-cover"
                          />
                        ) : (
                          <div className="flex h-12 w-9 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#1B1333] text-violet-300">
                            <BookOpen className="h-4 w-4" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-bold text-white">
                              {item.seriesTitle}
                            </span>
                            {item.matchedAlias && (
                              <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-medium text-violet-200">
                                Alias: {item.matchedAlias}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-[#9CA3AF]">
                            {item.genre} · {item.subgenre} · {item.author}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <span className="inline-block rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-violet-200">
                          {item.editionCount}{' '}
                          {item.editionCount === 1 ? 'edición' : 'ediciones'} ·{' '}
                          {item.volumeCount} {item.volumeCount === 1 ? 'tomo' : 'tomos'}
                        </span>
                      </div>
                    </li>
                  );
                })}

                {showExternalRow && (
                  <li
                    id={`${listboxId}-opt-0`}
                    role="option"
                    aria-selected={activeIndex === 0}
                    onMouseEnter={() => setActiveIndex(0)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setDropdownOpen(false);
                      onSubmitSearch(searchQuery.trim());
                    }}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-3 text-xs transition-colors ${
                      activeIndex === 0 ? 'bg-[#7C3AED]/30 text-white' : 'hover:bg-white/[0.07]'
                    }`}
                  >
                    <span className="flex items-center gap-2 font-medium text-violet-200">
                      <Sparkles className="h-4 w-4 text-violet-400" aria-hidden="true" />
                      <span>
                        No está en el catálogo local — buscar{' '}
                        <strong className="text-white">“{searchQuery.trim()}”</strong> en
                        fuentes externas
                      </span>
                    </span>
                  </li>
                )}
              </ul>
            )}

            {/* Ejemplos rápidos accesibles */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <span className="text-[11px] text-[#9CA3AF]">Prueba buscar:</span>
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setDropdownOpen(false);
                    onSelectSuggestion(sample);
                  }}
                  className="min-h-[30px] rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-gray-300 transition-colors hover:border-violet-400/45 hover:bg-[#7C3AED]/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
