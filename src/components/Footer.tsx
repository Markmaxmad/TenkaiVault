import { NavSectionKey } from './Navbar';

export type LegalTopic = 'aviso' | 'privacidad' | 'afiliados';

interface FooterProps {
  onNavSelect: (section: NavSectionKey) => void;
  onOpenLegal: (topic: LegalTopic) => void;
}

export function Footer({ onNavSelect, onOpenLegal }: FooterProps) {
  return (
    <footer className="border-t border-white/10 bg-[#080810]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-[1.3fr_1fr] md:items-start">
          {/* Logo 100% transparente + Tenkai Vault + Aviso transparente de afiliados */}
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

            <p className="mt-3.5 text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
              Tenkai Vault participa en programas de afiliados y puede recibir una comisión sin costo
              extra para ti. Comparamos ediciones oficiales de Deportes (Spokon), Shonen, Comedia
              romántica y Seinen en España, México y Latinoamérica.
            </p>
          </div>

          {/* Enlaces rápidos */}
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
                    onClick={() => onNavSelect('deportes')}
                    className="min-h-[28px] text-left hover:text-white transition-colors"
                  >
                    Manga de Deportes
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavSelect('shonen')}
                    className="min-h-[28px] text-left hover:text-white transition-colors"
                  >
                    Shonen Imprescindibles
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavSelect('comedia-romantica')}
                    className="min-h-[28px] text-left hover:text-white transition-colors"
                  >
                    Comedia romántica
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavSelect('seinen')}
                    className="min-h-[28px] text-left hover:text-white transition-colors"
                  >
                    Seinen destacados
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

        <div className="mt-8 flex flex-col items-start justify-between gap-2 border-t border-white/10 pt-6 text-xs text-gray-500 sm:mt-10 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Tenkai Vault. Todos los derechos reservados.</p>
          <p>Precios orientativos sujetos a disponibilidad en cada tienda oficial.</p>
        </div>
      </div>
    </footer>
  );
}
