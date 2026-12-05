import { Suspense, lazy, useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { MANGAS, REGIONS } from './data/mangas.js';
import { CatalogMangaItem, MANGA_CATALOG } from './data/mangaCatalog';
import {
  hasPersistedSessionHint,
  getCurrentUser,
  signOutUser,
  fetchSavedMangas,
  saveMangaToVault,
  removeMangaFromVault,
  subscribeToAuthStateChange,
} from './lib/supabase.js';
import {
  groupCatalogBySeries,
  searchSeriesGroups,
  SeriesGroup,
} from './lib/mangaSearch';
import {
  buildSeriesGroupFromCatalogItem,
  buildSeriesGroupFromExternalTitle,
  findMatchingSeriesGroup,
  mergeCatalogWithSeriesGroups,
} from './lib/catalogAdapter';
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
} from './lib/recentSearches';
import { getCachedTenraiCovers, syncTenraiCovers } from './services/tenraiApi';
import {
  getCachedCatalog50Covers,
  getCachedCatalogBookCover,
  syncCatalog50Covers,
} from './services/coverService';
import {
  BuyingGuide,
  Genre,
  GroundedMangaResult,
  MangaItem,
  RegionCode,
  SavedMangaRecord,
  UserProfile,
} from './types/manga';
import { Navbar, NavSectionKey } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { StatsBar } from './components/StatsBar';
import { HowItWorksSection } from './components/HowItWorksSection';
import { CatalogFilterCategory, ComparatorSection } from './components/ComparatorSection';
import { GuidesSection } from './components/GuidesSection';
import { Footer, LegalTopic } from './components/Footer';

const AuthPage = lazy(() =>
  import('./components/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const AdminPricesPage = lazy(() =>
  import('./components/AdminPricesPage').then((m) => ({ default: m.AdminPricesPage }))
);

const VaultDrawer = lazy(() =>
  import('./components/VaultDrawer').then((m) => ({ default: m.VaultDrawer }))
);
const SearchResultsSection = lazy(() =>
  import('./components/SearchResultsSection').then((m) => ({
    default: m.SearchResultsSection,
  }))
);
const MangaDetailView = lazy(() =>
  import('./components/MangaDetailView').then((m) => ({ default: m.MangaDetailView }))
);
const GuideModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.GuideModal }))
);
const LegalModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.LegalModal }))
);

function LazyViewFallback() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[#0B0B14] px-4 py-12">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-violet-500/30 border-t-violet-400" />
    </div>
  );
}

const CATALOG = MANGAS as MangaItem[];
const SERIES_GROUPS = groupCatalogBySeries(CATALOG);
const ALL_SERIES_GROUPS = mergeCatalogWithSeriesGroups(SERIES_GROUPS, MANGA_CATALOG);
const UNIFIED_MANGA_ITEMS = ALL_SERIES_GROUPS.flatMap((g) => g.items);

type AppViewMode = 'catalog' | 'results' | 'detail' | 'admin';

interface DetailTargetState {
  seriesId: string;
  editionName: string | null;
  volumeNumber: number | null;
  requestedVolume: number | null;
  cameFromResults: boolean;
  externalSeries?: SeriesGroup | null;
  syncId?: number;
}

let nextDetailSyncCounter = 1;
function createDetailSyncId(): number {
  nextDetailSyncCounter += 1;
  return nextDetailSyncCounter;
}

interface ParsedAppRoute {
  viewMode: AppViewMode;
  activeNav: NavSectionKey;
  catalogCategory: CatalogFilterCategory;
  catalogShowAll: boolean;
  searchQuery: string;
  activeSearchQuery: string;
  externalSearchNonce: number;
  detailTarget: DetailTargetState | null;
  authOpen: boolean;
  authMode: 'login' | 'register';
  authReason: string | null;
  vaultRequested: boolean;
  scrollTargetId: string | null;
}

const EXTERNAL_SERIES_SESSION_PREFIX = 'tenkai_ext_series_v1:';
const AUTH_REASON_SESSION_KEY = 'tenkai_auth_reason_v1';

function saveExternalSeriesToSession(series: SeriesGroup | null | undefined): void {
  if (!series || !series.seriesId) return;
  try {
    sessionStorage.setItem(
      `${EXTERNAL_SERIES_SESSION_PREFIX}${series.seriesId}`,
      JSON.stringify(series)
    );
  } catch {
    // Ignore storage errors
  }
}

function loadExternalSeriesFromSession(
  seriesId: string,
  fallbackVolume: number | null
): SeriesGroup | null {
  try {
    const raw = sessionStorage.getItem(`${EXTERNAL_SERIES_SESSION_PREFIX}${seriesId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as SeriesGroup;
      if (parsed?.seriesId === seriesId && Array.isArray(parsed.items)) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage errors
  }

  if (seriesId.startsWith('ext-')) {
    const reconstructedTitle = seriesId
      .slice(4)
      .replace(/-/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim();
    if (reconstructedTitle) {
      return buildSeriesGroupFromExternalTitle({
        seriesTitle: reconstructedTitle,
        volumeNumber: fallbackVolume,
      });
    }
  }
  return null;
}

function parseCategoryFromSlug(rawCat: string | null): CatalogFilterCategory {
  const norm = (rawCat || '').toLowerCase();
  if (norm === 'deportes') return 'Deportes';
  if (norm === 'shonen' || norm === 'shōnen') return 'Shōnen';
  if (norm === 'comedia-romantica' || norm === 'comedia romántica') return 'Comedia Romántica';
  if (norm === 'seinen') return 'Seinen';
  if (norm === 'shojo' || norm === 'shōjo') return 'Shōjo';
  if (norm === 'accion-fantasia' || norm === 'acción / fantasía') return 'Acción / Fantasía';
  return 'Todos';
}

function categoryToNavKey(cat: CatalogFilterCategory): NavSectionKey {
  if (cat === 'Deportes') return 'deportes';
  if (cat === 'Shōnen') return 'shonen';
  if (cat === 'Comedia Romántica') return 'comedia-romantica';
  if (cat === 'Seinen') return 'seinen';
  if (cat === 'Shōjo' || cat === 'Acción / Fantasía') return 'catalogo';
  return 'inicio';
}

function isSupabaseOAuthHash(hash: string): boolean {
  return /(?:access_token|refresh_token|error_description|type=recovery)=/i.test(hash);
}

function parseAppRouteFromHash(rawHash: string): ParsedAppRoute {
  const base: ParsedAppRoute = {
    viewMode: 'catalog',
    activeNav: 'inicio',
    catalogCategory: 'Todos',
    catalogShowAll: false,
    searchQuery: '',
    activeSearchQuery: '',
    externalSearchNonce: 0,
    detailTarget: null,
    authOpen: false,
    authMode: 'login',
    authReason: null,
    vaultRequested: false,
    scrollTargetId: null,
  };

  if (!rawHash || isSupabaseOAuthHash(rawHash)) {
    return base;
  }

  const stripped = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
  if (!stripped || stripped === '/' || stripped === '/inicio') {
    return base;
  }

  const normalized = stripped.startsWith('/') ? stripped : `/${stripped}`;
  const [pathPart, queryPart = ''] = normalized.split('?');
  const params = new URLSearchParams(queryPart);
  const segments = pathPart.split('/').filter(Boolean);
  const head = (segments[0] || '').toLowerCase();

  if (head === 'login' || head === 'registro') {
    let savedReason: string | null = null;
    try {
      savedReason = sessionStorage.getItem(AUTH_REASON_SESSION_KEY);
    } catch {
      // Ignore
    }
    return {
      ...base,
      authOpen: true,
      authMode: head === 'registro' ? 'register' : 'login',
      authReason: savedReason,
    };
  }

  if (head === 'vault') {
    return {
      ...base,
      vaultRequested: true,
    };
  }

  if (head === 'admin') {
    return {
      ...base,
      viewMode: 'admin',
    };
  }

  if (head === 'buscar') {
    const q = (params.get('q') || '').trim();
    if (!q) return base;
    return {
      ...base,
      viewMode: 'results',
      searchQuery: q,
      activeSearchQuery: q,
      externalSearchNonce: 1,
    };
  }

  if (head === 'manga' && segments[1]) {
    let seriesId = segments[1];
    try {
      seriesId = decodeURIComponent(segments[1]);
    } catch {
      // Keep raw segment
    }
    const rawVol = params.get('vol');
    const parsedVol = rawVol !== null && rawVol !== '' ? Number(rawVol) : NaN;
    const volumeNumber = Number.isFinite(parsedVol) && parsedVol >= 0 ? parsedVol : null;
    const rawReqVol = params.get('req');
    const parsedReqVol = rawReqVol !== null && rawReqVol !== '' ? Number(rawReqVol) : NaN;
    const requestedVolume =
      Number.isFinite(parsedReqVol) && parsedReqVol >= 0 ? parsedReqVol : null;
    const editionName = params.get('ed') || null;
    const cameFromResults = params.get('from') === 'results';
    const q = (params.get('q') || '').trim();
    const knownSeries = ALL_SERIES_GROUPS.find((s) => s.seriesId === seriesId);
    const externalSeries = knownSeries
      ? null
      : loadExternalSeriesFromSession(seriesId, volumeNumber ?? requestedVolume);

    if (knownSeries || externalSeries) {
      return {
        ...base,
        viewMode: 'detail',
        searchQuery: q,
        activeSearchQuery: q,
        detailTarget: {
          seriesId,
          editionName,
          volumeNumber,
          requestedVolume,
          cameFromResults,
          externalSeries,
          syncId: createDetailSyncId(),
        },
      };
    }
    return base;
  }

  const allExpanded = params.get('all') === '1';
  const localFilterQuery = (params.get('filter') || '').trim();

  if (head === 'deportes') {
    return {
      ...base,
      activeNav: 'deportes',
      catalogCategory: 'Deportes',
      catalogShowAll: allExpanded,
      searchQuery: localFilterQuery,
      scrollTargetId: 'comparativas',
    };
  }
  if (head === 'shonen') {
    return {
      ...base,
      activeNav: 'shonen',
      catalogCategory: 'Shōnen',
      catalogShowAll: allExpanded,
      searchQuery: localFilterQuery,
      scrollTargetId: 'comparativas',
    };
  }
  if (head === 'comedia-romantica') {
    return {
      ...base,
      activeNav: 'comedia-romantica',
      catalogCategory: 'Comedia Romántica',
      catalogShowAll: allExpanded,
      searchQuery: localFilterQuery,
      scrollTargetId: 'comparativas',
    };
  }
  if (head === 'seinen') {
    return {
      ...base,
      activeNav: 'seinen',
      catalogCategory: 'Seinen',
      catalogShowAll: allExpanded,
      searchQuery: localFilterQuery,
      scrollTargetId: 'comparativas',
    };
  }
  if (head === 'como-funciona') {
    return {
      ...base,
      activeNav: 'como-funciona',
      scrollTargetId: 'como-funciona',
    };
  }
  if (head === 'guias') {
    return {
      ...base,
      activeNav: 'guias',
      scrollTargetId: 'guias',
    };
  }
  if (head === 'catalogo') {
    const cat = parseCategoryFromSlug(params.get('cat'));
    return {
      ...base,
      activeNav: cat === 'Todos' ? 'catalogo' : categoryToNavKey(cat),
      catalogCategory: cat,
      catalogShowAll: allExpanded,
      searchQuery: localFilterQuery,
      scrollTargetId: 'comparativas',
    };
  }

  return base;
}

function buildHashFromAppState(state: {
  authOpen: boolean;
  authMode: 'login' | 'register';
  vaultOpen: boolean;
  viewMode: AppViewMode;
  detailTarget: DetailTargetState | null;
  activeSearchQuery: string;
  activeNav: NavSectionKey;
  catalogCategory: CatalogFilterCategory;
  catalogShowAll: boolean;
  searchQuery: string;
}): { hash: string; majorRouteKey: string } {
  if (state.viewMode === 'admin') {
    return {
      hash: '#/admin',
      majorRouteKey: 'admin',
    };
  }

  if (state.authOpen) {
    return {
      hash: state.authMode === 'register' ? '#/registro' : '#/login',
      majorRouteKey: `auth:${state.authMode}`,
    };
  }

  if (state.vaultOpen) {
    return {
      hash: '#/vault',
      majorRouteKey: 'vault',
    };
  }

  if (state.viewMode === 'detail' && state.detailTarget) {
    const params = new URLSearchParams();
    if (state.detailTarget.volumeNumber !== null) {
      params.set('vol', String(state.detailTarget.volumeNumber));
    }
    if (state.detailTarget.requestedVolume !== null) {
      params.set('req', String(state.detailTarget.requestedVolume));
    }
    if (state.detailTarget.editionName) {
      params.set('ed', state.detailTarget.editionName);
    }
    if (state.detailTarget.cameFromResults) {
      params.set('from', 'results');
    }
    if (state.activeSearchQuery.trim()) {
      params.set('q', state.activeSearchQuery.trim());
    }
    const qs = params.toString();
    const encodedId = encodeURIComponent(state.detailTarget.seriesId);
    return {
      hash: `#/manga/${encodedId}${qs ? `?${qs}` : ''}`,
      majorRouteKey: `detail:${state.detailTarget.seriesId}`,
    };
  }

  if (state.viewMode === 'results' && state.activeSearchQuery.trim()) {
    const params = new URLSearchParams();
    params.set('q', state.activeSearchQuery.trim());
    return {
      hash: `#/buscar?${params.toString()}`,
      majorRouteKey: `results:${state.activeSearchQuery.trim().toLowerCase()}`,
    };
  }

  const params = new URLSearchParams();
  if (state.catalogShowAll) params.set('all', '1');
  if (state.viewMode === 'catalog' && state.searchQuery.trim() && !state.activeSearchQuery) {
    params.set('filter', state.searchQuery.trim());
  }
  const qs = params.toString();

  if (state.activeNav === 'deportes') {
    return { hash: `#/deportes${qs ? `?${qs}` : ''}`, majorRouteKey: 'nav:deportes' };
  }
  if (state.activeNav === 'shonen') {
    return { hash: `#/shonen${qs ? `?${qs}` : ''}`, majorRouteKey: 'nav:shonen' };
  }
  if (state.activeNav === 'comedia-romantica') {
    return {
      hash: `#/comedia-romantica${qs ? `?${qs}` : ''}`,
      majorRouteKey: 'nav:comedia-romantica',
    };
  }
  if (state.activeNav === 'seinen') {
    return { hash: `#/seinen${qs ? `?${qs}` : ''}`, majorRouteKey: 'nav:seinen' };
  }
  if (state.activeNav === 'catalogo') {
    return { hash: `#/catalogo${qs ? `?${qs}` : ''}`, majorRouteKey: 'nav:catalogo' };
  }
  if (state.activeNav === 'como-funciona') {
    return { hash: '#/como-funciona', majorRouteKey: 'nav:como-funciona' };
  }
  if (state.activeNav === 'guias') {
    return { hash: '#/guias', majorRouteKey: 'nav:guias' };
  }

  if (state.catalogShowAll || state.searchQuery.trim()) {
    return { hash: `#/catalogo${qs ? `?${qs}` : ''}`, majorRouteKey: 'nav:catalogo' };
  }

  return { hash: '#/inicio', majorRouteKey: 'nav:inicio' };
}

export default function App() {
  const [initialRoute] = useState<ParsedAppRoute>(() =>
    parseAppRouteFromHash(typeof window !== 'undefined' ? window.location.hash : '')
  );

  const [region, setRegion] = useState<RegionCode>(() => {
    try {
      const saved = localStorage.getItem('tenkai_region') as RegionCode | null;
      if (saved && saved in REGIONS) return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'ES';
  });

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [savedRecords, setSavedRecords] = useState<SavedMangaRecord[]>([]);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [pendingVaultRestore, setPendingVaultRestore] = useState(initialRoute.vaultRequested);

  // Portadas reales sincronizadas en lote (10 principales + 50 del catálogo)
  const [liveCovers, setLiveCovers] = useState<Record<number, string>>(() =>
    getCachedTenraiCovers(CATALOG.map((m) => m.malId))
  );
  const [liveCatalogCovers, setLiveCatalogCovers] = useState<Record<number, string>>(() =>
    getCachedCatalog50Covers(MANGA_CATALOG.map((c) => c.id))
  );

  useEffect(() => {
    const controller = new AbortController();
    syncTenraiCovers(
      CATALOG.map((m) => m.malId),
      (malId, coverUrl) => {
        setLiveCovers((prev) => (prev[malId] === coverUrl ? prev : { ...prev, [malId]: coverUrl }));
      },
      controller.signal
    );
    void syncCatalog50Covers(
      MANGA_CATALOG,
      (catalogId, coverUrl) => {
        setLiveCatalogCovers((prev) =>
          prev[catalogId] === coverUrl ? prev : { ...prev, [catalogId]: coverUrl }
        );
      },
      controller.signal
    );
    return () => controller.abort();
  }, []);

  // Carga inicial de sesión y suscripción a cambios de Supabase Auth
  const loadVaultForUser = useCallback(async (activeUser: UserProfile | null) => {
    if (!activeUser) {
      setSavedRecords([]);
      return;
    }
    try {
      const rows = await fetchSavedMangas(activeUser.id);
      setSavedRecords(rows);
    } catch {
      setSavedRecords([]);
    }
  }, []);

  const [authActivated, setAuthActivated] = useState<boolean>(() => {
    const hash = typeof window !== 'undefined' ? window.location.hash : '';
    return (
      initialRoute.authOpen ||
      initialRoute.vaultRequested ||
      initialRoute.viewMode === 'admin' ||
      isSupabaseOAuthHash(hash) ||
      hasPersistedSessionHint()
    );
  });

  useEffect(() => {
    if (!authActivated) {
      setAuthReady(true);
      return;
    }

    let active = true;
    getCurrentUser().then((u) => {
      if (!active) return;
      setUser(u);
      setAuthReady(true);
      void loadVaultForUser(u);
    });

    const unsubscribe = subscribeToAuthStateChange((_event: string, session: any) => {
      if (!active) return;
      const supaUser = session?.user;
      if (supaUser) {
        const profile: UserProfile = {
          id: supaUser.id,
          email: supaUser.email || '',
          name:
            supaUser.user_metadata?.full_name ||
            supaUser.user_metadata?.name ||
            supaUser.user_metadata?.display_name ||
            (supaUser.email ? supaUser.email.split('@')[0] : 'Lector'),
          isDemo: false,
        };
        setUser(profile);
        setAuthReady(true);
        setAuthModal((prev) => (prev.open ? { ...prev, open: false } : prev));
        void loadVaultForUser(profile);
      } else {
        setUser(null);
        setAuthReady(true);
        setSavedRecords([]);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [authActivated, loadVaultForUser]);

  const [activeNav, setActiveNav] = useState<NavSectionKey>(initialRoute.activeNav);
  const [catalogCategory, setCatalogCategory] = useState<CatalogFilterCategory>(
    initialRoute.catalogCategory
  );
  const [catalogShowAll, setCatalogShowAll] = useState<boolean>(initialRoute.catalogShowAll);
  const [searchQuery, setSearchQuery] = useState(initialRoute.searchQuery);
  const [activeSearchQuery, setActiveSearchQuery] = useState(initialRoute.activeSearchQuery);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => getRecentSearches());
  const [externalSearchNonce, setExternalSearchNonce] = useState(initialRoute.externalSearchNonce);
  const [searchOpenNonce, setSearchOpenNonce] = useState(0);
  const [viewMode, setViewMode] = useState<AppViewMode>(initialRoute.viewMode);
  const [detailTarget, setDetailTarget] = useState<DetailTargetState | null>(
    initialRoute.detailTarget
  );
  const headerSearchInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedGuide, setSelectedGuide] = useState<BuyingGuide | null>(null);
  const [legalTopic, setLegalTopic] = useState<LegalTopic | null>(null);
  const [authModal, setAuthModal] = useState<{
    open: boolean;
    mode: 'login' | 'register';
    reasonMessage: string | null;
    pendingSaveManga?: MangaItem | null;
    pendingSaveCatalog?: { item: CatalogMangaItem; coverUrl: string } | null;
  }>({
    open: initialRoute.authOpen,
    mode: initialRoute.authMode,
    reasonMessage: initialRoute.authReason,
    pendingSaveManga: null,
    pendingSaveCatalog: null,
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const lastMajorRouteRef = useRef<string>('');
  const suppressHashSyncRef = useRef(false);
  const activeSearchQueryRef = useRef(activeSearchQuery);
  activeSearchQueryRef.current = activeSearchQuery;

  useEffect(() => {
    if ((authModal.open || vaultOpen || viewMode === 'admin') && !authActivated) {
      setAuthActivated(true);
    }
  }, [authModal.open, vaultOpen, viewMode, authActivated]);

  // Al recargar dentro de un apartado específico del catálogo o Mi Vault, restaurar scroll / cajón
  useEffect(() => {
    if (initialRoute.viewMode === 'catalog' && initialRoute.scrollTargetId) {
      const targetId = initialRoute.scrollTargetId;
      const timer = window.setTimeout(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'auto', block: 'start' });
      }, 140);
      return () => window.clearTimeout(timer);
    }
  }, [initialRoute]);

  useEffect(() => {
    if (!authReady) return;
    if (pendingVaultRestore) {
      setPendingVaultRestore(false);
      if (user) {
        setVaultOpen(true);
      }
    }
    if (user && authModal.open) {
      setAuthModal((prev) => ({ ...prev, open: false, reasonMessage: null }));
    }
  }, [authReady, pendingVaultRestore, user, authModal.open]);

  useEffect(() => {
    if (detailTarget?.externalSeries) {
      saveExternalSeriesToSession(detailTarget.externalSeries);
    }
  }, [detailTarget]);

  useEffect(() => {
    try {
      if (authModal.open && authModal.reasonMessage) {
        sessionStorage.setItem(AUTH_REASON_SESSION_KEY, authModal.reasonMessage);
      } else if (!authModal.open) {
        sessionStorage.removeItem(AUTH_REASON_SESSION_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [authModal.open, authModal.reasonMessage]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isSupabaseOAuthHash(window.location.hash)) return;
    if (!authReady && pendingVaultRestore) return;

    if (suppressHashSyncRef.current) {
      suppressHashSyncRef.current = false;
      return;
    }

    const { hash, majorRouteKey } = buildHashFromAppState({
      authOpen: authModal.open,
      authMode: authModal.mode,
      vaultOpen,
      viewMode,
      detailTarget,
      activeSearchQuery,
      activeNav,
      catalogCategory,
      catalogShowAll,
      searchQuery,
    });

    const isInitialSet = lastMajorRouteRef.current === '';
    const changedMajor = lastMajorRouteRef.current !== majorRouteKey;
    lastMajorRouteRef.current = majorRouteKey;

    if (window.location.hash !== hash) {
      if (isInitialSet || !changedMajor) {
        window.history.replaceState(null, '', hash);
      } else {
        window.history.pushState(null, '', hash);
      }
    }
  }, [
    authReady,
    pendingVaultRestore,
    authModal.open,
    authModal.mode,
    vaultOpen,
    viewMode,
    detailTarget,
    activeSearchQuery,
    activeNav,
    catalogCategory,
    catalogShowAll,
    searchQuery,
  ]);

  // Soportar botones Atrás / Adelante del navegador
  useEffect(() => {
    const handleHashChange = () => {
      if (isSupabaseOAuthHash(window.location.hash)) return;
      const parsed = parseAppRouteFromHash(window.location.hash);
      suppressHashSyncRef.current = true;

      if (
        parsed.viewMode === 'catalog' &&
        !parsed.activeSearchQuery &&
        activeSearchQueryRef.current.trim()
      ) {
        setRecentSearches(addRecentSearch(activeSearchQueryRef.current.trim()));
      }

      setActiveNav(parsed.activeNav);
      setCatalogCategory(parsed.catalogCategory);
      setCatalogShowAll(parsed.catalogShowAll);
      setSearchQuery(parsed.searchQuery);
      setActiveSearchQuery(parsed.activeSearchQuery);
      setExternalSearchNonce(parsed.externalSearchNonce);
      setViewMode(parsed.viewMode);
      setDetailTarget(parsed.detailTarget);
      setVaultOpen(parsed.vaultRequested && Boolean(user));
      setAuthModal((prev) => ({
        ...prev,
        open: parsed.authOpen && !user,
        mode: parsed.authMode,
        reasonMessage: parsed.authReason,
      }));

      if (parsed.viewMode === 'catalog' && parsed.scrollTargetId) {
        window.setTimeout(() => {
          document
            .getElementById(parsed.scrollTargetId!)
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [user]);

  useEffect(() => {
    try {
      localStorage.setItem('tenkai_region', region);
    } catch {
      // Ignore
    }
  }, [region]);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const baseTitle = 'Tenkai Vault — Comparador y Catálogo de Manga en Español';
    if (viewMode === 'admin') {
      document.title = 'Tenkai Vault';
      return;
    }
    if (viewMode === 'detail' && detailTarget) {
      const matched =
        detailTarget.externalSeries ||
        ALL_SERIES_GROUPS.find((s) => s.seriesId === detailTarget.seriesId);
      if (matched) {
        const volSuffix =
          detailTarget.volumeNumber !== null ? ` Tomo ${detailTarget.volumeNumber}` : '';
        document.title = `${matched.seriesTitle}${volSuffix} — Precios y Tomos | Tenkai Vault`;
      } else {
        document.title = baseTitle;
      }
    } else if (viewMode === 'results' && activeSearchQuery.trim()) {
      document.title = `Buscar: ${activeSearchQuery.trim()} | Tenkai Vault`;
    } else if (catalogCategory !== 'Todos') {
      document.title = `${catalogCategory} — Catálogo de Manga | Tenkai Vault`;
    } else {
      document.title = baseTitle;
    }

    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    let canonicalLink = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonicalUrl);

    let ogUrlMeta = document.querySelector('meta[property="og:url"]') as HTMLMetaElement | null;
    if (!ogUrlMeta) {
      ogUrlMeta = document.createElement('meta');
      ogUrlMeta.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrlMeta);
    }
    ogUrlMeta.setAttribute('content', canonicalUrl);
  }, [viewMode, detailTarget, activeSearchQuery, catalogCategory]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  const handleRegionChange = (newRegion: RegionCode) => {
    setRegion(newRegion);
    showToast(
      `Precios actualizados a ${REGIONS[newRegion].flag} ${REGIONS[newRegion].label} (${REGIONS[newRegion].currency})`
    );
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const mapGenreToCatalogCategory = (genre: 'Todos' | Genre): CatalogFilterCategory => {
    if (genre === 'Shonen') return 'Shōnen';
    if (genre === 'Deportes') return 'Deportes';
    if (genre === 'Comedia romántica') return 'Comedia Romántica';
    if (genre === 'Seinen') return 'Seinen';
    if (genre === 'Shōjo') return 'Shōjo';
    if (genre === 'Acción / Fantasía') return 'Acción / Fantasía';
    return 'Todos';
  };

  const handleNavSelect = (section: NavSectionKey) => {
    const termToArchive =
      activeSearchQuery.trim() || (viewMode !== 'catalog' ? searchQuery.trim() : '');
    if (termToArchive) {
      setRecentSearches(addRecentSearch(termToArchive));
    }
    if (section === 'inicio' || viewMode !== 'catalog') {
      setSearchQuery('');
      setActiveSearchQuery('');
      setDetailTarget(null);
    }
    setActiveNav(section);
    setViewMode('catalog');
    if (section === 'inicio') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (section === 'catalogo') {
      setCatalogCategory('Todos');
      window.setTimeout(() => scrollToSection('comparativas'), 50);
      return;
    }
    if (section === 'deportes') {
      setCatalogCategory('Deportes');
      window.setTimeout(() => scrollToSection('comparativas'), 50);
      return;
    }
    if (section === 'shonen') {
      setCatalogCategory('Shōnen');
      window.setTimeout(() => scrollToSection('comparativas'), 50);
      return;
    }
    if (section === 'comedia-romantica') {
      setCatalogCategory('Comedia Romántica');
      window.setTimeout(() => scrollToSection('comparativas'), 50);
      return;
    }
    if (section === 'seinen') {
      setCatalogCategory('Seinen');
      window.setTimeout(() => scrollToSection('comparativas'), 50);
      return;
    }
    if (section === 'como-funciona') {
      window.setTimeout(() => scrollToSection('como-funciona'), 50);
      return;
    }
    if (section === 'guias') {
      window.setTimeout(() => scrollToSection('guias'), 50);
    }
  };

  const handleResetFilters = () => {
    setActiveNav('catalogo');
    setCatalogCategory('Todos');
    setSearchQuery('');
    setActiveSearchQuery('');
  };

  // BLOQUEO 1: Guardar en Mi Vault exclusivo para usuarios autenticados
  const handleToggleSave = async (manga: MangaItem) => {
    if (!user) {
      const safePendingCover =
        (manga.cover && !manga.cover.startsWith('data:') ? manga.cover : '') ||
        liveCovers[manga.malId] ||
        '';
      try {
        sessionStorage.setItem('tenkai_pending_save_id', manga.id);
        sessionStorage.setItem(
          'tenkai_pending_save_v1',
          JSON.stringify({
            mangaId: manga.id,
            mangaTitle: manga.title,
            coverUrl: safePendingCover,
            region,
          })
        );
      } catch {
        // Ignore storage errors
      }
      setAuthModal({
        open: true,
        mode: 'register',
        reasonMessage: `Crea tu cuenta gratis en segundos para guardar "${manga.title}" en Mi Vault y sincronizar tus mangas en la nube.`,
        pendingSaveManga: manga,
        pendingSaveCatalog: null,
      });
      window.scrollTo({ top: 0 });
      return;
    }

    const exists = savedRecords.some((r) => r.manga_id === manga.id);
    if (exists) {
      try {
        await removeMangaFromVault({ userId: user.id, mangaId: manga.id });
        setSavedRecords((prev) => prev.filter((r) => r.manga_id !== manga.id));
        showToast(`${manga.title} eliminado de Mi Vault`);
      } catch {
        showToast('No se pudo eliminar de Mi Vault.');
      }
    } else {
      const safeCover =
        (manga.cover && !manga.cover.startsWith('data:') ? manga.cover : '') ||
        liveCovers[manga.malId] ||
        '';
      try {
        const created = await saveMangaToVault({
          userId: user.id,
          mangaId: manga.id,
          mangaTitle: manga.title,
          coverUrl: safeCover,
          region,
        });
        setSavedRecords((prev) => [created, ...prev.filter((r) => r.manga_id !== manga.id)]);
        showToast(`${manga.title} guardado en Mi Vault`);
      } catch {
        showToast('No se pudo guardar en Mi Vault.');
      }
    }
  };

  // Guardar cualquier título del catálogo de 50 mangas en Mi Vault (protegido por Supabase Auth)
  const handleToggleSaveCatalog = async (item: CatalogMangaItem, coverUrl: string) => {
    const catalogId = `catalog-${item.id}`;
    const safeCover = coverUrl.startsWith('data:')
      ? getCachedCatalogBookCover(item.id) || ''
      : coverUrl;

    if (!user) {
      try {
        sessionStorage.setItem('tenkai_pending_save_id', catalogId);
        sessionStorage.setItem(
          'tenkai_pending_save_v1',
          JSON.stringify({
            mangaId: catalogId,
            mangaTitle: item.title,
            coverUrl: safeCover || '',
            region,
          })
        );
      } catch {
        // Ignore storage errors
      }
      setAuthModal({
        open: true,
        mode: 'register',
        reasonMessage: `Crea tu cuenta gratis en segundos para guardar "${item.title}" en Mi Vault y sincronizar tus mangas en la nube.`,
        pendingSaveManga: null,
        pendingSaveCatalog: { item, coverUrl: safeCover },
      });
      window.scrollTo({ top: 0 });
      return;
    }

    const exists = savedRecords.some((r) => r.manga_id === catalogId);
    if (exists) {
      try {
        await removeMangaFromVault({ userId: user.id, mangaId: catalogId });
        setSavedRecords((prev) => prev.filter((r) => r.manga_id !== catalogId));
        showToast(`${item.title} eliminado de Mi Vault`);
      } catch {
        showToast('No se pudo eliminar de Mi Vault.');
      }
    } else {
      try {
        const created = await saveMangaToVault({
          userId: user.id,
          mangaId: catalogId,
          mangaTitle: item.title,
          coverUrl: safeCover || '',
          region,
        });
        setSavedRecords((prev) => [created, ...prev.filter((r) => r.manga_id !== catalogId)]);
        showToast(`${item.title} guardado en Mi Vault`);
      } catch {
        showToast('No se pudo guardar en Mi Vault.');
      }
    }
  };

  const handleRemoveFromDrawer = async (mangaId: string) => {
    if (!user) return;
    try {
      await removeMangaFromVault({ userId: user.id, mangaId });
      setSavedRecords((prev) => prev.filter((r) => r.manga_id !== mangaId));
      showToast('Manga eliminado de Mi Vault');
    } catch {
      showToast('Error al eliminar el manga.');
    }
  };

  // Búsqueda integrada directa: exacto -> Ficha Dedicada del Manga; amplio/externo -> Vista /find
  const runIntegratedSearch = (queryText: string, triggerExternalIfMissing = true) => {
    const clean = queryText.trim();
    if (!clean) return;
    headerSearchInputRef.current?.blur();
    setSearchQuery(clean);
    setActiveSearchQuery(clean);
    setRecentSearches(addRecentSearch(clean));

    const outcome = searchSeriesGroups(clean, ALL_SERIES_GROUPS);
    if (outcome.status === 'exact_series' && outcome.matches[0]) {
      setDetailTarget({
        seriesId: outcome.matches[0].series.seriesId,
        editionName: null,
        volumeNumber: outcome.parsed.requestedVolume,
        requestedVolume: outcome.parsed.requestedVolume,
        cameFromResults: false,
        externalSeries: null,
        syncId: createDetailSyncId(),
      });
      setViewMode('detail');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (triggerExternalIfMissing) {
      setExternalSearchNonce((prev) => prev + 1);
    }
    setViewMode('results');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openMangaDetailFromItem = (manga: MangaItem) => {
    setDetailTarget({
      seriesId: manga.seriesId,
      editionName: manga.editionName,
      volumeNumber: manga.volumeNumber,
      requestedVolume: null,
      cameFromResults: false,
      externalSeries: null,
      syncId: createDetailSyncId(),
    });
    setViewMode('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openMangaDetailFromCatalogItem = (
    catalogItem: CatalogMangaItem,
    volumeNumber = 1
  ) => {
    const matched = findMatchingSeriesGroup(catalogItem, ALL_SERIES_GROUPS);
    const targetSeries = matched || buildSeriesGroupFromCatalogItem(catalogItem);
    setDetailTarget({
      seriesId: targetSeries.seriesId,
      editionName: null,
      volumeNumber,
      requestedVolume: volumeNumber > 1 ? volumeNumber : null,
      cameFromResults: false,
      externalSeries: matched ? null : targetSeries,
      syncId: createDetailSyncId(),
    });
    setViewMode('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCorrectSearch = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setSearchOpenNonce((prev) => prev + 1);
    window.setTimeout(() => {
      headerSearchInputRef.current?.focus();
      headerSearchInputRef.current?.select();
    }, 180);
  };

  const handleClearSearch = () => {
    if (activeSearchQuery.trim()) {
      setRecentSearches(addRecentSearch(activeSearchQuery.trim()));
    }
    setSearchQuery('');
    setActiveSearchQuery('');
    if (viewMode === 'results') {
      setViewMode('catalog');
    }
  };

  const handleBackToCatalog = () => {
    const termToArchive =
      activeSearchQuery.trim() || (viewMode !== 'catalog' ? searchQuery.trim() : '');
    if (termToArchive) {
      setRecentSearches(addRecentSearch(termToArchive));
    }
    setViewMode('catalog');
    setSearchQuery('');
    setActiveSearchQuery('');
    setDetailTarget(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Guardar resultado externo en Mi Vault (también protegido por cuenta)
  const handleToggleSaveExternalManga = async (item: GroundedMangaResult) => {
    const volNum =
      item.volumeNumber !== null && item.volumeNumber >= 0 ? item.volumeNumber : 1;
    const fullTitle = `${item.seriesTitle} Tomo #${volNum}`;
    const safeCover = item.coverUrl || item.fallbackCoverUrl || '';

    if (!user) {
      try {
        sessionStorage.setItem('tenkai_pending_save_id', item.id);
        sessionStorage.setItem(
          'tenkai_pending_save_v1',
          JSON.stringify({
            mangaId: item.id,
            mangaTitle: fullTitle,
            coverUrl: safeCover.startsWith('data:') ? '' : safeCover,
            region,
          })
        );
      } catch {
        // Ignore storage errors
      }
      setAuthModal({
        open: true,
        mode: 'register',
        reasonMessage: `Crea tu cuenta gratis en segundos para guardar "${fullTitle}" en Mi Vault y sincronizar tus mangas en la nube.`,
        pendingSaveManga: null,
        pendingSaveCatalog: null,
      });
      window.scrollTo({ top: 0 });
      return;
    }

    const exists = savedRecords.some((r) => r.manga_id === item.id);

    if (exists) {
      try {
        await removeMangaFromVault({ userId: user.id, mangaId: item.id });
        setSavedRecords((prev) => prev.filter((r) => r.manga_id !== item.id));
        showToast(`${fullTitle} eliminado de Mi Vault`);
      } catch {
        showToast('No se pudo eliminar de Mi Vault.');
      }
    } else {
      try {
        const created = await saveMangaToVault({
          userId: user.id,
          mangaId: item.id,
          mangaTitle: fullTitle,
          coverUrl: item.coverUrl || item.fallbackCoverUrl || '',
          region,
        });
        setSavedRecords((prev) => [created, ...prev.filter((r) => r.manga_id !== item.id)]);
        showToast(`${fullTitle} guardado en Mi Vault`);
      } catch {
        showToast('No se pudo guardar en Mi Vault.');
      }
    }
  };

  // Completa el guardado pendiente tras iniciar sesión (incluso tras redirección Google OAuth)
  useEffect(() => {
    if (!user) return;
    type PendingSavePayload = {
      mangaId: string;
      mangaTitle: string;
      coverUrl?: string;
      region?: RegionCode;
    };

    const readPendingPayload = (): PendingSavePayload | null => {
      try {
        const rawPayload = sessionStorage.getItem('tenkai_pending_save_v1');
        if (!rawPayload) return null;
        sessionStorage.removeItem('tenkai_pending_save_v1');
        const parsed = JSON.parse(rawPayload) as Partial<PendingSavePayload> | null;
        if (parsed && typeof parsed.mangaId === 'string' && typeof parsed.mangaTitle === 'string') {
          return {
            mangaId: parsed.mangaId,
            mangaTitle: parsed.mangaTitle,
            coverUrl: parsed.coverUrl,
            region: parsed.region,
          };
        }
      } catch {
        // Ignore storage errors
      }
      return null;
    };

    const pendingPayload = readPendingPayload();
    let pendingId: string | null = null;
    try {
      pendingId = sessionStorage.getItem('tenkai_pending_save_id');
      if (pendingId) sessionStorage.removeItem('tenkai_pending_save_id');
    } catch {
      return;
    }

    if (pendingPayload) {
      void saveMangaToVault({
        userId: user.id,
        mangaId: pendingPayload.mangaId,
        mangaTitle: pendingPayload.mangaTitle,
        coverUrl: pendingPayload.coverUrl || '',
        region: pendingPayload.region || region,
      })
        .then((created) => {
          setSavedRecords((prev) => [
            created,
            ...prev.filter((r) => r.manga_id !== pendingPayload.mangaId),
          ]);
          showToast(
            `¡Bienvenido, ${user.name}! "${pendingPayload.mangaTitle}" se guardó en Mi Vault.`
          );
        })
        .catch(() => {
          // Ignore silent errors
        });
      return;
    }

    if (!pendingId) return;

    const catalogMatch = pendingId.match(/^catalog-(\d+)(?:-vol-(\d+))?$/);
    if (catalogMatch) {
      const pendingCatalog = MANGA_CATALOG.find((c) => String(c.id) === catalogMatch[1]);
      if (!pendingCatalog) return;
      const volNum = catalogMatch[2] ? Number(catalogMatch[2]) : null;
      const saveTitle =
        volNum !== null ? `${pendingCatalog.title} Tomo #${volNum}` : pendingCatalog.title;
      void saveMangaToVault({
        userId: user.id,
        mangaId: pendingId,
        mangaTitle: saveTitle,
        coverUrl: getCachedCatalogBookCover(pendingCatalog.id) || '',
        region,
      })
        .then((created) => {
          setSavedRecords((prev) => [
            created,
            ...prev.filter((r) => r.manga_id !== pendingId),
          ]);
          showToast(`¡Bienvenido, ${user.name}! "${saveTitle}" se guardó en Mi Vault.`);
        })
        .catch(() => {
          // Ignore silent errors
        });
      return;
    }

    const baseSeriesId = pendingId.replace(/-vol-\d+$/, '');
    const volSuffixMatch = pendingId.match(/-vol-(\d+)$/);
    const pendingManga =
      CATALOG.find((m) => m.id === pendingId) ||
      CATALOG.find((m) => m.seriesId === baseSeriesId);
    if (!pendingManga) return;

    const saveTitle = volSuffixMatch
      ? `${pendingManga.seriesTitle} Tomo #${volSuffixMatch[1]}`
      : pendingManga.title;

    void saveMangaToVault({
      userId: user.id,
      mangaId: pendingId,
      mangaTitle: saveTitle,
      coverUrl: liveCovers[pendingManga.malId] || pendingManga.cover,
      region,
    })
      .then((created) => {
        setSavedRecords((prev) => [created, ...prev.filter((r) => r.manga_id !== pendingId)]);
        showToast(`¡Bienvenido, ${user.name}! "${saveTitle}" se guardó en Mi Vault.`);
      })
      .catch(() => {
        // Ignore silent errors
      });
  }, [user, liveCovers, region]);

  const handleAuthSuccess = async (profile: UserProfile) => {
    setUser(profile);
    await loadVaultForUser(profile);

    type PendingSavePayload = {
      mangaId: string;
      mangaTitle: string;
      coverUrl?: string;
      region?: RegionCode;
    };

    const readPendingDirectPayload = (): PendingSavePayload | null => {
      try {
        const rawPayload = sessionStorage.getItem('tenkai_pending_save_v1');
        if (!rawPayload) return null;
        sessionStorage.removeItem('tenkai_pending_save_v1');
        const parsed = JSON.parse(rawPayload) as Partial<PendingSavePayload> | null;
        if (parsed && typeof parsed.mangaId === 'string' && typeof parsed.mangaTitle === 'string') {
          return {
            mangaId: parsed.mangaId,
            mangaTitle: parsed.mangaTitle,
            coverUrl: parsed.coverUrl,
            region: parsed.region,
          };
        }
      } catch {
        // Ignore
      }
      return null;
    };

    let pending = authModal.pendingSaveManga || null;
    let pendingCatalog = authModal.pendingSaveCatalog || null;
    const pendingDirectPayload = readPendingDirectPayload();

    try {
      if (!pending && !pendingCatalog && !pendingDirectPayload) {
        const pendingId = sessionStorage.getItem('tenkai_pending_save_id');
        if (pendingId) {
          const catMatch = pendingId.match(/^catalog-(\d+)(?:-vol-(\d+))?$/);
          if (catMatch) {
            const matched = MANGA_CATALOG.find((c) => String(c.id) === catMatch[1]);
            if (matched) {
              pendingCatalog = {
                item: matched,
                coverUrl: getCachedCatalogBookCover(matched.id) || '',
              };
            }
          } else {
            pending = CATALOG.find((m) => m.id === pendingId) || null;
          }
        }
      }
      sessionStorage.removeItem('tenkai_pending_save_id');
    } catch {
      // Ignore
    }

    setAuthModal({
      open: false,
      mode: 'login',
      reasonMessage: null,
      pendingSaveManga: null,
      pendingSaveCatalog: null,
    });

    if (pendingDirectPayload) {
      try {
        const created = await saveMangaToVault({
          userId: profile.id,
          mangaId: pendingDirectPayload.mangaId,
          mangaTitle: pendingDirectPayload.mangaTitle,
          coverUrl: pendingDirectPayload.coverUrl || '',
          region: pendingDirectPayload.region || region,
        });
        setSavedRecords((prev) => [
          created,
          ...prev.filter((r) => r.manga_id !== pendingDirectPayload.mangaId),
        ]);
        showToast(
          `¡Bienvenido, ${profile.name}! "${pendingDirectPayload.mangaTitle}" se guardó en Mi Vault.`
        );
        return;
      } catch {
        // Fallback toast below
      }
    }

    if (pendingCatalog) {
      const catalogMangaId = `catalog-${pendingCatalog.item.id}`;
      try {
        const created = await saveMangaToVault({
          userId: profile.id,
          mangaId: catalogMangaId,
          mangaTitle: pendingCatalog.item.title,
          coverUrl:
            (pendingCatalog.coverUrl && !pendingCatalog.coverUrl.startsWith('data:')
              ? pendingCatalog.coverUrl
              : '') ||
            getCachedCatalogBookCover(pendingCatalog.item.id) ||
            '',
          region,
        });
        setSavedRecords((prev) => [
          created,
          ...prev.filter((r) => r.manga_id !== catalogMangaId),
        ]);
        showToast(
          `¡Bienvenido, ${profile.name}! "${pendingCatalog.item.title}" se guardó en Mi Vault.`
        );
        return;
      } catch {
        // Fallback toast below
      }
    }

    if (pending) {
      try {
        const created = await saveMangaToVault({
          userId: profile.id,
          mangaId: pending.id,
          mangaTitle: pending.title,
          coverUrl: liveCovers[pending.malId] || pending.cover,
          region,
        });
        setSavedRecords((prev) => [created, ...prev.filter((r) => r.manga_id !== pending!.id)]);
        showToast(`¡Bienvenido, ${profile.name}! "${pending.title}" se guardó en Mi Vault.`);
        return;
      } catch {
        // Fallback toast below
      }
    }

    showToast(`¡Bienvenido a Tenkai Vault, ${profile.name}! Mi Vault sincronizado.`);
  };

  const handleLogout = async () => {
    await signOutUser();
    setUser(null);
    setSavedRecords([]);
    setVaultOpen(false);
    showToast('Sesión cerrada correctamente.');
  };

  const savedIds = useMemo(() => savedRecords.map((r) => r.manga_id), [savedRecords]);

  if (authModal.open) {
    return (
      <Suspense fallback={<LazyViewFallback />}>
        <AuthPage
          mode={authModal.mode}
          reasonMessage={authModal.reasonMessage}
          onModeChange={(mode) => setAuthModal((prev) => ({ ...prev, mode }))}
          onBack={() => {
            try {
              sessionStorage.removeItem('tenkai_pending_save_id');
              sessionStorage.removeItem('tenkai_pending_save_v1');
            } catch {
              // Ignore
            }
            setAuthModal({
              open: false,
              mode: 'login',
              reasonMessage: null,
              pendingSaveManga: null,
              pendingSaveCatalog: null,
            });
          }}
          onAuthSuccess={handleAuthSuccess}
        />
      </Suspense>
    );
  }

  if (viewMode === 'admin') {
    return (
      <Suspense fallback={<LazyViewFallback />}>
        <AdminPricesPage
          allSeries={ALL_SERIES_GROUPS}
          user={user}
          authReady={authReady}
          onAuthSuccess={handleAuthSuccess}
          onBackToSite={handleBackToCatalog}
          onUserSignedOut={() => {
            setUser(null);
            setSavedRecords([]);
            setVaultOpen(false);
          }}
        />
      </Suspense>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0B14] text-white">
      <Navbar
        region={region}
        onRegionChange={handleRegionChange}
        activeNav={activeNav}
        onNavSelect={handleNavSelect}
        onOpenAuth={(mode) => {
          setAuthModal({ open: true, mode, reasonMessage: null, pendingSaveManga: null });
          window.scrollTo({ top: 0 });
        }}
        user={user}
        savedCount={savedRecords.length}
        onOpenVault={() => setVaultOpen(true)}
        mangas={UNIFIED_MANGA_ITEMS}
        liveCovers={liveCovers}
        liveCatalogCovers={liveCatalogCovers}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSubmitSearch={(q) => runIntegratedSearch(q, true)}
        onSelectSuggestion={(seriesTitle) => runIntegratedSearch(seriesTitle, true)}
        onClearSearch={handleClearSearch}
        recentSearches={recentSearches}
        onClearRecentSearches={() => {
          setRecentSearches(clearRecentSearches());
          showToast('Historial de búsquedas limpiado.');
        }}
        searchInputRef={headerSearchInputRef}
        forceOpenNonce={searchOpenNonce}
      />

      <main className="flex-1">
        {viewMode === 'detail' && detailTarget ? (
          (() => {
            const matchedSeries =
              detailTarget.externalSeries ||
              ALL_SERIES_GROUPS.find((s) => s.seriesId === detailTarget.seriesId);
            if (!matchedSeries) return null;
            return (
              <Suspense fallback={<LazyViewFallback />}>
                <MangaDetailView
                  key={detailTarget.seriesId}
                  series={matchedSeries}
                  allSeries={ALL_SERIES_GROUPS}
                  initialEditionName={detailTarget.editionName}
                  initialVolumeNumber={detailTarget.volumeNumber}
                  requestedVolume={detailTarget.requestedVolume}
                  routeSyncId={detailTarget.syncId ?? 0}
                  cameFromResults={detailTarget.cameFromResults}
                  region={region}
                  onRegionChange={handleRegionChange}
                  liveCovers={liveCovers}
                  liveCatalogCovers={liveCatalogCovers}
                  savedIds={savedIds}
                  userId={user?.id || null}
                  userEmail={user?.email || null}
                  onVolumeOrEditionChange={(volumeNumber, editionName) => {
                    setDetailTarget((prev) =>
                      prev
                        ? {
                            ...prev,
                            volumeNumber,
                            requestedVolume: volumeNumber,
                            editionName,
                          }
                        : prev
                    );
                  }}
                  onToggleSave={(manga) => {
                    void handleToggleSave(manga);
                  }}
                  onSelectRelatedSeries={(nextSeries) => {
                    setDetailTarget({
                      seriesId: nextSeries.seriesId,
                      editionName: null,
                      volumeNumber: null,
                      requestedVolume: null,
                      cameFromResults: detailTarget.cameFromResults,
                      externalSeries: null,
                      syncId: createDetailSyncId(),
                    });
                    setViewMode('detail');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onBackToCatalog={handleBackToCatalog}
                  onBackToResults={() => {
                    setViewMode('results');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onTrackOfferClick={(title, store) =>
                    showToast(`Abriendo oferta de ${title} en ${store}...`)
                  }
                  onNotifyToast={showToast}
                />
              </Suspense>
            );
          })()
        ) : viewMode === 'results' && activeSearchQuery ? (
          <Suspense fallback={<LazyViewFallback />}>
            <SearchResultsSection
              query={activeSearchQuery}
              externalSearchNonce={externalSearchNonce}
              region={region}
              catalog={UNIFIED_MANGA_ITEMS}
              seriesGroups={ALL_SERIES_GROUPS}
              liveCovers={liveCovers}
              liveCatalogCovers={liveCatalogCovers}
              savedIds={savedIds}
              onOpenSeriesDetail={(series, requestedVol) => {
                setDetailTarget({
                  seriesId: series.seriesId,
                  editionName: null,
                  volumeNumber: requestedVol,
                  requestedVolume: requestedVol,
                  cameFromResults: true,
                  externalSeries: null,
                  syncId: createDetailSyncId(),
                });
                setViewMode('detail');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenExternalDetail={(externalSeries, requestedVol) => {
                saveExternalSeriesToSession(externalSeries);
                setDetailTarget({
                  seriesId: externalSeries.seriesId,
                  editionName: null,
                  volumeNumber: requestedVol,
                  requestedVolume: requestedVol,
                  cameFromResults: true,
                  externalSeries,
                  syncId: createDetailSyncId(),
                });
                setViewMode('detail');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onToggleSaveExternalManga={handleToggleSaveExternalManga}
              onCorrectSearch={handleCorrectSearch}
              onBackToCatalog={handleBackToCatalog}
              onTrackOfferClick={(title, store) =>
                showToast(`Abriendo oferta de ${title} en ${store}...`)
              }
            />
          </Suspense>
        ) : (
          <>
            <HeroSection
              mangas={CATALOG}
              liveCovers={liveCovers}
              liveCatalogCovers={liveCatalogCovers}
              region={region}
              onSelectManga={openMangaDetailFromItem}
              onSelectCatalogItem={openMangaDetailFromCatalogItem}
              onQuickSearch={(q) => runIntegratedSearch(q, true)}
              onFocusSearch={handleCorrectSearch}
            />

            <StatsBar />

            <HowItWorksSection />

            <ComparatorSection
              activeCategory={catalogCategory}
              onCategoryChange={(cat) => {
                setCatalogCategory(cat);
                if (cat === 'Deportes') setActiveNav('deportes');
                else if (cat === 'Shōnen') setActiveNav('shonen');
                else if (cat === 'Comedia Romántica') setActiveNav('comedia-romantica');
                else if (cat === 'Seinen') setActiveNav('seinen');
                else setActiveNav('catalogo');
              }}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onResetFilters={handleResetFilters}
              onExternalSearch={(q) => runIntegratedSearch(q, true)}
              savedIds={savedIds}
              liveCatalogCovers={liveCatalogCovers}
              initialShowAll={catalogShowAll}
              onShowAllChange={setCatalogShowAll}
              onToggleSaveCatalog={handleToggleSaveCatalog}
              onSelectCatalogManga={openMangaDetailFromCatalogItem}
              onTrackOfferClick={(title, store) =>
                showToast(`Abriendo compra de ${title} en ${store}...`)
              }
              userId={user?.id || null}
              onOpenAuth={(mode) => {
                setAuthModal({
                  open: true,
                  mode,
                  reasonMessage:
                    'Inicia sesión o crea tu cuenta gratis para ver todo el catálogo de mangas y guardar tus favoritos en Mi Vault.',
                  pendingSaveManga: null,
                  pendingSaveCatalog: null,
                });
                window.scrollTo({ top: 0 });
              }}
            />

            <GuidesSection onSelectGuide={setSelectedGuide} />
          </>
        )}
      </main>

      <Footer
        onNavSelect={handleNavSelect}
        onOpenLegal={setLegalTopic}
        user={user}
        onOpenAuth={(mode) => {
          setAuthModal({ open: true, mode, reasonMessage: null, pendingSaveManga: null });
          window.scrollTo({ top: 0 });
        }}
        onAuthSuccess={handleAuthSuccess}
        onNotifyToast={showToast}
      />

      {/* Cajón lateral "Mi Vault" y Modales cargados bajo demanda */}
      <Suspense fallback={null}>
        {vaultOpen && (
          <VaultDrawer
            open={vaultOpen}
            onClose={() => setVaultOpen(false)}
            user={user}
            onLogout={handleLogout}
            savedRecords={savedRecords}
            liveCovers={liveCovers}
            liveCatalogCovers={liveCatalogCovers}
            region={region}
            onSelectManga={(manga) => {
              setVaultOpen(false);
              openMangaDetailFromItem(manga);
            }}
            onSelectCatalogManga={(catItem, volumeNumber) => {
              setVaultOpen(false);
              openMangaDetailFromCatalogItem(catItem, volumeNumber ?? 1);
            }}
            onSearchSavedTitle={(title) => {
              setVaultOpen(false);
              runIntegratedSearch(title, true);
            }}
            onRemoveSaved={handleRemoveFromDrawer}
          />
        )}

        {selectedGuide && (
          <GuideModal
            guide={selectedGuide}
            onClose={() => setSelectedGuide(null)}
            onExploreGenre={(genre) => {
              setViewMode('catalog');
              setCatalogCategory(mapGenreToCatalogCategory(genre));
              window.setTimeout(() => scrollToSection('comparativas'), 50);
            }}
          />
        )}

        {legalTopic && (
          <LegalModal topic={legalTopic} onClose={() => setLegalTopic(null)} />
        )}
      </Suspense>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 right-4 z-50 rounded-xl border border-violet-400/35 bg-[#141229]/95 px-4 py-2.5 text-center text-xs font-medium text-white shadow-[0_12px_32px_rgba(0,0,0,0.6)] backdrop-blur-md sm:left-auto sm:right-5 sm:bottom-5 sm:text-left"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
