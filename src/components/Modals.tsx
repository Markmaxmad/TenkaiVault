import { useState, useEffect } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { REGIONS, formatPrice, getBestOffer } from '../data/mangas.js';
import { isSupabaseConfigured, signInUser, signUpUser } from '../lib/supabase.js';
import { BuyingGuide, Genre, MangaItem, RegionCode, UserProfile } from '../types/manga';
import { MangaCoverArt } from './MangaCoverArt';
import { LegalTopic } from './Footer';

/* ============================================================================
 * 1. MODAL DE COMPARATIVA RÁPIDA DE MANGA
 * ========================================================================== */
interface MangaModalProps {
  manga: MangaItem | null;
  liveCoverUrl?: string;
  region: RegionCode;
  onRegionChange: (r: RegionCode) => void;
  onClose: () => void;
  isSaved: boolean;
  onToggleSave: (manga: MangaItem) => void;
  onTrackOfferClick: (mangaTitle: string, store: string) => void;
}

export function MangaModal({
  manga,
  liveCoverUrl,
  region,
  onRegionChange,
  onClose,
  isSaved,
  onToggleSave,
  onTrackOfferClick,
}: MangaModalProps) {
  useEffect(() => {
    if (!manga) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [manga, onClose]);

  if (!manga) return null;

  const offers = [...manga.offers[region]].sort((a, b) => a.price - b.price);
  const { bestOffer, maxDiscountPct } = getBestOffer(manga, region);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manga-modal-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-t-2xl border border-white/15 bg-[#10101D] p-5 shadow-2xl sm:rounded-2xl sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar comparativa"
          className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-[190px_1fr] sm:gap-6">
          <div className="mx-auto w-40 sm:mx-0 sm:w-full">
            <MangaCoverArt
              manga={manga}
              coverUrl={liveCoverUrl}
              sizes="md"
              className="border border-white/15 shadow-xl"
            />
            <button
              type="button"
              onClick={() => onToggleSave(manga)}
              className={`mt-3 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border py-2 text-xs font-semibold transition-colors ${
                isSaved
                  ? 'border-violet-400/50 bg-[#7C3AED]/25 text-white'
                  : 'border-white/10 bg-white/5 text-gray-300 hover:border-violet-400/40 hover:text-white'
              }`}
            >
              <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-violet-300 text-violet-300' : ''}`} />
              <span>{isSaved ? 'Guardado en Mi Vault' : 'Guardar en mi Vault'}</span>
            </button>
          </div>

          <div className="min-w-0">
            <p className="text-xs font-medium text-violet-300">
              {manga.genre} · {manga.subgenre} · {manga.editorial}
            </p>
            <h2
              id="manga-modal-title"
              className="font-display mt-1 pr-10 text-2xl font-extrabold uppercase tracking-tight text-white sm:text-3xl"
            >
              {manga.title} — {manga.volumeLabel}
            </h2>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              Autor: {manga.author} · {manga.format} · {manga.pages} págs.
            </p>

            <p className="mt-3 text-sm leading-relaxed text-gray-300">{manga.synopsis}</p>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
              <div>
                <p className="text-xs font-semibold text-white">
                  Comparativa de tiendas ({REGIONS[region].flag} {REGIONS[region].label})
                </p>
                <p className="text-[11px] text-[#9CA3AF]">
                  Mejor precio actual:{' '}
                  <span className="font-mono-nums font-bold text-emerald-300">
                    {formatPrice(bestOffer.price, region)}
                  </span>
                  {maxDiscountPct > 0 && ` (-${maxDiscountPct}%)`}
                </p>
              </div>

              <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0B14] p-1">
                {(['ES', 'MX', 'LATAM'] as RegionCode[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => onRegionChange(code)}
                    className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                      region === code
                        ? 'bg-[#7C3AED] text-white'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    {REGIONS[code].flag} {code}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-[#0B0B14]">
              <div className="divide-y divide-white/[0.07]">
                {offers.map((offer, idx) => {
                  const isBest = idx === 0;
                  return (
                    <div
                      key={offer.store}
                      className={`flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 sm:px-4 ${
                        isBest ? 'bg-[#7C3AED]/15' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {isBest && <Check className="h-4 w-4 shrink-0 text-emerald-400" />}
                          <span className="truncate text-sm font-semibold text-white">
                            {offer.store}
                          </span>
                          {isBest && (
                            <span className="hidden text-[11px] font-semibold text-emerald-300 sm:inline">
                              Mejor opción
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-[#9CA3AF]">
                          {offer.shipping} · {offer.inStock ? 'En stock' : 'Consultar stock'}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          {offer.originalPrice && offer.originalPrice > offer.price && (
                            <span className="font-mono-nums block text-xs text-gray-500 line-through">
                              {formatPrice(offer.originalPrice, region)}
                            </span>
                          )}
                          <span className="font-mono-nums text-sm font-bold text-white sm:text-base">
                            {formatPrice(offer.price, region)}
                          </span>
                        </div>

                        <a
                          href={offer.url}
                          target="_blank"
                          rel="sponsored noopener noreferrer"
                          onClick={() => onTrackOfferClick(manga.title, offer.store)}
                          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                            isBest
                              ? 'bg-[#7C3AED] text-white shadow-[0_0_18px_rgba(124,58,237,0.45)] hover:bg-[#6D28D9]'
                              : 'border border-white/15 bg-white/5 text-white hover:border-violet-400/50'
                          }`}
                        >
                          <span>Ver oferta</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-gray-400">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-violet-400" />
              <span>
                Enlace de afiliado a librería oficial. Tenkai Vault puede recibir una comisión sin
                costo extra para ti.
              </span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. MODAL DE GUÍA DE COMPRA
 * ========================================================================== */
interface GuideModalProps {
  guide: BuyingGuide | null;
  onClose: () => void;
  onExploreGenre: (genre: Genre | 'Todos') => void;
}

export function GuideModal({ guide, onClose, onExploreGenre }: GuideModalProps) {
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-white/15 bg-[#10101D] p-5 shadow-2xl sm:rounded-2xl sm:p-8"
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
 * 3. MODAL DE REGISTRO / LOGIN (CON LOGO 100% TRANSPARENTE)
 * ========================================================================== */
interface AuthModalProps {
  open: boolean;
  mode: 'login' | 'register';
  reasonMessage?: string | null;
  onModeChange: (m: 'login' | 'register') => void;
  onClose: () => void;
  onAuthSuccess: (user: UserProfile) => void;
}

export function AuthModal({
  open,
  mode,
  reasonMessage,
  onModeChange,
  onClose,
  onAuthSuccess,
}: AuthModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');

    if (!email.trim() || !email.includes('@')) {
      setError('Introduce un correo electrónico válido.');
      return;
    }
    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (mode === 'register' && !name.trim()) {
      setError('Indica tu nombre o alias.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        const result = await signUpUser({
          name: name.trim(),
          email: email.trim(),
          password,
        });
        if (result.needsEmailConfirmation) {
          setInfoMsg(
            'Cuenta creada. Revisa tu bandeja de correo para confirmar el enlace y luego inicia sesión.'
          );
          setSubmitting(false);
          return;
        }
        onAuthSuccess(result.user);
      } else {
        const loggedUser = await signInUser({
          email: email.trim(),
          password,
        });
        onAuthSuccess(loggedUser);
      }

      setName('');
      setPassword('');
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo completar la operación.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-white/15 bg-[#10101D] p-6 shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar ventana"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-gray-300 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Logo 100% transparente (sin rounded-full ni fondo sólido) */}
        <div className="flex items-center gap-3 pr-8">
          <img
            src="./assets/aistudio/logo_tenkai_vault_png_7c621237.png"
            alt="Logo Tenkai Vault"
            className="h-10 w-auto shrink-0 object-contain bg-transparent"
          />
          <div>
            <h2 className="font-display text-2xl font-extrabold uppercase text-white">
              {mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta gratis'}
            </h2>
            <p className="text-[11px] text-violet-300">Tenkai Vault</p>
          </div>
        </div>

        {reasonMessage ? (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-violet-400/35 bg-[#7C3AED]/15 p-3 text-xs leading-relaxed text-violet-100">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
            <span>{reasonMessage}</span>
          </div>
        ) : (
          <p className="mt-3 text-xs text-[#9CA3AF]">
            Desbloquea búsquedas ilimitadas con Google y guarda tus mangas favoritos en la nube en
            Mi Vault.
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-300">
                Nombre o alias
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Kenji"
                className="w-full rounded-xl border border-white/15 bg-[#0B0B14] px-3.5 py-2.5 text-sm text-white placeholder-gray-500 focus:border-[#7C3AED] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-300">
              Correo electrónico
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@correo.com"
              className="w-full rounded-xl border border-white/15 bg-[#0B0B14] px-3.5 py-2.5 text-sm text-white placeholder-gray-500 focus:border-[#7C3AED] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-300">
              Contraseña (mín. 6 caracteres)
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-white/15 bg-[#0B0B14] px-3.5 py-2.5 text-sm text-white placeholder-gray-500 focus:border-[#7C3AED] focus:outline-none"
            />
          </div>

          {error && <p className="text-xs font-medium text-rose-400">{error}</p>}
          {infoMsg && <p className="text-xs font-medium text-emerald-300">{infoMsg}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#7C3AED] py-2.5 text-sm font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.45)] transition-colors hover:bg-[#6D28D9] disabled:opacity-70"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{mode === 'login' ? 'Entrar a mi Vault' : 'Crear cuenta gratis'}</span>
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-[#9CA3AF]">
          {mode === 'login' ? '¿Aún no tienes cuenta?' : '¿Ya tienes cuenta?'}{' '}
          <button
            type="button"
            onClick={() => {
              setError('');
              setInfoMsg('');
              onModeChange(mode === 'login' ? 'register' : 'login');
            }}
            className="font-semibold text-violet-300 hover:text-white"
          >
            {mode === 'login' ? 'Regístrate gratis' : 'Inicia sesión'}
          </button>
        </p>

        {!isSupabaseConfigured && (
          <p className="mt-3 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-center text-[11px] text-[#9CA3AF]">
            Modo demostración activo: configura <code className="text-violet-300">VITE_SUPABASE_URL</code> y{' '}
            <code className="text-violet-300">VITE_SUPABASE_ANON_KEY</code> para sincronizar con Supabase.
          </p>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 4. MODAL LEGAL Y AFILIADOS
 * ========================================================================== */
interface LegalModalProps {
  topic: LegalTopic | null;
  onClose: () => void;
}

const LEGAL_CONTENT: Record<LegalTopic, { title: string; body: string[] }> = {
  afiliados: {
    title: 'Divulgación de Afiliados',
    body: [
      'Tenkai Vault participa en programas de afiliados de librerías y tiendas oficiales como Amazon, Buscalibre, Casa del Libro y distribuidores autorizados.',
      'Cuando haces clic en "Ver oferta" y realizas una compra, podemos recibir una pequeña comisión sin que ello suponga ningún costo adicional para ti.',
      'Ordenamos las tiendas de forma objetiva mostrando primero la opción con el menor precio final para tu región.',
    ],
  },
  privacidad: {
    title: 'Política de Privacidad',
    body: [
      'Tu selección de país, tus mangas guardados en Mi Vault y tu sesión se gestionan de forma segura mediante Supabase (o almacenamiento local en modo demostración).',
      'No vendemos ni cedemos tus datos personales a terceros.',
      'Al visitar una librería externa desde un enlace de tienda, aplicará la política de privacidad propia de esa tienda.',
    ],
  },
  aviso: {
    title: 'Aviso Legal',
    body: [
      'Tenkai Vault es una plataforma independiente de recomendación y comparación de precios de manga en español.',
      'Todas las obras y marcas editoriales mencionadas (Planeta Cómic, Norma Editorial, Ivrea, Panini Manga) pertenecen a sus respectivos autores y licenciatarios oficiales.',
      'Los precios mostrados son orientativos y pueden variar según promociones puntuales de cada tienda.',
    ],
  },
};

export function LegalModal({ topic, onClose }: LegalModalProps) {
  if (!topic) return null;
  const content = LEGAL_CONTENT[topic];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg rounded-t-2xl border border-white/15 bg-[#10101D] p-6 shadow-2xl sm:rounded-2xl"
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
