import { useState, useRef, useEffect } from 'react';
import { ChevronDown, Menu, X, Bookmark, LogOut } from 'lucide-react';
import { REGIONS, RegionCode } from '../data/mangas';

export type NavSectionKey = 'inicio' | 'deportes' | 'shonen' | 'comparativas' | 'ofertas';

interface NavbarProps {
  region: RegionCode;
  onRegionChange: (region: RegionCode) => void;
  activeNav: NavSectionKey;
  onNavSelect: (section: NavSectionKey) => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  user: { name: string; email: string } | null;
  onLogout: () => void;
  savedCount: number;
  onOpenSaved: () => void;
}

const NAV_ITEMS: { key: NavSectionKey; label: string }[] = [
  { key: 'inicio', label: 'Inicio' },
  { key: 'deportes', label: 'Deportes' },
  { key: 'shonen', label: 'Shonen' },
  { key: 'comparativas', label: 'Comparativas' },
  { key: 'ofertas', label: 'Ofertas' },
];

export function Navbar({
  region,
  onRegionChange,
  activeNav,
  onNavSelect,
  onOpenAuth,
  user,
  onLogout,
  savedCount,
  onOpenSaved,
}: NavbarProps) {
  const [regionOpen, setRegionOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setRegionOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const currentRegion = REGIONS[region];

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0B14]/88 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:gap-6 sm:px-6 lg:px-8">
        {/* Zona Izquierda: Logo oficial + Tenkai Vault */}
        <button
          type="button"
          onClick={() => {
            onNavSelect('inicio');
            setMobileMenuOpen(false);
          }}
          className="flex items-center gap-2.5 shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded-lg pr-1"
        >
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-violet-400/30 bg-[#141126] shadow-[0_0_16px_rgba(124,58,237,0.35)]">
            <img
              src="./assets/aistudio/logo_tenkai_vault_png_7c621237.png"
              alt="Logo Tenkai Vault"
              className="h-full w-full object-cover"
            />
          </div>
          <span className="font-display text-lg font-extrabold tracking-wide text-white whitespace-nowrap shrink-0 sm:text-xl">
            Tenkai Vault
          </span>
        </button>

        {/* Zona Central: Enlaces interactivos (visible en escritorio lg+) */}
        <nav aria-label="Navegación principal" className="hidden lg:flex items-center gap-7">
          {NAV_ITEMS.map((item) => {
            const isActive = activeNav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onNavSelect(item.key)}
                className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded ${
                  isActive ? 'text-white' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                {item.label}
                <span
                  className={`absolute inset-x-0 -bottom-[2px] h-[2px] rounded-full bg-[#7C3AED] transition-transform duration-200 ${
                    isActive ? 'scale-x-100' : 'scale-x-0'
                  }`}
                />
              </button>
            );
          })}
        </nav>

        {/* Zona Derecha: Selector de País + Auth (tablet md+ y escritorio) */}
        <div className="hidden md:flex items-center gap-2.5 lg:gap-3 shrink-0">
          {/* Selector de Región */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setRegionOpen((prev) => !prev)}
              aria-expanded={regionOpen}
              aria-haspopup="listbox"
              className="flex min-h-[38px] items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md transition-colors hover:border-violet-400/40 hover:bg-white/[0.09] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              <span aria-hidden="true">{currentRegion.flag}</span>
              <span>{currentRegion.shortLabel}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-gray-400 transition-transform duration-200 ${
                  regionOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {regionOpen && (
              <div
                role="listbox"
                aria-label="Seleccionar país o moneda"
                className="absolute right-0 mt-2 w-60 rounded-xl border border-white/10 bg-[#121222]/95 p-1.5 shadow-2xl backdrop-blur-xl z-50"
              >
                {(Object.keys(REGIONS) as RegionCode[]).map((code) => {
                  const item = REGIONS[code];
                  const selected = code === region;
                  return (
                    <button
                      key={code}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onRegionChange(code);
                        setRegionOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs transition-colors ${
                        selected
                          ? 'bg-[#7C3AED]/25 text-white font-semibold'
                          : 'text-gray-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <span aria-hidden="true">{item.flag}</span>
                        <span>{item.label}</span>
                      </span>
                      <span className="font-mono-nums text-[11px] text-violet-300">
                        {item.currency}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {savedCount > 0 && (
            <button
              type="button"
              onClick={onOpenSaved}
              title="Ver mangas guardados en tu bóveda"
              className="flex min-h-[38px] items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-gray-200 transition-colors hover:border-violet-400/40 hover:text-white whitespace-nowrap shrink-0"
            >
              <Bookmark className="h-3.5 w-3.5 text-violet-400 fill-violet-400/30" />
              <span className="font-mono-nums">{savedCount}</span>
            </button>
          )}

          {user ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenSaved}
                className="flex min-h-[38px] items-center gap-2 rounded-full border border-violet-400/30 bg-[#7C3AED]/20 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#7C3AED]/35 whitespace-nowrap shrink-0"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#7C3AED] text-[10px] font-bold">
                  {user.name.charAt(0).toUpperCase()}
                </span>
                <span className="max-w-[96px] truncate">{user.name}</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-gray-400 transition-colors hover:text-white hover:bg-white/[0.08]"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-3 py-2 text-xs font-medium text-[#9CA3AF] transition-colors hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded-full"
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="rounded-full bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.4)] transition-all duration-200 hover:bg-[#6D28D9] hover:shadow-[0_0_26px_rgba(124,58,237,0.65)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                Registrarse
              </button>
            </div>
          )}

          {/* Botón hamburguesa en tablet (md hasta lg) para navegar por las secciones */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Cerrar navegación' : 'Abrir navegación'}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {/* Controles compactos en teléfonos (< md) */}
        <div className="flex items-center gap-2 md:hidden">
          {savedCount > 0 && (
            <button
              type="button"
              onClick={onOpenSaved}
              aria-label={`Ver ${savedCount} mangas guardados`}
              className="flex h-10 items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-2.5 text-xs font-medium text-white"
            >
              <Bookmark className="h-3.5 w-3.5 text-violet-400 fill-violet-400/30" />
              <span className="font-mono-nums">{savedCount}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const order: RegionCode[] = ['ES', 'MX', 'LATAM'];
              const next = order[(order.indexOf(region) + 1) % order.length];
              onRegionChange(next);
            }}
            aria-label="Cambiar país o moneda"
            className="flex h-10 items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-3 text-xs font-medium text-white whitespace-nowrap"
          >
            <span>{currentRegion.flag}</span>
            <span>{currentRegion.currency}</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Menú desplegable para teléfonos y tablets (< lg) */}
      {mobileMenuOpen && (
        <div className="border-t border-white/10 bg-[#0E0E1A]/98 px-4 py-4 backdrop-blur-xl lg:hidden">
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onNavSelect(item.key);
                  setMobileMenuOpen(false);
                }}
                className={`flex min-h-[44px] items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium text-left transition-colors ${
                  activeNav === item.key
                    ? 'bg-[#7C3AED]/20 text-white'
                    : 'text-gray-300 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          <div className="mt-4 border-t border-white/10 pt-4 md:hidden">
            <p className="mb-2 px-1 text-xs font-medium text-gray-400">Región y moneda</p>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(REGIONS) as RegionCode[]).map((code) => {
                const item = REGIONS[code];
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      onRegionChange(code);
                      setMobileMenuOpen(false);
                    }}
                    className={`min-h-[44px] rounded-xl border px-2 py-2 text-xs font-medium text-center transition-colors ${
                      region === code
                        ? 'border-[#7C3AED] bg-[#7C3AED]/20 text-white'
                        : 'border-white/10 bg-white/[0.03] text-gray-300'
                    }`}
                  >
                    {item.flag} {item.code}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2 border-t border-white/10 pt-4 md:hidden">
            {user ? (
              <div className="flex w-full items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onOpenSaved();
                    setMobileMenuOpen(false);
                  }}
                  className="min-h-[44px] flex-1 rounded-full bg-[#7C3AED] px-4 py-2.5 text-xs font-semibold text-white"
                >
                  Mi Bóveda ({savedCount} guardados)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onLogout();
                    setMobileMenuOpen(false);
                  }}
                  aria-label="Cerrar sesión"
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-gray-300"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onOpenAuth('login');
                    setMobileMenuOpen(false);
                  }}
                  className="min-h-[44px] flex-1 rounded-full border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-white"
                >
                  Iniciar sesión
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenAuth('register');
                    setMobileMenuOpen(false);
                  }}
                  className="min-h-[44px] flex-1 rounded-full bg-[#7C3AED] px-4 py-2.5 text-xs font-semibold text-white"
                >
                  Registrarse
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
