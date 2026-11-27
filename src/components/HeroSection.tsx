import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ExternalLink,
  Loader2,
  Lock,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { REGIONS, formatPrice, getBestOffer } from '../data/mangas.js';
import { MangaItem, RegionCode, UserProfile } from '../types/manga';
import { MangaSearchResult, searchMangaWithGoogle } from '../services/geminiSearch';
import { MangaCoverArt } from './MangaCoverArt';

interface HeroSectionProps {
  mangas: MangaItem[];
  liveCovers: Record<number, string>;
  region: RegionCode;
  user: UserProfile | null;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectManga: (manga: MangaItem) => void;
  onQuickFilter: (action: 'deportes' | 'shonen' | 'ofertas' | 'filtro' | 'guias') => void;
  onRequireAuthForSearch: () => void;
  matchingCount: number;
}

const SAMPLE_PROMPTS = [
  'Mangas de fútbol parecidos a Blue Lock',
  'Precio tomo 1 Slam Dunk en México',
  'Mejor edición para empezar One Piece',
];

export function HeroSection({
  mangas,
  liveCovers,
  region,
  user,
  searchQuery,
  onSearchChange,
  onSelectManga,
  onQuickFilter,
  onRequireAuthForSearch,
  matchingCount,
}: HeroSectionProps) {
  const [isSearchingGoogle, setIsSearchingGoogle] = useState(false);
  const [googleResult, setGoogleResult] = useState<MangaSearchResult | null>(null);

  const rowOneItems = [
    mangas[0],
    mangas[1],
    mangas[2],
    mangas[3],
    mangas[5],
    mangas[6],
    mangas[7],
    mangas[8],
  ].filter(Boolean);

  const rowTwoItems = [
    mangas[4],
    mangas[9],
    mangas[0],
    mangas[8],
    mangas[2],
    mangas[6],
    mangas[1],
    mangas[5],
  ].filter(Boolean);

  const runGoogleSearch = async (queryText: string) => {
    if (!user) {
      onRequireAuthForSearch();
      return;
    }
    const clean = queryText.trim();
    if (clean.length < 2) return;

    setIsSearchingGoogle(true);
    const result = await searchMangaWithGoogle(clean, region);
    setGoogleResult(result);
    setIsSearchingGoogle(false);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuthForSearch();
      return;
    }
    if (searchQuery.trim().length >= 2) {
      void runGoogleSearch(searchQuery);
    }
  };

  const handleInputFocusOrChange = (nextVal?: string) => {
    if (!user) {
      onRequireAuthForSearch();
      return;
    }
    if (typeof nextVal === 'string') {
      onSearchChange(nextVal);
    }
  };

  return (
    <section
      id="inicio"
      className="relative overflow-hidden pt-4 pb-12 sm:pt-8 sm:pb-16"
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
                      Ver comparativa de {manga.title} desde {formatPrice(bestOffer.price, region)}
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
            className="flex min-h-[38px] items-center gap-2 rounded-full border border-white/15 bg-[#121222]/85 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/25 whitespace-nowrap shrink-0 sm:px-4 sm:py-2"
          >
            <span aria-hidden="true">⚽</span>
            <span>Deportes</span>
          </button>

          <button
            type="button"
            onClick={() => onQuickFilter('ofertas')}
            className="flex min-h-[38px] items-center gap-2 rounded-full border border-violet-400/30 bg-[#1B1333]/90 px-3.5 py-1.5 text-xs font-medium text-white shadow-[0_0_20px_rgba(124,58,237,0.3)] backdrop-blur-md transition-all duration-200 hover:border-violet-300/60 hover:bg-[#7C3AED]/35 whitespace-nowrap shrink-0 sm:px-4 sm:py-2"
          >
            <span aria-hidden="true">🔥</span>
            <span>Mejor Precio</span>
          </button>

          <button
            type="button"
            onClick={() => onQuickFilter('filtro')}
            className="flex min-h-[38px] items-center gap-2 rounded-full border border-white/15 bg-[#121222]/85 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/25 whitespace-nowrap shrink-0 sm:px-4 sm:py-2"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-violet-300" />
            <span>Filtro</span>
          </button>
        </div>
      </div>

      {/* Titular principal animado */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-20 mx-auto max-w-5xl px-4 text-center sm:px-6"
      >
        <h1 className="font-display mx-auto max-w-4xl text-balance text-[clamp(2rem,6vw,4.35rem)] font-extrabold uppercase leading-[0.98] tracking-tight text-white">
          TU PRÓXIMO MANGA DE DEPORTES Y SHONEN, AL MEJOR PRECIO.
        </h1>

        <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-[#9CA3AF] sm:mt-5 sm:text-lg">
          Encuentra tus historias favoritas, compara precios de tiendas de confianza y descubre las
          mejores ofertas sin pagar de más.
        </p>

        {/* Botones rápidos y Buscador conectado a Google */}
        <div className="mx-auto mt-6 flex max-w-4xl flex-col items-center gap-4 sm:mt-8">
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onQuickFilter('deportes')}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 sm:px-4 sm:py-2.5 sm:text-sm"
            >
              <span aria-hidden="true">⚽</span>
              <span>Deportes</span>
            </button>

            <button
              type="button"
              onClick={() => onQuickFilter('shonen')}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 sm:px-4 sm:py-2.5 sm:text-sm"
            >
              <span aria-hidden="true">🔥</span>
              <span>Shonen</span>
            </button>

            <button
              type="button"
              onClick={() => onQuickFilter('guias')}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 sm:px-4 sm:py-2.5 sm:text-sm"
            >
              <span aria-hidden="true">📚</span>
              <span>Guías de Compra</span>
            </button>
          </div>

          {/* Buscador con candado visual para invitados / Google Search Grounding para registrados */}
          <div className="w-full max-w-2xl">
            <form onSubmit={handleSearchSubmit} className="relative w-full">
              {user ? (
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-300" />
              ) : (
                <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-400" />
              )}

              <input
                type="search"
                value={user ? searchQuery : ''}
                readOnly={!user}
                onFocus={() => {
                  if (!user) onRequireAuthForSearch();
                }}
                onClick={() => {
                  if (!user) onRequireAuthForSearch();
                }}
                onChange={(e) => handleInputFocusOrChange(e.target.value)}
                placeholder={
                  user
                    ? 'Pregunta a Google por cualquier manga o recomendación...'
                    : 'Busca mangas o pide recomendaciones con Google...'
                }
                aria-label="Buscador inteligente de mangas con Google"
                className={`min-h-[50px] w-full rounded-full border py-3 pl-11 text-sm text-white placeholder-[#9CA3AF] backdrop-blur-md transition-all focus:outline-none ${
                  user
                    ? 'border-violet-400/35 bg-white/[0.06] pr-36 focus:border-[#7C3AED] focus:bg-[#131326] focus:ring-2 focus:ring-[#7C3AED]/40 sm:pr-44'
                    : 'cursor-pointer border-white/15 bg-white/5 pr-44 hover:border-violet-400/45'
                }`}
              />

              {user && searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    onSearchChange('');
                    setGoogleResult(null);
                  }}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-32 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-gray-400 hover:text-white sm:right-40"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}

              <button
                type="submit"
                disabled={isSearchingGoogle}
                className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-1.5 rounded-full bg-[#7C3AED] px-3.5 py-2 text-xs font-semibold text-white shadow-[0_0_16px_rgba(124,58,237,0.45)] transition-all hover:bg-[#6D28D9] disabled:opacity-70 whitespace-nowrap sm:px-4"
              >
                {user ? (
                  isSearchingGoogle ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Buscando...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Buscar con Google</span>
                    </>
                  )
                ) : (
                  <>
                    <Lock className="h-3 w-3" />
                    <span>Gratis con cuenta</span>
                  </>
                )}
              </button>
            </form>

            {/* Sugerencias rápidas del recomendador con Google */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              {SAMPLE_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    if (!user) {
                      onRequireAuthForSearch();
                      return;
                    }
                    onSearchChange(sample);
                    void runGoogleSearch(sample);
                  }}
                  className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-[#9CA3AF] transition-colors hover:border-violet-400/40 hover:text-white"
                >
                  {sample}
                </button>
              ))}
            </div>

            {user && searchQuery.trim().length > 0 && !googleResult && (
              <p className="mt-2 text-xs text-[#9CA3AF]">
                Catálogo local:{' '}
                <span className="font-mono-nums font-semibold text-white">{matchingCount}</span>{' '}
                coincidencia(s) · Pulsa <strong className="text-violet-300">Buscar con Google</strong>{' '}
                para consultar precios y editoriales en vivo.
              </p>
            )}
          </div>

          {/* Tarjeta de resultados en tiempo real de Google Search Grounding */}
          <AnimatePresence>
            {user && googleResult && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
                className="mt-2 w-full max-w-2xl rounded-2xl border border-violet-400/35 bg-[#121224]/95 p-5 text-left shadow-2xl backdrop-blur-xl"
              >
                <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-violet-300">
                      <Sparkles className="h-3.5 w-3.5" />
                      {googleResult.isDemoMode
                        ? 'Recomendador Tenkai (Modo Demo)'
                        : 'Google Search Grounding · Tiempo real'}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-white">
                      “{googleResult.query}” ·{' '}
                      {(REGIONS as Record<RegionCode, { flag: string; label: string }>)[
                        googleResult.region
                      ].flag}{' '}
                      {(REGIONS as Record<RegionCode, { flag: string; label: string }>)[
                        googleResult.region
                      ].label}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGoogleResult(null)}
                    aria-label="Cerrar resultado de Google"
                    className="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-3 whitespace-pre-line text-xs leading-relaxed text-gray-200 sm:text-sm">
                  {googleResult.answer}
                </div>

                {googleResult.sources.length > 0 && (
                  <div className="mt-4 border-t border-white/10 pt-3">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                      Tiendas y fuentes de referencia
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {googleResult.sources.map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="sponsored noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-violet-200 transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 hover:text-white"
                        >
                          <span className="max-w-[200px] truncate">{src.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </section>
  );
}
