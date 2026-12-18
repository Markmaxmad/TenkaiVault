import { useEffect } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { BuyingGuide, Genre } from '../types/manga';
import { LegalTopic } from './Footer';
import { useLockBodyScroll } from '../lib/useLockBodyScroll';

/* ============================================================================
 * 1. MODAL DE GUÍA DE COMPRA
 * ========================================================================== */
interface GuideModalProps {
  guide: BuyingGuide | null;
  onClose: () => void;
  onExploreGenre: (genre: Genre | 'Todos') => void;
}

export function GuideModal({ guide, onClose, onExploreGenre }: GuideModalProps) {
  useLockBodyScroll(Boolean(guide));

  useEffect(() => {
    if (!guide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guide, onClose]);

  if (!guide) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-7 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-t-2xl border border-white/15 bg-[#10101D] p-5 shadow-2xl sm:rounded-2xl sm:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar guía"
          className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <p className="text-xs font-semibold uppercase tracking-widest text-violet-400">
          {guide.number}. {guide.category} · {guide.readTime}
        </p>
        <h2
          id="guide-modal-title"
          className="font-display mt-2 pr-10 text-2xl font-extrabold uppercase tracking-tight text-white sm:text-3xl"
        >
          {guide.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">{guide.excerpt}</p>

        <div className="mt-6 space-y-6 border-t border-white/10 pt-6">
          {guide.sections.map((section) => (
            <div key={section.heading}>
              <h3 className="text-base font-bold text-white">{section.heading}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-gray-300">{section.body}</p>
              {section.bullets && (
                <ul className="mt-3 space-y-2 text-sm text-gray-300">
                  {section.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400"
                      />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>

        <div className="mt-6 rounded-xl border border-violet-400/25 bg-[#7C3AED]/12 p-4 text-sm text-violet-100">
          {guide.proTip}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-gray-300 hover:text-white"
          >
            Cerrar
          </button>
          <button
            type="button"
            onClick={() => {
              onExploreGenre(guide.recommendedGenre);
              onClose();
            }}
            className="min-h-[40px] rounded-full bg-[#7C3AED] px-5 py-2 text-xs font-semibold text-white shadow-[0_0_18px_rgba(124,58,237,0.4)] hover:bg-[#6D28D9]"
          >
            Ver mangas de {guide.recommendedGenre === 'Todos' ? 'catálogo' : guide.recommendedGenre}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. MODAL LEGAL Y AFILIADOS
 * ========================================================================== */
interface LegalModalProps {
  topic: LegalTopic | null;
  onClose: () => void;
}

const LEGAL_CONTENT: Record<LegalTopic, { title: string; body: string[] }> = {
  afiliados: {
    title: 'Divulgación de Afiliados',
    body: [
      'Tenkai Vault puede participar en programas de afiliados de librerías y tiendas oficiales como Amazon, Buscalibre, Casa del Libro y distribuidores autorizados.',
      'En calidad de Afiliado de Amazon, obtengo ingresos por las compras adscritas que cumplen los requisitos aplicables, sin que ello suponga ningún costo adicional para ti.',
      'Ordenamos las ofertas de forma objetiva mostrando primero la opción con el menor precio final verificado en tu región y divisa, sin posiciones patrocinadas.',
    ],
  },
  privacidad: {
    title: 'Política de Privacidad',
    body: [
      'Tu selección de país, búsquedas recientes y caché de portadas se almacenan localmente en tu navegador.',
      'Si creas una cuenta o inicias sesión con correo o Google, tus datos básicos de autenticación y los mangas guardados en Mi Vault se almacenan en Supabase bajo políticas de acceso exclusivas para tu cuenta.',
      'Puedes eliminar cualquier manga de Mi Vault en todo momento desde tu panel lateral. No vendemos ni cedemos tus datos personales a terceros; al visitar una tienda externa, aplica su propia política de privacidad.',
    ],
  },
  aviso: {
    title: 'Aviso Legal',
    body: [
      'Tenkai Vault es una plataforma independiente de catálogo y comparación de precios de manga en español (Shōnen, Seinen, Deportes, Comedia Romántica, Shōjo y Acción / Fantasía).',
      'Todas las obras, portadas y marcas editoriales mencionadas (Planeta Cómic, Norma Editorial, Ivrea, Panini Manga y demás sellos) pertenecen a sus respectivos autores y licenciatarios oficiales.',
      'Cuando existe un precio guardado, se indica la fecha de su última verificación; los precios y el stock pueden cambiar en la tienda final según promociones vigentes.',
    ],
  },
};

export function LegalModal({ topic, onClose }: LegalModalProps) {
  useLockBodyScroll(Boolean(topic));

  if (!topic) return null;
  const content = LEGAL_CONTENT[topic];

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-7 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-2xl border border-white/15 bg-[#10101D] p-6 shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-gray-300 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2 text-violet-400">
          <ExternalLink className="h-4 w-4" />
          <span className="text-xs font-semibold uppercase tracking-wider">Información</span>
        </div>
        <h2 className="font-display mt-1 text-2xl font-extrabold uppercase text-white">
          {content.title}
        </h2>
        <div className="mt-4 space-y-3 text-sm leading-relaxed text-gray-300">
          {content.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-6 min-h-[42px] w-full rounded-full bg-white/10 py-2.5 text-xs font-semibold text-white hover:bg-white/15"
        >
          Entendido
        </button>
      </div>
    </div>
  );
}
