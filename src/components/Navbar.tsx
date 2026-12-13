import { useState, useRef, useEffect, useId, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bookmark,
  ChevronDown,
  Clock,
  Flame,
  Loader2,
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
  fetchVolumeCover,
  getCachedCatalogBookCover,
  VolumeCoverResult,
} from '../services/coverService';
import { ImageWithFallback } from './ImageWithFallback';
import {
  Genre,
  MangaItem,
  RegionCode,
  SeriesMetadata,
  UserProfile,
} from '../types/manga';

export type NavSectionKey =
  | 'inicio'
  | 'catalogo'
  | 'deportes'
  | 'shonen'
  | 'comedia-romantica'
  | 'seinen'
  | 'como-funciona'
  | 'guias';

interface NavbarProps {
  region: RegionCode;
  onRegionChange: (region: RegionCode) => void;
  activeNav: NavSectionKey;
  onNavSelect: (section: NavSectionKey) => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  user: UserProfile | null;
  savedCount: number;
  vaultSyncPending?: boolean;
  onOpenVault: () => void;
  mangas: MangaItem[];
  liveCovers: Record<number, string>;
  liveCatalogCovers?: Record<number, string>;
  searchQuery: string;
  onSearchChange: (q: string) => void;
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
  { key: 'catalogo', label: 'Catálogo' },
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
  savedCount,
  vaultSyncPending = false,
  onOpenVault,
  mangas,
  liveCovers,
  liveCatalogCovers = {},
  searchQuery,
  onSearchChange,
  onSubmitSearch,
  onSelectSuggestion,
  onClearSearch,
  recentSearches,
  onClearRecentSearches,
  searchInputRef: externalInputRef,
  forceOpenNonce = 0,
}: NavbarProps) {
  const [regionOpen, setRegionOpen] = useState(false);
  const [esUnavailableNotice, setEsUnavailableNotice] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [previewCover, setPreviewCover] = useState<VolumeCoverResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : true
  );
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileHeaderHidden, setMobileHeaderHidden] = useState(false);

  const regionDropdownRef = useRef<HTMLDivElement>(null);
  const mobileRegionDropdownRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const desktopMenuRef = useRef<HTMLDivElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const mobileSearchToggleRef = useRef<HTMLButtonElement>(null);
  const internalInputRef = useRef<HTMLInputElement>(null);
  const lastScrollYRef = useRef(0);
  const inputRef = externalInputRef ?? internalInputRef;
  const listboxId = useId();
  const menuPopoverId = useId();

  const catalogSearch = useMemo(
    () => searchMangaCatalog(searchQuery, mangas),
    [searchQuery, mangas]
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

    for (const item of mangas) {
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
        publicationStatus: metaDict[entry.seriesId]?.publicationStatus,
        editionCount: entry.editions.size,
        volumeCount: entry.volumes.size,
      }));
  }, [mangas]);

  const isQueryEmpty = searchQuery.trim().length === 0;
  const suggestions = isQueryEmpty ? popularFallbackSuggestions : catalogSearch.suggestions;
  const showExternalRow =
    searchQuery.trim().length >= 2 && catalogSearch.suggestions.length === 0;
  const externalOptionIdx = suggestions.length;
  const totalOptions = suggestions.length + (showExternalRow ? 1 : 0);

  useEffect(() => {
    setActiveIndex(-1);
  }, [searchQuery]);

  const previewUrls = useMemo(() => {
    if (!previewCover) return [];
    return [previewCover.coverUrl, ...(previewCover.fallbackUrls || [])].filter(Boolean);
  }, [previewCover]);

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

  // Detecta si estamos en escritorio (lg+) o vista móvil/tablet (< 1024px)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const syncBreakpoint = () => {
      const desktop = mq.matches;
      setIsDesktop(desktop);
      if (desktop) {
        setMobileSearchOpen(false);
        setMobileHeaderHidden(false);
      }
    };
    syncBreakpoint();
    mq.addEventListener('change', syncBreakpoint);
    return () => mq.removeEventListener('change', syncBreakpoint);
  }, []);

  // Ocultar suavemente el encabezado al bajar en teléfono y mostrarlo al subir
  useEffect(() => {
    if (isDesktop) {
      setMobileHeaderHidden(false);
      return;
    }

    lastScrollYRef.current = Math.max(0, window.scrollY || 0);

    const handleScroll = () => {
      const currentY = Math.max(0, window.scrollY || 0);
      if (menuOpen || regionOpen || dropdownOpen || mobileSearchOpen) {
        setMobileHeaderHidden(false);
        lastScrollYRef.current = currentY;
        return;
      }

      const delta = currentY - lastScrollYRef.current;
      if (currentY <= 56) {
        setMobileHeaderHidden(false);
        lastScrollYRef.current = currentY;
      } else if (delta > 8) {
        setMobileHeaderHidden(true);
        lastScrollYRef.current = currentY;
      } else if (delta < -6) {
        setMobileHeaderHidden(false);
        lastScrollYRef.current = currentY;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isDesktop, menuOpen, regionOpen, dropdownOpen, mobileSearchOpen]);

  // Al pulsar "Buscar un manga" en portada o corregir búsqueda, abre y enfoca el buscador
  useEffect(() => {
    if (forceOpenNonce <= 0) return;
    setMobileHeaderHidden(false);
    if (!isDesktop) {
      setMobileSearchOpen(true);
    }
    setDropdownOpen(true);
    window.setTimeout(() => {
      inputRef.current?.focus();
    }, 150);
  }, [forceOpenNonce, inputRef, isDesktop]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      const target = e.target as Node;
      const insideDesktopRegion = regionDropdownRef.current?.contains(target) ?? false;
      const insideMobileRegion = mobileRegionDropdownRef.current?.contains(target) ?? false;
      if (!insideDesktopRegion && !insideMobileRegion) {
        setRegionOpen(false);
        setEsUnavailableNotice(false);
      }
      const insideMobileMenu = mobileMenuRef.current?.contains(target) ?? false;
      const insideDesktopMenu = desktopMenuRef.current?.contains(target) ?? false;
      if (!insideMobileMenu && !insideDesktopMenu) {
        setMenuOpen(false);
      }
      const insideSearch = searchContainerRef.current?.contains(target) ?? false;
      const insideToggle = mobileSearchToggleRef.current?.contains(target) ?? false;
      if (!insideSearch && !insideToggle) {
        setDropdownOpen(false);
        if (!isDesktop) {
          setMobileSearchOpen(false);
        }
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setRegionOpen(false);
        setEsUnavailableNotice(false);
        setDropdownOpen(false);
        if (!isDesktop) {
          setMobileSearchOpen(false);
        }
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isDesktop]);

  const handleToggleMobileSearch = () => {
    setMenuOpen(false);
    setRegionOpen(false);
    setMobileHeaderHidden(false);
    setMobileSearchOpen((prev) => {
      const next = !prev;
      if (next) {
        setDropdownOpen(true);
        window.setTimeout(() => {
          inputRef.current?.focus();
        }, 140);
      } else {
        setDropdownOpen(false);
        inputRef.current?.blur();
      }
      return next;
    });
  };

  const closeSearchAfterPick = () => {
    setDropdownOpen(false);
    inputRef.current?.blur();
    if (!isDesktop) {
      setMobileSearchOpen(false);
    }
  };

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
      closeSearchAfterPick();
      onSelectSuggestion(
        reqVol !== null ? `${picked.seriesTitle} tomo ${reqVol}` : picked.seriesTitle
      );
      return;
    }

    closeSearchAfterPick();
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

  const renderHamburgerMenu = (keySuffix: string) => {
    const isMobileMenu = keySuffix === 'mobile';
    return (
      <div className={`${isMobileMenu ? 'static' : 'relative'} shrink-0`}>
        <button
          type="button"
          onClick={() => {
            setDropdownOpen(false);
            setMobileSearchOpen(false);
            setMenuOpen((prev) => !prev);
          }}
          aria-expanded={menuOpen}
          aria-controls={`${menuPopoverId}-${keySuffix}`}
          aria-label={menuOpen ? 'Cerrar menú de secciones' : 'Abrir menú de secciones'}
          title="Secciones"
          className={`flex items-center justify-center border border-white/10 bg-white/[0.04] text-gray-200 transition-colors hover:bg-white/10 hover:text-white shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
            keySuffix === 'searchbar' ? 'h-11 w-11 rounded-xl' : 'h-8 w-8 rounded-lg sm:h-9 sm:w-9'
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
            className={`absolute top-full z-50 mt-2 w-52 rounded-xl border border-white/12 bg-[#121222]/98 p-1.5 shadow-2xl backdrop-blur-xl sm:w-56 ${
              isMobileMenu ? 'right-0 origin-top-right' : 'left-0 origin-top-left'
            }`}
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
  };

  const searchFormAndDropdown = (
    <div ref={searchContainerRef} className="relative min-w-0 flex-1">
      <form
        onSubmit={handleFormSubmit}
        role="search"
        aria-label="Buscar mangas en Tenkai Vault"
        className="flex h-11 w-full items-stretch rounded-xl border border-white/15 bg-[#151526] shadow-inner transition-colors focus-within:border-[#7C3AED] focus-within:ring-2 focus-within:ring-[#7C3AED]/40"
      >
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
            className={`h-full w-full min-w-0 rounded-l-xl bg-transparent pl-4 text-sm text-white placeholder-[#9CA3AF] focus:outline-none [&::-webkit-search-cancel-button]:appearance-none ${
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
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={onClearRecentSearches}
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
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          closeSearchAfterPick();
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
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        closeSearchAfterPick();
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
              Más comparados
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
              previewUrls.length > 0;
            const catalogNumericId = item.seriesId.startsWith('catalog-')
              ? Number(item.seriesId.replace('catalog-', ''))
              : null;
            const seriesFallbackUrls = [
              liveCovers[item.malId],
              catalogNumericId ? liveCatalogCovers[catalogNumericId] : null,
              item.cover,
              catalogNumericId ? getCachedCatalogBookCover(catalogNumericId) : null,
            ];
            const suggestionCoverUrls = useVolumePreview
              ? [...previewUrls, ...seriesFallbackUrls]
              : seriesFallbackUrls;
            return (
              <li
                key={item.seriesId}
                id={`${listboxId}-opt-${idx}`}
                role="option"
                aria-selected={isActive}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  closeSearchAfterPick();
                  onSelectSuggestion(
                    reqVol !== null ? `${item.seriesTitle} tomo ${reqVol}` : item.seriesTitle
                  );
                }}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 transition-colors ${
                  isActive ? 'bg-[#7C3AED]/30 text-white' : 'hover:bg-white/[0.07]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="relative h-12 w-9 shrink-0 overflow-hidden rounded border border-white/10">
                    <ImageWithFallback
                      src={suggestionCoverUrls[0]}
                      fallbackUrls={suggestionCoverUrls.slice(1)}
                      alt={`Portada de ${item.seriesTitle}`}
                      title={item.seriesTitle}
                      externalLoading={idx === 0 && reqVol !== null && previewLoading}
                      loading="eager"
                      minWidth={60}
                      minHeight={60}
                      compact
                    />
                    {idx === 0 && reqVol !== null && previewLoading && (
                      <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0B0B14]/65">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-300" aria-hidden="true" />
                      </div>
                    )}
                  </div>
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

                <span className="hidden shrink-0 text-right text-xs font-medium text-violet-200 whitespace-nowrap sm:inline">
                  {reqVol !== null
                    ? `Abrir Tomo #${reqVol}`
                    : item.seriesId.startsWith('catalog-')
                      ? `${item.volumeCount} ${item.volumeCount === 1 ? 'tomo' : 'tomos'}${
                          item.publicationStatus ? ` · ${item.publicationStatus}` : ''
                        }`
                      : `${item.editionCount} ${item.editionCount === 1 ? 'ed.' : 'eds.'} · ${item.volumeCount} ${
                          item.volumeCount === 1 ? 'tomo' : 'tomos'
                        }`}
                </span>
              </li>
            );
          })}

          {showExternalRow && (
            <li
              id={`${listboxId}-opt-${externalOptionIdx}`}
              role="option"
              aria-selected={activeIndex === externalOptionIdx}
              onMouseEnter={() => setActiveIndex(externalOptionIdx)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                closeSearchAfterPick();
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
                ) : previewUrls.length > 0 ? (
                  <div className="h-10 w-7 shrink-0 overflow-hidden rounded border border-white/15">
                    <ImageWithFallback
                      src={previewUrls[0]}
                      fallbackUrls={previewUrls.slice(1)}
                      alt={searchQuery.trim()}
                      title={searchQuery.trim()}
                      loading="eager"
                      minWidth={60}
                      minHeight={60}
                      compact
                    />
                  </div>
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
  );

  return (
    <header
      className={`navbar sticky top-0 z-40 border-b border-white/10 bg-[#0B0B14]/95 backdrop-blur-xl transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        !isDesktop && mobileHeaderHidden
          ? '-translate-y-full opacity-0 pointer-events-none'
          : 'translate-y-0 opacity-100'
      }`}
    >
      <div className="mx-auto flex max-w-[1440px] flex-col gap-2 px-2.5 py-2 sm:px-6 sm:py-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4 lg:py-3 xl:gap-5">
        {/* Fila principal: logo a la izquierda; en móvil, [☰ + Mi Vault + Región + Entrar (si no hay sesión) + 🔍] a la derecha */}
        <div className="flex items-center justify-between gap-2 lg:shrink-0">
          <button
            type="button"
            onClick={() => {
              onNavSelect('inicio');
              setMenuOpen(false);
              setMobileSearchOpen(false);
            }}
            className="flex min-w-0 items-center gap-1.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:gap-2"
          >
            <img
              src="./assets/aistudio/logo_tenkai_vault_png_7c621237.png"
              alt="Logo Tenkai Vault"
              className="h-6 w-auto shrink-0 object-contain bg-transparent min-[375px]:h-7 sm:h-9"
            />
            <span className="font-display truncate text-[15px] font-extrabold tracking-wide text-white whitespace-nowrap min-[375px]:text-[17px] sm:text-xl">
              Tenkai Vault
            </span>
          </button>

          {/* Controles compactos en móvil (< lg): menú, Mi Vault, acceso, buscador y región a la derecha */}
          <div className="relative flex items-center gap-1 shrink-0 min-[375px]:gap-1.5 lg:hidden">
            <div className="shrink-0" ref={mobileMenuRef}>
              {renderHamburgerMenu('mobile')}
            </div>

            <button
              type="button"
              onClick={() => {
                if (user) onOpenVault();
                else onOpenAuth('login');
              }}
              aria-label={user ? `Abrir Mi Vault (${savedCount})` : 'Mi Vault (iniciar sesión)'}
              className="flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2 text-xs font-semibold text-white transition-colors hover:bg-white/10 whitespace-nowrap shrink-0 sm:h-9 sm:gap-1.5 sm:px-2.5"
            >
              <Bookmark
                className={`h-3.5 w-3.5 ${user ? 'fill-violet-300 text-violet-300' : 'text-violet-300'}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Mi Vault</span>
              {user && <span className="font-mono-nums text-[11px] text-violet-300">{savedCount}</span>}
              {user && vaultSyncPending && (
                <span
                  title="Pendiente de sincronizar con Supabase"
                  aria-label="Pendiente de sincronizar con Supabase"
                  className="h-1.5 w-1.5 rounded-full bg-amber-400"
                />
              )}
            </button>

            {!user && (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="flex h-8 items-center rounded-lg bg-[#7C3AED] px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#6D28D9] whitespace-nowrap shrink-0 sm:h-9 sm:px-3 sm:text-xs"
              >
                Entrar
              </button>
            )}

            <button
              ref={mobileSearchToggleRef}
              type="button"
              onClick={handleToggleMobileSearch}
              aria-expanded={mobileSearchOpen}
              aria-label={mobileSearchOpen ? 'Cerrar buscador' : 'Abrir buscador'}
              className={`relative flex h-8 w-8 items-center justify-center rounded-lg border transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] sm:h-9 sm:w-9 ${
                mobileSearchOpen
                  ? 'border-[#7C3AED] bg-[#7C3AED]/25 text-white'
                  : 'border-white/12 bg-white/[0.06] text-gray-200 hover:border-violet-400/50 hover:bg-[#7C3AED]/20 hover:text-white'
              }`}
            >
              {mobileSearchOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Search className="h-4 w-4" aria-hidden="true" />
              )}
              {!mobileSearchOpen && searchQuery.trim().length > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-violet-400"
                />
              )}
            </button>

            <div className="relative shrink-0" ref={mobileRegionDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setDropdownOpen(false);
                  setMobileSearchOpen(false);
                  setRegionOpen((prev) => {
                    const next = !prev;
                    if (!next) setEsUnavailableNotice(false);
                    return next;
                  });
                }}
                aria-expanded={regionOpen}
                aria-haspopup="listbox"
                aria-label="Cambiar país o moneda"
                className="flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-white/10 whitespace-nowrap shrink-0 min-[375px]:px-2 sm:h-9 sm:px-2.5 sm:text-xs"
              >
                <span>{currentRegion.flag}</span>
                <span>{currentRegion.code === 'LATAM' ? 'USD' : currentRegion.code}</span>
              </button>

              {regionOpen && !isDesktop && (
                <div
                  role="listbox"
                  aria-label="Seleccionar país o moneda"
                  className="absolute right-0 top-full mt-2 w-64 origin-top-right rounded-xl border border-white/10 bg-[#121222]/98 p-1.5 shadow-2xl backdrop-blur-xl z-50"
                >
                  {(['ES', 'LATAM'] as RegionCode[]).map((code) => {
                    const item = REGIONS[code];
                    const isEsDisabled = code === 'ES';
                    const selected = code === region && !isEsDisabled;
                    return (
                      <button
                        key={code}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        aria-disabled={isEsDisabled}
                        onClick={() => {
                          if (isEsDisabled) {
                            setEsUnavailableNotice(true);
                            return;
                          }
                          setEsUnavailableNotice(false);
                          onRegionChange(code);
                          setRegionOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs transition-colors ${
                          isEsDisabled
                            ? 'cursor-not-allowed text-gray-500 opacity-75 hover:bg-white/[0.03]'
                            : selected
                            ? 'bg-[#7C3AED]/25 text-white font-semibold'
                            : 'text-gray-300 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2 whitespace-nowrap">
                          <span aria-hidden="true">{item.flag}</span>
                          <span>{isEsDisabled ? 'España (ES)' : 'USD'}</span>
                        </span>
                        <span
                          className={`font-mono-nums text-[11px] ${
                            isEsDisabled ? 'text-amber-300/80' : 'text-violet-300'
                          }`}
                        >
                          {isEsDisabled ? 'No disponible' : item.currency}
                        </span>
                      </button>
                    );
                  })}

                  {esUnavailableNotice && (
                    <p
                      role="status"
                      className="mt-1.5 rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-snug text-amber-200"
                    >
                      España (ES) no está disponible por el momento. Por ahora nos enfocamos en precios y enlaces en USD.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Buscador en escritorio (lg+): centrado y siempre visible con hamburguesa adyacente */}
        {isDesktop ? (
          <div className="flex w-full min-w-0 items-center justify-center gap-2.5 lg:flex-1 lg:px-2">
            <div className="flex w-full max-w-[820px] xl:max-w-[880px] items-center gap-2.5">
              <div className="shrink-0 hidden lg:block" ref={desktopMenuRef}>
                {renderHamburgerMenu('searchbar')}
              </div>
              {searchFormAndDropdown}
            </div>
          </div>
        ) : (
          /* Buscador desplegable sutilmente en móvil (< lg) al pulsar el icono de la derecha */
          <AnimatePresence initial={false}>
            {mobileSearchOpen && (
              <motion.div
                key="mobile-expandable-search"
                initial={{ opacity: 0, height: 0, y: -4, overflow: 'hidden' }}
                animate={{
                  opacity: 1,
                  height: 'auto',
                  y: 0,
                  transitionEnd: { overflow: 'visible' },
                }}
                exit={{ opacity: 0, height: 0, y: -4, overflow: 'hidden' }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                className="w-full min-w-0 pb-0.5"
              >
                <div className="flex w-full min-w-0 items-center pt-0.5">
                  {searchFormAndDropdown}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        )}

        {/* Derecha en escritorio (lg+): [Mi Vault] | (Acceso si no hay sesión) | Región */}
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
            {user && vaultSyncPending && (
              <span
                title="Pendiente de sincronizar con Supabase"
                aria-label="Pendiente de sincronizar con Supabase"
                className="h-1.5 w-1.5 rounded-full bg-amber-400"
              />
            )}
          </button>

          <span aria-hidden="true" className="h-4 w-px bg-white/15 shrink-0" />

          {!user && (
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
              onClick={() => {
                setRegionOpen((prev) => {
                  const next = !prev;
                  if (!next) setEsUnavailableNotice(false);
                  return next;
                });
              }}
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

            {regionOpen && isDesktop && (
              <div
                role="listbox"
                aria-label="Seleccionar país o moneda"
                className="absolute right-0 mt-2 w-64 rounded-xl border border-white/10 bg-[#121222]/98 p-1.5 shadow-2xl backdrop-blur-xl z-50"
              >
                {(['ES', 'LATAM'] as RegionCode[]).map((code) => {
                  const item = REGIONS[code];
                  const isEsDisabled = code === 'ES';
                  const selected = code === region && !isEsDisabled;
                  return (
                    <button
                      key={code}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      aria-disabled={isEsDisabled}
                      onClick={() => {
                        if (isEsDisabled) {
                          setEsUnavailableNotice(true);
                          return;
                        }
                        setEsUnavailableNotice(false);
                        onRegionChange(code);
                        setRegionOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs transition-colors ${
                        isEsDisabled
                          ? 'cursor-not-allowed text-gray-500 opacity-75 hover:bg-white/[0.03]'
                          : selected
                          ? 'bg-[#7C3AED]/25 text-white font-semibold'
                          : 'text-gray-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <span aria-hidden="true">{item.flag}</span>
                        <span>{isEsDisabled ? 'España (ES)' : item.label}</span>
                      </span>
                      <span
                        className={`font-mono-nums text-[11px] ${
                          isEsDisabled ? 'text-amber-300/80' : 'text-violet-300'
                        }`}
                      >
                        {isEsDisabled ? 'No disponible' : item.currency}
                      </span>
                    </button>
                  );
                })}

                {esUnavailableNotice && (
                  <p
                    role="status"
                    className="mt-1.5 rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-snug text-amber-200"
                  >
                    España (ES) no está disponible por el momento. Por ahora nos enfocamos en precios y enlaces en USD.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
