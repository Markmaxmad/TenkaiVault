import { NavSectionKey } from './Navbar';

export type LegalTopic = 'aviso' | 'privacidad' | 'terminos';

interface FooterProps {
  onNavSelect: (section: NavSectionKey) => void;
  onOpenLegal: (topic: LegalTopic) => void;
  onOpenGuides: () => void;
}

export function Footer({ onNavSelect, onOpenLegal, onOpenGuides }: FooterProps) {
  return (
    <footer className="border-t border-white/10 bg-[#080810]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-[1.3fr_1fr] md:items-start">
          {/* Logo y descripción editorial de Tenkai Vault */}
          <div className="max-w-md">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-violet-400/30 bg-[#141126] shadow-[0_0_18px_rgba(124,58,237,0.3)]">
                <img
                  src="./assets/aistudio/logo_tenkai_vault_png_7c621237.png"
                  alt="Logo Tenkai Vault"
                  className="h-full w-full object-cover"
                />
              </div>
              <span className="font-display text-2xl font-extrabold tracking-wide text-white">
                Tenkai Vault
              </span>
            </div>

            <p className="mt-3.5 text-xs leading-relaxed text-[#9CA3AF] sm:text-sm">
              Tu bóveda digital para descubrir, comparar precios y armar tu colección de mangas de
              Deportes (Spokon) y Shonen en librerías oficiales de España, México y Latinoamérica.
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
                    onClick={() => onNavSelect('ofertas')}
                    className="min-h-[28px] text-left hover:text-white transition-colors"
                  >
                    Mejores Ofertas
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-white">
                Información
              </h4>
              <ul className="mt-3 space-y-2.5 text-xs text-[#9CA3AF]">
                <li>
                  <button
                    type="button"
                    onClick={onOpenGuides}
                    className="min-h-[28px] text-left hover:text-white transition-colors"
                  >
                    Guías de Compra
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenLegal('terminos')}
                    className="min-h-[28px] text-left hover:text-white transition-colors"
                  >
                    Términos de Uso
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
          <p>© {new Date().getFullYear()} Tenkai Vault. Hecho para lectores y coleccionistas de manga.</p>
          <p>Portadas e información de catálogo sincronizadas con Tenrai API.</p>
        </div>
      </div>
    </footer>
  );
}
