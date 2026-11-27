import { ArrowRight, BookOpen } from 'lucide-react';
import { BUYING_GUIDES } from '../data/mangas.js';
import { BuyingGuide } from '../types/manga';

interface GuidesSectionProps {
  onSelectGuide: (guide: BuyingGuide) => void;
}

export function GuidesSection({ onSelectGuide }: GuidesSectionProps) {
  const guides = BUYING_GUIDES as BuyingGuide[];

  return (
    <section
      id="guias"
      className="relative mx-auto max-w-7xl border-t border-white/10 px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20"
    >
      <div className="mb-8 max-w-2xl sm:mb-10">
        <p className="text-xs font-semibold uppercase tracking-widest text-violet-400">
          Guías de Compra Rápidas
        </p>
        <h2 className="font-display mt-1.5 text-2xl font-extrabold uppercase tracking-tight text-white sm:text-4xl">
          Compra con criterio, ahorra en cada colección
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
          Consejos prácticos sobre formatos japoneses, editoriales hispanas y cómo evitar ediciones
          piratas al mejor precio.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
        {guides.map((guide) => (
          <button
            key={guide.id}
            type="button"
            onClick={() => onSelectGuide(guide)}
            className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.035] p-5 text-left backdrop-blur-md transition-all duration-200 hover:-translate-y-1 hover:border-violet-400/40 hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:p-6"
          >
            <div>
              <div className="flex items-center justify-between gap-2 text-xs text-[#9CA3AF]">
                <span className="font-mono-nums font-semibold text-violet-300">
                  {guide.number}. {guide.category}
                </span>
                <span className="whitespace-nowrap">{guide.readTime}</span>
              </div>

              <h3 className="mt-3 text-base font-bold leading-snug text-white transition-colors group-hover:text-violet-200 sm:text-lg">
                {guide.title}
              </h3>

              <p className="mt-2 text-xs leading-relaxed text-[#9CA3AF] sm:mt-2.5 sm:text-sm">
                {guide.excerpt}
              </p>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-xs font-semibold text-violet-300 transition-colors group-hover:text-white sm:mt-6">
              <span className="flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5" />
                Leer guía completa
              </span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
