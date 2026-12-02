import { useState, useRef, useEffect, useId, useMemo } from 'react';
import {
  Bookmark,
  ChevronDown,
  Clock,
  Flame,
  Loader2,
  LogOut,
  Menu,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { REGIONS, SERIES_METADATA } from '../data/mangas.js';
import { searchMangaCatalog } from '../lib/mangaSearch';
import { TRENDING_SEARCHES } from '../lib/recentSearches';
import {
  appendImageProxyFallbacks,
  fetchVolumeCover,
  getCachedCatalogBookCover,
  VolumeCoverResult,
} from '../services/coverService';
import {
  Genre,
  MangaItem,
  RegionCode,
  SeriesMetadata,
  UserProfile,
} from '../types/manga';

export type NavSectionKey =
  | 'inicio'
  | 'deportes'
  | 'shonen'
  | 'comedia-romantica'
  | 'seinen'
  | 'como-funciona'
  | 'guias';

export type SearchScope = 'Todos' | Genre;

interface NavbarProps {
  region: RegionCode;
  onRegionChange: (region: RegionCode) => void;
  activeNav: NavSectionKey;
  onNavSelect: (section: NavSectionKey) => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  user: UserProfile | null;
  onLogout: () => void;
  savedCount: number;
  onOpenVault: () => void;
  mangas: MangaItem[];
  liveCovers: Record<number, string>;
  liveCatalogCovers?: Record<number, string>;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchScope: SearchScope;
  onSearchScopeChange: (scope: SearchScope) => void;
  onSubmitSearch: (queryText: string) => void;
  onSelectSuggestion: (seriesTitle: string) => void;
  onClearSearch: () => void;
  recentSearches: string[];
  onClearRecentSearches: () => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  forceOpenNonce?: number;
}

const NAV_ITEMS: { key: NavSectionKey; label: string }[] = [
  { key: 'inicio', label: 'Inicio' },
  { key: 'como-funciona', label: 'Cómo funciona' },
  { key: 'guias', label: 'Guías' },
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
  onOpenVault,
  mangas,
  liveCovers,
  liveCatalogCovers = {},
  searchQuery,
  onSearchChange,
  searchScope,
  onSearchScopeChange,
  onSubmitSearch,
  onSelectSuggestion,
  onClearSearch,
  recentSearches,
  onClearRecentSearches,
  searchInputRef: externalInputRef,
  forceOpenNonce = 0,
}: NavbarProps) {
  const [regionOpen, setRegionOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [thumbAttempts, setThumbAttempts] = useState<Record<string, number>>({});
  const [previewCover, setPreviewCover] = useState<VolumeCoverResult | null>(null);
  const [previewAttemptIdx, setPreviewAttemptIdx] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);

  const regionDropdownRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const desktopMenuRef = useRef<HTMLDivElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const scopeRef = useRef<HTMLDivElement>(null);
  const internalInputRef = useRef<HTMLInputElement>(null);
  const inputRef = externalInputRef ?? internalInputRef;
  const listboxId = useId();
  const menuPopoverId = useId();

  const scopedMangas = useMemo(() => {
    if (searchScope === 'Todos') return mangas;
    return mangas.filter((m) => m.genre === searchScope);
  }, [mangas, searchScope]);

  const catalogSearch = useMemo(
    () => searchMangaCatalog(searchQuery, scopedMangas),
    [searchQuery, scopedMangas]
  );

  const popularFallbackSuggestions = useMemo(() => {
    const bySeries = new Map<
      string,
      {
        seriesId: string;
        seriesTitle: string;
        malId: number;
        cover: string;
        genre: Genre;
        subgenre: string;
        author: string;
        popularity: number;
        editions: Set<string>;
        volumes: Set<number>;
      }
    >();

    for (const item of scopedMangas) {
      const existing = bySeries.get(item.seriesId);
      if (existing) {
        existing.editions.add(item.editionName);
        existing.volumes.add(item.volumeNumber);
        if (item.popularity > existing.popularity) existing.popularity = item.popularity;
      } else {
        bySeries.set(item.seriesId, {
          seriesId: item.seriesId,
          seriesTitle: item.seriesTitle,
          malId: item.malId,
          cover: item.cover,
          genre: item.genre,
          subgenre: item.subgenre,
          author: item.author,
          popularity: item.popularity,
          editions: new Set([item.editionName]),
          volumes: new Set([item.volumeNumber]),
        });
      }
    }

    const metaDict = SERIES_METADATA as Record<string, SeriesMetadata>;

    return [...bySeries.values()]
      .sort((a, b) => b.popularity - a.popularity)
      .slice(0, 6)
      .map((entry) => ({
        seriesId: entry.seriesId,
        seriesTitle: entry.seriesTitle,
        matchedAlias: undefined as string | undefined,
        malId: entry.malId,
        cover: entry.cover,
        genre: entry.genre,
        subgenre: entry.subgenre,
        author: entry.author,
        releaseYear: metaDict[entry.seriesId]?.releaseYear ?? null,
        editionCount: entry.editions.size,
        volumeCount: entry.volumes.size,
      }));
  }, [scopedMangas]);

  const isQueryEmpty = searchQuery.trim().length === 0;
  const suggestions = isQueryEmpty ? popularFallbackSuggestions : catalogSearch.suggestions;
  const showAllScopesRow =
    searchQuery.trim().length >= 2 &&
    catalogSearch.suggestions.length === 0 &&
    searchScope !== 'Todos';
  const showExternalRow =
    searchQuery.trim().length >= 2 && catalogSearch.suggestions.length === 0;
  const allScopesOptionIdx = suggestions.length;
  const externalOptionIdx = suggestions.length + (showAllScopesRow ? 1 : 0);
  const totalOptions = suggestions.length + (showAllScopesRow ? 1 : 0) + (showExternalRow ? 1 : 0);

  useEffect(() => {
    setActiveIndex(-1);
  }, [searchQuery, searchScope]);

  const previewCoverChain = useMemo(() => {
    if (!previewCover) return [];
    return appendImageProxyFallbacks([
      previewCover.coverUrl,
      ...(previewCover.fallbackUrls || []),
    ]);
  }, [previewCover]);

  useEffect(() => {
    setPreviewAttemptIdx(0);
    setBrokenThumbs((prev) => {
      if (!prev.__external__ && !prev.__preview__) return prev;
      const next = { ...prev };
      delete next.__external__;
      delete next.__preview__;
      return next;
    });
  }, [previewCoverChain]);

  // Debounce de 400 ms + AbortController para precargar la portada exacta del tomo al escribir
  useEffect(() => {
    const clean = searchQuery.trim();
    const reqVol = catalogSearch.parsed.requestedVolume;
    const shouldPreview =
      clean.length >= 2 && (reqVol !== null || catalogSearch.suggestions.length === 0);

    if (!shouldPreview) {
      setPreviewCover(null);
      setPreviewLoading(false);
      return;
    }

    const controller = new AbortController();
    setPreviewLoading(true);

    const timer = window.setTimeout(async () => {
      try {
        const targetTitle = catalogSearch.suggestions[0]?.seriesTitle || clean;
        const res = await fetchVolumeCover(targetTitle, reqVol, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setPreviewCover(res);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setPreviewCover(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setPreviewLoading(false);
        }
      }
    }, 400);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, catalogSearch.parsed.requestedVolume, catalogSearch.suggestions]);

  // Al pulsar "Buscar un manga" en portada, enfoca y abre el buscador del encabezado
  useEffect(() => {
    if (forceOpenNonce <= 0) return;
    setDropdownOpen(true);
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 120);
  }, [forceOpenNonce, inputRef]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      const target = e.target as Node;
      if (regionDropdownRef.current && !regionDropdownRef.current.contains(target)) {
        setRegionOpen(false);
      }
      const insideMobileMenu = mobileMenuRef.current?.contains(target) ?? false;
      const insideDesktopMenu = desktopMenuRef.current?.contains(target) ?? false;
      if (!insideMobileMenu && !insideDesktopMenu) {
        setMenuOpen(false);
      }
      if (scopeRef.current && !scopeRef.current.contains(target)) {
        setScopeOpen(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setDropdownOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setScopeOpen(false);
        setRegionOpen(false);
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = searchQuery.trim();
    if (!clean) {
      setDropdownOpen(true);
      inputRef.current?.focus();
      return;
    }

    if (activeIndex >= 0 && activeIndex < suggestions.length) {
      const picked = suggestions[activeIndex];
      const reqVol = catalogSearch.parsed.requestedVolume;
      setDropdownOpen(false);
      onSelectSuggestion(
        reqVol !== null ? `${picked.seriesTitle} tomo ${reqVol}` : picked.seriesTitle
      );
      return;
    }

    if (showAllScopesRow && activeIndex === allScopesOptionIdx) {
      onSearchScopeChange('Todos');
      return;
    }

    setDropdownOpen(false);
    onSubmitSearch(clean);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setDropdownOpen(false);
      setActiveIndex(-1);
      return;
    }

    if (!dropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      if (totalOptions > 0) setDropdownOpen(true);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalOptions > 0) {
        setActiveIndex((prev) => (prev + 1) % totalOptions);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalOptions > 0) {
        setActiveIndex((prev) => (prev <= 0 ? totalOptions - 1 : prev - 1));
      }
    }
  };

  const activeDescendantId =
    dropdownOpen && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;
  const currentRegion = REGIONS[region];

  const renderHamburgerMenu = (keySuffix: string) => (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          setDropdownOpen(false);
          setScopeOpen(false);
          setMenuOpen((prev) => !prev);
        }}
        aria-expanded={menuOpen}
        aria-controls={`${menuPopoverId}-${keySuffix}`}
        aria-label={menuOpen ? 'Cerrar menú de secciones' : 'Abrir menú de secciones'}
        title="Secciones"
        className={`flex items-center justify-center border border-white/10 bg-white/[0.04] text-gray-200 transition-colors hover:bg-white/10 hover:text-white shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
          keySuffix === 'searchbar' ? 'h-11 w-11 rounded-xl' : 'h-9 w-9 rounded-lg'
        }`}
      >
        {menuOpen ? (
          <X className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Menu className="h-4 w-4" aria-hidden="true" />
        )}
      </button>

      {menuOpen && (
        <nav
          id={`${menuPopoverId}-${keySuffix}`}
          aria-label="Navegación principal"
          className="absolute left-0 top-full z-50 mt-2 w-56 rounded-xl border border-white/12 bg-[#121222]/98 p-1.5 shadow-2xl backdrop-blur-xl"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeNav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onNavSelect(item.key);
                  setMenuOpen(false);
                }}
                className={`flex min-h-[38px] w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors ${
                  isActive
                    ? 'bg-[#7C3AED]/25 text-white'
                    : 'text-gray-300 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );

  return (
    <header className="navbar sticky top-0 z-40 border-b border-white/10 bg-[#0B0B14]/95 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-2.5 px-4 py-2.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:gap-4 lg:py-3 xl:gap-5">
        {/* Izquierda: Logotipo SOLO a la izquierda */}
        <div className="flex items-center justify-between gap-2 lg:shrink-0">
          <button
            type="button"
            onClick={() => {
              onNavSelect('inicio');
              setMenuOpen(false);
            }}
            className="flex items-center gap-2 shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] rounded-lg"
          >
            <img
              src="./assets/aistudio/logo_tenkai_vault_png_7c621237.png"
              alt="Logo Tenkai Vault"
              className="h-8 w-auto shrink-0 object-contain bg-transparent sm:h-9"
            />
            <span className="font-display text-lg font-extrabold tracking-wide text-white whitespace-nowrap shrink-0 sm:text-xl">
              Tenkai Vault
            </span>
          </button>

          {/* Controles compactos en móvil (< lg): Tres rayas al lado de Mi Vault + Región + Entrar */}
          <div className="flex items-center gap-1.5 shrink-0 lg:hidden" ref={mobileMenuRef}>
            {renderHamburgerMenu('mobile')}

            <button
              type="button"
              onClick={() => {
                if (user) onOpenVault();
                else onOpenAuth('login');
              }}
              aria-label={user ? `Abrir Mi Vault (${savedCount})` : 'Mi Vault (iniciar sesión)'}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              <Bookmark className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
              <span className="hidden sm:inline">Mi Vault</span>
              {user && <span className="font-mono-nums text-violet-300">{savedCount}</span>}
            </button>

            <button
              type="button"
              onClick={() => {
                const order: RegionCode[] = ['ES', 'MX', 'LATAM'];
                const next = order[(order.indexOf(region) + 1) % order.length];
                onRegionChange(next);
              }}
              aria-label="Cambiar país o moneda"
              className="flex h-9 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              <span>{currentRegion.flag}</span>
              <span>{currentRegion.code === 'LATAM' ? 'USD' : currentRegion.code}</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={onLogout}
                aria-label="Cerrar sesión"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-gray-300"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="flex h-9 items-center rounded-lg bg-[#7C3AED] px-3 text-xs font-semibold text-white whitespace-nowrap shrink-0"
              >
                Entrar
              </button>
            )}
          </div>
        </div>

        {/* Centro: Contenedor de búsqueda centrado y amplio, con menú hamburguesa fuera a la izquierda de 'Todos' */}
        <div className="flex w-full min-w-0 items-center justify-center gap-2.5 lg:flex-1 lg:px-2">
          <div className="flex w-full max-w-[820px] xl:max-w-[880px] items-center gap-2.5">
            {/* Botón de tres rayas fuera de la barra pero adyacente a 'Todos' */}
            <div className="shrink-0 hidden lg:block" ref={desktopMenuRef}>
              {renderHamburgerMenu('searchbar')}
            </div>

            <div ref={searchContainerRef} className="relative min-w-0 flex-1">
              <form
                onSubmit={handleFormSubmit}
                role="search"
                aria-label="Buscar mangas en Tenkai Vault"
                className="flex h-11 w-full items-stretch rounded-xl border border-white/15 bg-[#151526] shadow-inner transition-colors focus-within:border-[#7C3AED] focus-within:ring-2 focus-within:ring-[#7C3AED]/40"
              >
                {/* Selector de categoría */}
                <div ref={scopeRef} className="relative flex shrink-0 border-r border-white/15">
                  <button
                    type="button"
                    onClick={() => {
                      setDropdownOpen(false);
                      setMenuOpen(false);
                      setScopeOpen((prev) => !prev);
                    }}
                    aria-expanded={scopeOpen}
                    aria-haspopup="listbox"
                    className="flex h-full items-center gap-1.5 rounded-l-xl bg-white/[0.04] px-3 text-xs font-semibold text-gray-200 transition-colors hover:bg-white/[0.08] hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
                  >
                <span className="max-w-[110px] truncate">{searchScope}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform ${
                    scopeOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {scopeOpen && (
                <div
                  role="listbox"
                  aria-label="Filtrar categoría de manga"
                  className="absolute left-0 top-full z-50 mt-1.5 w-48 rounded-xl border border-white/12 bg-[#121222]/98 p-1 shadow-2xl backdrop-blur-xl"
                >
                  {(
                    ['Todos', 'Deportes', 'Shonen', 'Comedia romántica', 'Seinen'] as SearchScope[]
                  ).map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      role="option"
                      aria-selected={searchScope === scope}
                      onClick={() => {
                        onSearchScopeChange(scope);
                        setScopeOpen(false);
                        inputRef.current?.focus();
                      }}
                      className={`flex w-full items-center rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                        searchScope === scope
                          ? 'bg-[#7C3AED]/25 font-semibold text-white'
                          : 'text-gray-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      {scope}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Input principal sin recortes de texto */}
            <div className="relative flex min-w-0 flex-1 items-center">
              <label htmlFor="tenkai-header-search" className="sr-only">
                Buscar manga, serie o tomo en Tenkai Vault
              </label>
              <input
                id="tenkai-header-search"
                ref={inputRef}
                type="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={dropdownOpen && totalOptions > 0}
                aria-controls={listboxId}
                aria-activedescendant={activeDescendantId}
                value={searchQuery}
                onFocus={() => {
                  setScopeOpen(false);
                  setMenuOpen(false);
                  setDropdownOpen(true);
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  onSearchChange(val);
                  setDropdownOpen(true);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Buscar manga, serie o tomo..."
                className={`h-full w-full min-w-0 bg-transparent pl-3.5 text-sm text-white placeholder-[#9CA3AF] focus:outline-none [&::-webkit-search-cancel-button]:appearance-none ${
                  searchQuery ? 'pr-8' : 'pr-3'
                }`}
              />

              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    onClearSearch();
                    setDropdownOpen(false);
                    inputRef.current?.focus();
                  }}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Botón lupa */}
            <button
              type="submit"
              aria-label="Buscar manga"
              className="flex shrink-0 items-center justify-center rounded-r-xl px-4 text-gray-300 transition-colors hover:bg-[#7C3AED] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          {/* Región viva accesible */}
          <p className="sr-only" aria-live="polite">
            {searchQuery.trim().length >= 1
              ? suggestions.length > 0
                ? `${suggestions.length} serie(s) de manga coinciden con ${searchQuery}. Usa las flechas para elegir.`
                : `Sin coincidencias directas en el catálogo para ${searchQuery}.`
              : ''}
          </p>

          {/* Desplegable de búsquedas recientes, tendencias y sugerencias al abrir el buscador */}
          {dropdownOpen && (totalOptions > 0 || isQueryEmpty) && (
            <ul
              id={listboxId}
              role="listbox"
              aria-label="Sugerencias de mangas"
              className="absolute left-0 right-0 z-50 mt-2 max-h-[420px] overflow-y-auto rounded-xl border border-white/15 bg-[#121224]/98 p-2 shadow-[0_24px_56px_rgba(0,0,0,0.85)] backdrop-blur-xl"
            >
              {isQueryEmpty && (
                <li
                  role="presentation"
                  className="mb-2 space-y-2.5 border-b border-white/10 px-2 pb-3 pt-1"
                >
                  {recentSearches.length > 0 && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          <span>Búsquedas recientes</span>
                        </span>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            onClearRecentSearches();
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-400 transition-colors hover:text-white"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          <span>Limpiar</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {recentSearches.map((term) => (
                          <button
                            key={`recent-${term}`}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setDropdownOpen(false);
                              onSubmitSearch(term);
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-gray-200 transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/25 hover:text-white"
                          >
                            <span>{term}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                      <Flame className="h-3 w-3 text-amber-400" aria-hidden="true" />
                      <span>Tendencias del momento</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {TRENDING_SEARCHES.map((trend) => (
                        <button
                          key={`trend-${trend}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setDropdownOpen(false);
                            onSelectSuggestion(trend);
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-[#7C3AED]/15 px-2.5 py-1 text-xs font-semibold text-violet-100 transition-colors hover:border-violet-400 hover:bg-[#7C3AED]/35 hover:text-white"
                        >
                          <span>{trend}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </li>
              )}

              {isQueryEmpty && (
                <li
                  role="presentation"
                  className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400"
                >
                  Más comparados{searchScope !== 'Todos' ? ` en ${searchScope}` : ''}
                </li>
              )}

              {suggestions.map((item, idx) => {
                const isActive = idx === activeIndex;
                const reqVol = catalogSearch.parsed.requestedVolume;
                const useVolumePreview =
                  idx === 0 &&
                  reqVol !== null &&
                  previewCover &&
                  previewCover.source !== 'fallback' &&
                  previewCoverChain.length > 0;
                const catalogNumericId = item.seriesId.startsWith('catalog-')
                  ? Number(item.seriesId.replace('catalog-', ''))
                  : null;
                const resolvedPreviewSrc = useVolumePreview
                  ? previewCoverChain[previewAttemptIdx] || ''
                  : '';
                const seriesFallbackList = appendImageProxyFallbacks([
                  liveCovers[item.malId],
                  catalogNumericId ? liveCatalogCovers[catalogNumericId] : null,
                  item.cover,
                  catalogNumericId ? getCachedCatalogBookCover(catalogNumericId) : null,
                ]);
                const seriesAttempt = thumbAttempts[item.seriesId] || 0;
                const seriesFallbackSrc = seriesFallbackList[seriesAttempt] || '';
                const coverSrc = resolvedPreviewSrc || seriesFallbackSrc;
                const thumbBroken = brokenThumbs[item.seriesId];
                const handleSuggestionImgFail = () => {
                  if (useVolumePreview && previewAttemptIdx + 1 < previewCoverChain.length) {
                    setPreviewAttemptIdx((prev) => prev + 1);
                  } else if (seriesAttempt + 1 < seriesFallbackList.length) {
                    setThumbAttempts((prev) => ({
                      ...prev,
                      [item.seriesId]: seriesAttempt + 1,
                    }));
                  } else {
                    setBrokenThumbs((prev) => ({ ...prev, [item.seriesId]: true }));
                  }
                };
                return (
                  <li
                    key={item.seriesId}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={isActive}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setDropdownOpen(false);
                      onSelectSuggestion(
                        reqVol !== null ? `${item.seriesTitle} tomo ${reqVol}` : item.seriesTitle
                      );
                    }}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 transition-colors ${
                      isActive ? 'bg-[#7C3AED]/30 text-white' : 'hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {idx === 0 && reqVol !== null && previewLoading ? (
                        <div className="flex h-12 w-9 shrink-0 items-center justify-center rounded border border-violet-400/30 bg-[#1B1333] text-violet-300">
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        </div>
                      ) : coverSrc && !thumbBroken ? (
                        <img
                          src={coverSrc}
                          alt=""
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          onLoad={(e) => {
                            const { naturalWidth, naturalHeight } = e.currentTarget;
                            if (naturalWidth < 80 || naturalHeight < 80) {
                              handleSuggestionImgFail();
                            }
                          }}
                          onError={handleSuggestionImgFail}
                          className="h-12 w-9 shrink-0 rounded border border-white/10 object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-9 shrink-0 items-center justify-center rounded border border-white/10 bg-[#1B1333] p-0.5 text-center text-[7px] font-bold uppercase leading-tight text-violet-200">
                          <span className="line-clamp-3">{item.seriesTitle}</span>
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-bold text-white">
                            {item.seriesTitle}
                          </span>
                          {reqVol !== null && (
                            <span className="rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200 whitespace-nowrap">
                              Tomo #{reqVol}
                            </span>
                          )}
                          {item.releaseYear && (
                            <span className="font-mono-nums text-[11px] font-medium text-gray-400">
                              ({item.releaseYear})
                            </span>
                          )}
                          <span className="rounded-md border border-violet-400/30 bg-[#7C3AED]/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200 whitespace-nowrap">
                            {item.genre}
                          </span>
                          {item.matchedAlias && (
                            <span className="text-[11px] font-medium text-violet-300">
                              · Alias: {item.matchedAlias}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[#9CA3AF]">
                          Mangaka: {item.author} · {item.subgenre}
                        </p>
                      </div>
                    </div>

                    <span className="shrink-0 text-right text-xs font-medium text-violet-200 whitespace-nowrap">
                      {item.seriesId.startsWith('catalog-')
                        ? reqVol !== null
                          ? `Abrir Tomo #${reqVol}`
                          : 'Elegir tomo y tiendas'
                        : `${item.editionCount} ${item.editionCount === 1 ? 'ed.' : 'eds.'} · ${item.volumeCount} ${item.volumeCount === 1 ? 'tomo' : 'tomos'}`}
                    </span>
                  </li>
                );
              })}

              {showAllScopesRow && (
                <li
                  id={`${listboxId}-opt-${allScopesOptionIdx}`}
                  role="option"
                  aria-selected={activeIndex === allScopesOptionIdx}
                  onMouseEnter={() => setActiveIndex(allScopesOptionIdx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onSearchScopeChange('Todos');
                    inputRef.current?.focus();
                  }}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-xs transition-colors ${
                    activeIndex === allScopesOptionIdx
                      ? 'bg-[#7C3AED]/30 text-white'
                      : 'hover:bg-white/[0.07]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5 font-medium text-gray-200">
                    <Search className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
                    <span className="truncate">
                      Sin resultados en {searchScope} —{' '}
                      <strong className="text-white">
                        Buscar “{searchQuery.trim()}” en todos los géneros
                      </strong>
                    </span>
                  </span>
                </li>
              )}

              {showExternalRow && (
                <li
                  id={`${listboxId}-opt-${externalOptionIdx}`}
                  role="option"
                  aria-selected={activeIndex === externalOptionIdx}
                  onMouseEnter={() => setActiveIndex(externalOptionIdx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setDropdownOpen(false);
                    onSubmitSearch(searchQuery.trim());
                  }}
                  className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-xs transition-colors ${
                    activeIndex === externalOptionIdx
                      ? 'bg-[#7C3AED]/30 text-white'
                      : 'hover:bg-white/[0.07]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5 font-medium text-violet-200">
                    {previewLoading ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-violet-400" aria-hidden="true" />
                    ) : previewCoverChain[previewAttemptIdx] && !brokenThumbs['__external__'] ? (
                      <img
                        src={previewCoverChain[previewAttemptIdx]}
                        alt=""
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        onLoad={(e) => {
                          const { naturalWidth, naturalHeight } = e.currentTarget;
                          if (naturalWidth < 80 || naturalHeight < 80) {
                            if (previewAttemptIdx + 1 < previewCoverChain.length) {
                              setPreviewAttemptIdx((prev) => prev + 1);
                            } else {
                              setBrokenThumbs((prev) => ({ ...prev, __external__: true }));
                            }
                          }
                        }}
                        onError={() => {
                          if (previewAttemptIdx + 1 < previewCoverChain.length) {
                            setPreviewAttemptIdx((prev) => prev + 1);
                          } else {
                            setBrokenThumbs((prev) => ({ ...prev, __external__: true }));
                          }
                        }}
                        className="h-10 w-7 shrink-0 rounded border border-white/15 object-cover"
                      />
                    ) : (
                      <Sparkles className="h-4 w-4 shrink-0 text-violet-400" aria-hidden="true" />
                    )}
                    <span className="truncate">
                      Buscar portada, ediciones y tiendas para{' '}
                      <strong className="text-white">“{searchQuery.trim()}”</strong>
                    </span>
                  </span>
                </li>
              )}
            </ul>
          )}
            </div>
          </div>
        </div>

        {/* Derecha en escritorio (lg+): [Mi Vault] | Acceso | Región */}
        <div className="hidden lg:flex lg:items-center lg:justify-end lg:gap-1.5 lg:shrink-0">
          <button
            type="button"
            onClick={() => {
              if (user) onOpenVault();
              else onOpenAuth('register');
            }}
            className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-gray-200 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
          >
            <Bookmark
              className={`h-3.5 w-3.5 ${user ? 'fill-violet-300 text-violet-300' : 'text-violet-300'}`}
              aria-hidden="true"
            />
            <span>Mi Vault</span>
            {user && (
              <span className="font-mono-nums text-violet-300">({savedCount})</span>
            )}
          </button>

          <span aria-hidden="true" className="h-4 w-px bg-white/15 shrink-0" />

          {user ? (
            <div className="flex items-center gap-2 shrink-0">
              <span className="max-w-[100px] truncate text-xs font-medium text-gray-300">
                {user.name}
              </span>
              <button
                type="button"
                onClick={onLogout}
                title={`Cerrar sesión (${user.name})`}
                aria-label="Cerrar sesión"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-gray-300 transition-colors hover:bg-white/10 hover:text-white shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="h-9 rounded-lg px-2.5 text-xs font-semibold text-gray-200 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
              >
                <span className="2xl:hidden">Entrar</span>
                <span className="hidden 2xl:inline">Iniciar sesión</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="h-9 rounded-lg bg-[#7C3AED] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#6D28D9] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                Registrarse
              </button>
            </div>
          )}

          {/* Selector de Región compacto */}
          <div className="relative shrink-0" ref={regionDropdownRef}>
            <button
              type="button"
              onClick={() => setRegionOpen((prev) => !prev)}
              aria-expanded={regionOpen}
              aria-haspopup="listbox"
              aria-label={`Región actual: ${currentRegion.label}`}
              className="flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-gray-200 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
            >
              <span aria-hidden="true">{currentRegion.flag}</span>
              <span>{currentRegion.code === 'LATAM' ? 'USD' : currentRegion.code}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-gray-400 transition-transform duration-200 ${
                  regionOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {regionOpen && (
              <div
                role="listbox"
                aria-label="Seleccionar país o moneda"
                className="absolute right-0 mt-2 w-60 rounded-xl border border-white/10 bg-[#121222]/98 p-1.5 shadow-2xl backdrop-blur-xl z-50"
              >
                {(['ES', 'MX', 'LATAM'] as RegionCode[]).map((code) => {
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
        </div>
      </div>
    </header>
  );
}
