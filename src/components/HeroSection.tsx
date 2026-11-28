import { useMemo } from 'react';
import { motion } from 'motion/react';
import { Search } from 'lucide-react';
import { formatPrice, getBestOffer } from '../data/mangas.js';
import { MangaItem, RegionCode } from '../types/manga';
import { MangaCoverArt } from './MangaCoverArt';

interface HeroSectionProps {
  mangas: MangaItem[];
  liveCovers: Record<number, string>;
  region: RegionCode;
  onSelectManga: (manga: MangaItem) => void;
  onQuickFilter: (
    action: 'deportes' | 'shonen' | 'comedia-romantica' | 'seinen' | 'ofertas' | 'filtro' | 'guias'
  ) => void;
  onQuickSearch: (queryText: string) => void;
  onFocusSearch?: () => void;
}

const SAMPLE_PROMPTS = [
  'Hunter x Hunter',
  'Kaguya-sama: Love is War',
  'Horimiya',
  'Naruto',
  'Haikyu!!',
  'Berserk',
];

const ROW_ONE_IDS = [
  'blue-lock-1',
  'kaguya-sama-1',
  'naruto-1',
  'haikyu-1',
  'berserk-maximum-1',
  'jujutsu-kaisen-1',
  'komi-san-1',
  'slam-dunk-kanzenban-1',
];

const ROW_TWO_IDS = [
  'hunter-x-hunter-1',
  'horimiya-1',
  'one-piece-3en1-1',
  'sono-bisque-doll-1',
  'vinland-saga-1',
  'chainsaw-man-1',
  'ao-ashi-1',
  'hajime-no-ippo-1',
];

export function HeroSection({
  mangas,
  liveCovers,
  region,
  onSelectManga,
  onQuickFilter,
  onQuickSearch,
  onFocusSearch,
}: HeroSectionProps) {
  const byId = useMemo(() => {
    const map = new Map<string, MangaItem>();
    for (const m of mangas) map.set(m.id, m);
    return map;
  }, [mangas]);

  const rowOneItems = useMemo(
    () => ROW_ONE_IDS.map((id) => byId.get(id)).filter((m): m is MangaItem => Boolean(m)),
    [byId]
  );

  const rowTwoItems = useMemo(
    () => ROW_TWO_IDS.map((id) => byId.get(id)).filter((m): m is MangaItem => Boolean(m)),
    [byId]
  );

  return (
    <section
      id="inicio"
      className="relative overflow-x-clip pt-4 pb-10 sm:pt-6 sm:pb-14"
    >
      {/* Resplandor radial violeta centrado */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-8 h-[360px] w-[760px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(124,58,237,0.28)_0%,rgba(76,29,149,0.14)_48%,transparent_76%)] blur-3xl sm:h-[440px] sm:w-[980px]"
      />

      {/* Carrusel doble de mangas con movimiento horizontal directamente debajo del encabezado */}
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
                    className="group relative w-[104px] shrink-0 text-left transition-transform duration-200 hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded-xl sm:w-[128px] md:w-[144px]"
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
                  className="group relative w-[104px] shrink-0 text-left transition-transform duration-200 hover:-translate-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded-xl sm:w-[128px] md:w-[144px]"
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
              className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#0B0B14] via-[#0B0B14]/70 to-transparent sm:h-16"
            />
          </div>
        </div>
      </div>

      {/* Texto principal debajo de los mangas en movimiento: 2 líneas a lo largo con animación de aparición */}
      <div className="relative z-20 mx-auto mt-6 max-w-6xl px-4 text-center sm:mt-8 sm:px-6">
        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="font-display mx-auto text-[clamp(1.45rem,3.05vw,2.85rem)] font-extrabold uppercase leading-[1.08] tracking-tight text-white"
        >
          <motion.span
            initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.6, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="block md:whitespace-nowrap"
          >
            Encuentra tu próximo manga, lee su historia
          </motion.span>
          <motion.span
            initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.65, delay: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="mt-1 block bg-gradient-to-r from-white via-violet-200 to-violet-400 bg-clip-text text-transparent md:whitespace-nowrap"
          >
            y consíguelo al mejor precio.
          </motion.span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.36, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto mt-3.5 max-w-2xl text-sm leading-relaxed text-[#9CA3AF] sm:text-base"
        >
          Explora series de Deportes, Shonen, Comedia romántica y Seinen —consulta su sinopsis,
          ediciones y librerías disponibles al instante.
        </motion.p>

        {/* Botón morado "Buscar un manga" que abre el buscador + búsquedas populares */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.44, ease: [0.16, 1, 0.3, 1] }}
          className="mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs"
        >
          {onFocusSearch && (
            <button
              type="button"
              onClick={onFocusSearch}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.45)] transition-all hover:bg-[#6D28D9] hover:shadow-[0_0_24px_rgba(124,58,237,0.65)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Buscar un manga</span>
            </button>
          )}
          <span className="text-[#9CA3AF]">Populares:</span>
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => onQuickSearch(sample)}
              className="font-medium text-violet-300 underline-offset-4 transition-colors hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded whitespace-nowrap shrink-0"
            >
              {sample}
            </button>
          ))}
        </motion.div>

        {/* Filtros de categoría incluyendo Comedia romántica y Seinen */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.52, ease: [0.16, 1, 0.3, 1] }}
          className="mt-6 flex flex-wrap items-center justify-center gap-2.5"
        >
          <button
            type="button"
            onClick={() => onQuickFilter('deportes')}
            className="min-h-[38px] rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            Deportes
          </button>
          <button
            type="button"
            onClick={() => onQuickFilter('shonen')}
            className="min-h-[38px] rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            Shonen
          </button>
          <button
            type="button"
            onClick={() => onQuickFilter('comedia-romantica')}
            className="min-h-[38px] rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            Comedia romántica
          </button>
          <button
            type="button"
            onClick={() => onQuickFilter('seinen')}
            className="min-h-[38px] rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            Seinen
          </button>
          <button
            type="button"
            onClick={() => onQuickFilter('ofertas')}
            className="min-h-[38px] rounded-xl border border-violet-400/35 bg-[#7C3AED]/20 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#7C3AED]/35 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            Mejores ofertas
          </button>
          <button
            type="button"
            onClick={() => onQuickFilter('guias')}
            className="min-h-[38px] rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            Guías de compra
          </button>
        </motion.div>
      </div>
    </section>
  );
}
