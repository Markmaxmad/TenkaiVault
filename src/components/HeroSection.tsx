import { Search, SlidersHorizontal, X } from 'lucide-react';
import { MangaItem, RegionCode, formatPrice, getBestOffer } from '../data/mangas';
import { MangaCoverArt } from './MangaCoverArt';

interface HeroSectionProps {
  mangas: MangaItem[];
  liveCovers: Record<number, string>;
  region: RegionCode;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectManga: (manga: MangaItem) => void;
  onQuickFilter: (action: 'deportes' | 'shonen' | 'ofertas' | 'filtro' | 'guias') => void;
  matchingCount: number;
}

export function HeroSection({
  mangas,
  liveCovers,
  region,
  searchQuery,
  onSearchChange,
  onSelectManga,
  onQuickFilter,
  matchingCount,
}: HeroSectionProps) {
  const rowOneItems = [
    mangas[0], // Blue Lock
    mangas[1], // Haikyu!!
    mangas[2], // Slam Dunk
    mangas[3], // Hajime no Ippo
    mangas[5], // One Piece
    mangas[6], // Jujutsu Kaisen
    mangas[7], // Dragon Ball Super
    mangas[8], // Chainsaw Man
  ].filter(Boolean);

  const rowTwoItems = [
    mangas[4], // Ao Ashi
    mangas[9], // My Hero Academia
    mangas[0], // Blue Lock
    mangas[8], // Chainsaw Man
    mangas[2], // Slam Dunk
    mangas[6], // Jujutsu Kaisen
    mangas[1], // Haikyu!!
    mangas[5], // One Piece
  ].filter(Boolean);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const el = document.getElementById('comparativas');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <section
      id="inicio"
      className="relative overflow-hidden pt-4 pb-12 sm:pt-8 sm:pb-18 lg:pb-20"
    >
      {/* Resplandores radiales sutiles en púrpura/violeta (#7C3AED y #4C1D95) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-14 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(124,58,237,0.28)_0%,rgba(76,29,149,0.16)_45%,transparent_75%)] blur-3xl sm:h-[540px] sm:w-[960px]"
      />

      {/* Escaparate visual de dos filas con marquee infinito */}
      <div className="relative mx-auto max-w-[1600px]">
        {/* Máscaras de degradado lateral */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-[#0B0B14] to-transparent sm:w-20 lg:w-28"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-[#0B0B14] to-transparent sm:w-20 lg:w-28"
        />

        <div className="marquee-container space-y-3 py-1 sm:space-y-3.5">
          {/* Fila 1: Desplazamiento suave hacia la izquierda */}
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

          {/* Fila 2: Desplazamiento suave hacia la derecha */}
          <div className="relative overflow-hidden">
            <div className="animate-marquee-right gap-3 sm:gap-4">
              {[...rowTwoItems, ...rowTwoItems].map((manga, idx) => {
                return (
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
                );
              })}
            </div>
            {/* Degradado inferior para integrar el borde con el titular */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#0B0B14] via-[#0B0B14]/75 to-transparent sm:h-24"
            />
          </div>
        </div>

        {/* Píldoras flotantes estilo cristal sobre el borde inferior de las portadas */}
        <div className="relative z-20 -mt-7 mb-5 flex flex-wrap items-center justify-center gap-2.5 px-4 sm:-mt-10 sm:mb-6 sm:gap-8 md:gap-14">
          <button
            type="button"
            onClick={() => onQuickFilter('deportes')}
            className="flex min-h-[38px] items-center gap-2 rounded-full border border-white/15 bg-[#121222]/85 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/25 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:px-4 sm:py-2"
          >
            <span aria-hidden="true">⚽</span>
            <span>Deportes</span>
          </button>

          <button
            type="button"
            onClick={() => onQuickFilter('ofertas')}
            className="flex min-h-[38px] items-center gap-2 rounded-full border border-violet-400/30 bg-[#1B1333]/90 px-3.5 py-1.5 text-xs font-medium text-white shadow-[0_0_20px_rgba(124,58,237,0.3)] backdrop-blur-md transition-all duration-200 hover:border-violet-300/60 hover:bg-[#7C3AED]/35 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:px-4 sm:py-2"
          >
            <span aria-hidden="true">🔥</span>
            <span>Mejor Precio</span>
          </button>

          <button
            type="button"
            onClick={() => onQuickFilter('filtro')}
            className="flex min-h-[38px] items-center gap-2 rounded-full border border-white/15 bg-[#121222]/85 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/25 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:px-4 sm:py-2"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-violet-300" />
            <span>Filtro</span>
          </button>
        </div>
      </div>

      {/* Titular principal gigante y subtítulo */}
      <div className="relative z-20 mx-auto max-w-5xl px-4 text-center sm:px-6">
        <h1 className="font-display mx-auto max-w-4xl text-balance text-[clamp(2rem,6vw,4.35rem)] font-extrabold uppercase leading-[0.98] tracking-tight text-white">
          TU PRÓXIMO MANGA DE DEPORTES Y SHONEN, AL MEJOR PRECIO.
        </h1>

        <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-[#9CA3AF] sm:mt-5 sm:text-lg">
          Encuentra tus historias favoritas, compara precios de tiendas de confianza y descubre las
          mejores ofertas sin pagar de más.
        </p>

        {/* Botones rápidos de filtro y barra de búsqueda en tiempo real */}
        <div className="mx-auto mt-6 flex max-w-4xl flex-col items-center gap-4 sm:mt-8">
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onQuickFilter('deportes')}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:px-4 sm:py-2.5 sm:text-sm"
            >
              <span aria-hidden="true">⚽</span>
              <span>Deportes</span>
            </button>

            <button
              type="button"
              onClick={() => onQuickFilter('shonen')}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:px-4 sm:py-2.5 sm:text-sm"
            >
              <span aria-hidden="true">🔥</span>
              <span>Shonen</span>
            </button>

            <button
              type="button"
              onClick={() => onQuickFilter('guias')}
              className="flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition-all duration-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:px-4 sm:py-2.5 sm:text-sm"
            >
              <span aria-hidden="true">📚</span>
              <span>Guías de Compra</span>
            </button>
          </div>

          {/* Barra de búsqueda funcional en tiempo real */}
          <form onSubmit={handleSearchSubmit} className="relative w-full max-w-xl">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 sm:left-4" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Busca por título, autor o editorial..."
              aria-label="Buscar manga"
              className="min-h-[46px] w-full rounded-full border border-white/15 bg-white/[0.05] py-3 pl-10 pr-24 text-sm text-white placeholder-[#9CA3AF] backdrop-blur-md transition-all focus:border-[#7C3AED] focus:bg-[#131326] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/40 sm:pl-11 sm:pr-28 sm:py-3.5"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-20 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-gray-400 hover:text-white sm:right-24"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
            <button
              type="submit"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-[#7C3AED] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#6D28D9] whitespace-nowrap sm:px-4"
            >
              Buscar
            </button>
          </form>

          {searchQuery.trim().length > 0 && (
            <p className="text-xs text-[#9CA3AF]">
              Mostrando{' '}
              <span className="font-mono-nums font-semibold text-white">{matchingCount}</span>{' '}
              {matchingCount === 1 ? 'resultado' : 'resultados'} para “{searchQuery}” en el
              comparador
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
