import { NavSectionKey } from './Navbar';
import { UserProfile } from '../types/manga';
import { LogIn } from 'lucide-react';
import { isGooglePopupConfigured, signInWithGoogle } from '../lib/supabase.js';

export type LegalTopic = 'aviso' | 'privacidad' | 'afiliados';

interface FooterProps {
  onNavSelect: (section: NavSectionKey) => void;
  onOpenLegal: (topic: LegalTopic) => void;
  user: UserProfile | null;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onAuthSuccess: (user: UserProfile) => void;
  onNotifyToast?: (msg: string) => void;
}

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function CornerGridPattern({ position }: { position: 'top-left' | 'bottom-right' }) {
  const cells = [
    1, 1, 1, 1, 1, 1, 0, 0,
    1, 1, 1, 1, 1, 0, 1, 0,
    1, 1, 1, 1, 0, 1, 1, 1,
    1, 1, 1, 0, 1, 1, 0, 0,
    1, 1, 0, 1, 0, 0, 0, 0,
    1, 0, 1, 0, 0, 0, 0, 0,
  ];

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute grid grid-cols-8 gap-0 opacity-70 ${
        position === 'top-left' ? 'left-0 top-0' : 'bottom-0 right-0 rotate-180'
      }`}
    >
      {cells.map((visible, idx) => (
        <div
          key={idx}
          className={`h-8 w-8 sm:h-10 sm:w-10 ${
            visible ? 'border border-white/[0.06] bg-white/[0.01]' : 'border border-transparent'
          }`}
        />
      ))}
    </div>
  );
}

export function Footer({
  onNavSelect,
  onOpenLegal,
  user,
  onOpenAuth,
  onAuthSuccess,
  onNotifyToast,
}: FooterProps) {
  const handleGoogleConnect = async () => {
    if (isGooglePopupConfigured) {
      onOpenAuth('login');
      return;
    }
    try {
      const res = await signInWithGoogle();
      if (res.needsExternalTab) {
        onOpenAuth('login');
        return;
      }
      if (!res.redirected && res.user) {
        onAuthSuccess(res.user);
        onNotifyToast?.(`¡Bienvenido a Tenkai Vault, ${res.user.name}!`);
      }
    } catch (err) {
      onNotifyToast?.(err instanceof Error ? err.message : 'No se pudo conectar con Google.');
    }
  };

  return (
    <footer className="relative overflow-hidden border-t border-white/10 bg-[#09090F] text-white">
      <CornerGridPattern position="top-left" />
      <CornerGridPattern position="bottom-right" />

      <div className="relative z-10 mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        {/* Tarjeta de invitación a iniciar sesión estilo panel limpio */}
        {!user && (
          <div className="mb-10 rounded-2xl border border-white/12 bg-white/[0.03] p-4 text-center backdrop-blur-md sm:p-7">
            <h3 className="font-display text-xl font-extrabold uppercase tracking-tight text-white sm:text-2xl">
              Guarda tu colección en Mi Vault
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-xs text-[#9CA3AF] sm:text-sm">
              Sincroniza tus mangas favoritos y alertas de stock en la nube.
            </p>
            <div className="mx-auto mt-5 grid max-w-md grid-cols-2 gap-2 sm:inline-flex sm:max-w-none sm:items-center sm:justify-center sm:gap-3">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-white px-2.5 py-2.5 text-[11px] font-semibold text-[#0B0B14] transition-colors hover:bg-gray-200 whitespace-nowrap min-[375px]:gap-2 min-[375px]:px-3.5 min-[375px]:text-xs sm:w-auto sm:px-5"
              >
                <LogIn className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
                <span>Iniciar sesión</span>
              </button>
              <button
                type="button"
                onClick={() => void handleGoogleConnect()}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-[#121220] px-2.5 py-2.5 text-[11px] font-semibold text-white transition-colors hover:border-white/40 hover:bg-white/10 whitespace-nowrap min-[375px]:gap-2 min-[375px]:px-3.5 min-[375px]:text-xs sm:w-auto sm:px-5"
              >
                <GoogleIcon />
                <span>Iniciar con Google</span>
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-8 md:grid-cols-[1.4fr_1fr] md:items-start">
          {/* Logo y descripción general */}
          <div className="max-w-md">
            <div className="flex items-center gap-3">
              <img
                src="./assets/aistudio/logo_tenkai_vault_png_7c621237.png"
                alt="Logo Tenkai Vault"
                className="h-10 w-auto shrink-0 object-contain bg-transparent"
              />
              <span className="font-display text-2xl font-extrabold tracking-wide text-white">
                Tenkai Vault
              </span>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
              La guía definitiva para comprar manga físico y digital en español. Compara tiendas, caza ofertas y completa tu estantería.
            </p>
          </div>

          {/* Enlaces de navegación limpios */}
          <div className="grid grid-cols-2 gap-8 sm:gap-12 md:justify-self-end">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
                Explorar
              </h4>
              <ul className="mt-3 space-y-2.5 text-xs text-[#9CA3AF]">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavSelect('inicio')}
                    className="min-h-[28px] text-left hover:text-white transition-colors"
                  >
                    Inicio
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavSelect('como-funciona')}
                    className="min-h-[28px] text-left hover:text-white transition-colors"
                  >
                    Cómo funciona
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavSelect('guias')}
                    className="min-h-[28px] text-left hover:text-white transition-colors"
                  >
                    Guías de Compra
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-white">Legal</h4>
              <ul className="mt-3 space-y-2.5 text-xs text-[#9CA3AF]">
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenLegal('afiliados')}
                    className="min-h-[28px] text-left hover:text-white transition-colors"
                  >
                    Divulgación de Afiliados
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenLegal('privacidad')}
                    className="min-h-[28px] text-left hover:text-white transition-colors"
                  >
                    Política de Privacidad
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenLegal('aviso')}
                    className="min-h-[28px] text-left hover:text-white transition-colors"
                  >
                    Aviso Legal
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-gray-500 sm:flex-row">
          <p>© {new Date().getFullYear()} Tenkai Vault.</p>
          <p>ES · LATAM</p>
        </div>
      </div>
    </footer>
  );
}
