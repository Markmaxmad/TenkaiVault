import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import type { CatalogFilterCategory } from './components/ComparatorSection';
import { ComparatorSection } from './components/ComparatorSection';
import { BetaBanner } from './components/BetaBanner';
import { Footer, LegalTopic } from './components/Footer';
import { GuidesSection } from './components/GuidesSection';
import { HeroSection } from './components/HeroSection';
import { Navbar, NavSectionKey } from './components/Navbar';
import { StatsBar } from './components/StatsBar';
import { HowItWorksSection } from './components/HowItWorksSection';

const AdminPricesPage = lazy(() =>
  import('./components/AdminPricesPage').then((m) => ({ default: m.AdminPricesPage }))
);
const AuthPage = lazy(() =>
  import('./components/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const MangaDetailView = lazy(() =>
  import('./components/MangaDetailView').then((m) => ({ default: m.MangaDetailView }))
);
const SearchResultsSection = lazy(() =>
  import('./components/SearchResultsSection').then((m) => ({ default: m.SearchResultsSection }))
);
const VaultDrawer = lazy(() =>
  import('./components/VaultDrawer').then((m) => ({ default: m.VaultDrawer }))
);
const GuideModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.GuideModal }))
);
const LegalModal = lazy(() =>
  import('./components/Modals').then((m) => ({ default: m.LegalModal }))
);

function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex min-h-[46vh] max-w-3xl flex-col items-center justify-center px-4 py-12"
    >
      <div className="w-full rounded-2xl border border-white/10 bg-[#121222]/80 p-4 backdrop-blur-md sm:p-6">
        <div className="flex items-center gap-2.5 text-xs font-semibold text-violet-200 sm:text-sm">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-violet-400" aria-hidden="true" />
          <span>Cargando vista...</span>
        </div>
        <div className="mt-4 flex gap-3.5 sm:gap-5" aria-hidden="true">
          <div className="animate-tenkai-shimmer h-28 w-20 shrink-0 rounded-xl border border-white/10 sm:h-40 sm:w-28" />
          <div className="flex-1 space-y-2.5 pt-1">
            <div className="animate-tenkai-shimmer h-4 w-2/3 rounded-md" />
            <div className="animate-tenkai-shimmer h-3 w-1/3 rounded-md" />
            <div className="animate-tenkai-shimmer h-3 w-full rounded-md" />
            <div className="animate-tenkai-shimmer h-3 w-4/5 rounded-md" />
            <div className="flex gap-2 pt-2">
              <div className="animate-tenkai-shimmer h-8 w-24 rounded-lg" />
              <div className="animate-tenkai-shimmer h-8 w-20 rounded-lg" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
import { CatalogMangaItem, MANGA_CATALOG } from './data/mangaCatalog';
import { MANGAS } from './data/mangas.js';
import {
  buildSeriesGroupFromCatalogItem,
  findMatchingSeriesGroup,
  mergeCatalogWithSeriesGroups,
} from './lib/catalogAdapter';
import {
  groupCatalogBySeries,
  normalizeText,
  parseSearchQuery,
  SeriesGroup,
} from './lib/mangaSearch';
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
} from './lib/recentSearches';
import {
  clearAuthParamsFromUrl,
  extractAuthErrorFromUrl,
  fetchSavedMangasWithStatus,
  fetchStockAlertsWithStatus,
  getCurrentUser,
  hasAuthCallbackInUrl,
  hasPersistedSessionHint,
  isSupabaseConfigured,
  removeMangaFromVault,
  removeStockAlert,
  renewMangaInVault,
  saveMangaToVault,
  signOutUser,
  subscribeToAuthStateChange,
} from './lib/supabase.js';
import {
  getCachedCatalog50Covers,
  syncCatalog50Covers,
} from './services/coverService';
import {
  getCachedTenraiCovers,
  syncTenraiCovers,
} from './services/tenraiApi';
import {
  BuyingGuide,
  GroundedMangaResult,
  MangaItem,
  RegionCode,
  SavedMangaRecord,
  StockAlertRecord,
  UserProfile,
  VaultSyncIssue,
} from './types/manga';

type ToastTone = 'info' | 'success' | 'warning' | 'error';

interface ToastPayload {
  message: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

const REGION_STORAGE_KEY = 'tenkai_region_v1';

function readInitialRegion(): RegionCode {
  try {
    const raw = localStorage.getItem(REGION_STORAGE_KEY);
    if (raw === 'LATAM') {
      return 'LATAM';
    }
    if (raw === 'ES' || raw === 'MX') {
      localStorage.setItem(REGION_STORAGE_KEY, 'LATAM');
    }
  } catch {
    // Ignorar errores de acceso a almacenamiento
  }
  return 'LATAM';
}

interface ActiveSeriesDetailState {
  series: SeriesGroup;
  initialEditionName: string | null;
  initialVolumeNumber: number | null;
  requestedVolume: number | null;
  routeSyncId: number;
  cameFromResults: boolean;
}

type AppViewRoute =
  | { kind: 'home' }
  | { kind: 'auth'; mode: 'login' | 'register' | 'recovery' }
  | { kind: 'admin' };

function parseHashRoute(): {
  view: 'home' | 'auth' | 'admin' | 'search' | 'detail';
  authMode?: 'login' | 'register' | 'recovery';
  query?: string;
  seriesKey?: string;
  vol?: number | null;
} {
  if (typeof window === 'undefined') return { view: 'home' };
  const rawHash = window.location.hash || '';
  if (!rawHash || rawHash === '#' || rawHash === '#/') {
    return { view: 'home' };
  }

  if (rawHash.startsWith('#/admin')) {
    return { view: 'admin' };
  }

  if (rawHash.startsWith('#/auth')) {
    const authMode = rawHash.includes('recovery')
      ? 'recovery'
      : rawHash.includes('register')
        ? 'register'
        : 'login';
    return { view: 'auth', authMode };
  }

  if (rawHash.startsWith('#/buscar/')) {
    const q = decodeURIComponent(rawHash.slice('#/buscar/'.length)).trim();
    return q ? { view: 'search', query: q } : { view: 'home' };
  }

  if (rawHash.startsWith('#/manga/')) {
    const [pathPart, qs] = rawHash.slice('#/manga/'.length).split('?');
    const seriesKey = decodeURIComponent(pathPart || '').trim();
    let vol: number | null = null;
    if (qs) {
      const params = new URLSearchParams(qs);
      const volRaw = params.get('tomo');
      if (volRaw !== null && Number.isFinite(Number(volRaw))) {
        vol = Number(volRaw);
      }
    }
    return seriesKey ? { view: 'detail', seriesKey, vol } : { view: 'home' };
  }

  return { view: 'home' };
}

function normalizeHashTarget(nextHash: string): string {
  if (!nextHash || nextHash === '#' || nextHash === '#/') {
    return `${window.location.pathname}${window.location.search}`;
  }
  return nextHash;
}

function getCurrentHistoryDepth(): number {
  const depth = Number((window.history.state as { depth?: number } | null)?.depth);
  return Number.isFinite(depth) && depth >= 0 ? depth : 0;
}

function navigateHash(nextHash: string, mode: 'push' | 'replace' = 'push') {
  const currentHash = window.location.hash || '';
  const targetHash = !nextHash || nextHash === '#' || nextHash === '#/' ? '' : nextHash;
  const targetUrl = normalizeHashTarget(nextHash);
  const currentDepth = getCurrentHistoryDepth();

  if (currentHash === targetHash || mode === 'replace') {
    window.history.replaceState({ tenkai: true, depth: currentDepth }, '', targetUrl);
    return;
  }

  window.history.pushState({ tenkai: true, depth: currentDepth + 1 }, '', targetUrl);
}

export function App() {
  const catalogMangas = MANGAS as MangaItem[];
  const curatedSeriesGroups = useMemo(
    () => groupCatalogBySeries(catalogMangas),
    [catalogMangas]
  );
  const allSeriesGroups = useMemo(
    () => mergeCatalogWithSeriesGroups(curatedSeriesGroups, MANGA_CATALOG),
    [curatedSeriesGroups]
  );

  const [region, setRegion] = useState<RegionCode>(() => readInitialRegion());
  const [activeNav, setActiveNav] = useState<NavSectionKey>('inicio');
  const [activeCategory, setActiveCategory] = useState<CatalogFilterCategory>('Todos');
  const [catalogFilterQuery, setCatalogFilterQuery] = useState('');
  const [showAllCatalog, setShowAllCatalog] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [externalSearchNonce, setExternalSearchNonce] = useState(0);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => getRecentSearches());
  const [forceOpenSearchNonce, setForceOpenSearchNonce] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [appRoute, setAppRoute] = useState<AppViewRoute>(() => {
    const initial = parseHashRoute();
    if (initial.view === 'admin') return { kind: 'admin' };
    if (initial.view === 'auth') return { kind: 'auth', mode: initial.authMode || 'login' };
    return { kind: 'home' };
  });
  const [authReasonMessage, setAuthReasonMessage] = useState<string | null>(null);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [savedRecords, setSavedRecords] = useState<SavedMangaRecord[]>([]);
  const [vaultSyncIssue, setVaultSyncIssue] = useState<VaultSyncIssue | null>(null);
  const [expiredVaultNotice, setExpiredVaultNotice] = useState<{
    count: number;
    titles: string[];
  } | null>(null);
  const [stockAlerts, setStockAlerts] = useState<StockAlertRecord[]>([]);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [vaultMounted, setVaultMounted] = useState(false);

  useEffect(() => {
    if (vaultOpen) {
      setVaultMounted(true);
    }
  }, [vaultOpen]);

  const [detailState, setDetailState] = useState<ActiveSeriesDetailState | null>(null);
  const routeSyncCounterRef = useRef(1);

  const [activeGuide, setActiveGuide] = useState<BuyingGuide | null>(null);
  const [legalTopic, setLegalTopic] = useState<LegalTopic | null>(null);
  const submittedSearchRef = useRef(submittedSearch);
  useEffect(() => {
    submittedSearchRef.current = submittedSearch;
  }, [submittedSearch]);

  const activeOverlayRef = useRef<'vault' | 'guide' | 'legal' | null>(null);
  const overlayTokenRef = useRef<string | null>(null);

  const pushOverlayHistory = useCallback((kind: 'vault' | 'guide' | 'legal') => {
    if (activeOverlayRef.current === kind) return;
    const token = `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    activeOverlayRef.current = kind;
    overlayTokenRef.current = token;
    window.history.pushState(
      {
        ...(window.history.state && typeof window.history.state === 'object'
          ? window.history.state
          : {}),
        tenkai: true,
        depth: getCurrentHistoryDepth() + 1,
        overlay: kind,
        overlayToken: token,
      },
      '',
      window.location.href
    );
  }, []);

  const closeOverlay = useCallback(
    (kind: 'vault' | 'guide' | 'legal', viaNavigation = false) => {
      if (kind === 'vault') setVaultOpen(false);
      if (kind === 'guide') setActiveGuide(null);
      if (kind === 'legal') setLegalTopic(null);

      if (activeOverlayRef.current === kind) {
        const currentToken = (window.history.state as { overlayToken?: string } | null)
          ?.overlayToken;
        const matchesTop = currentToken && currentToken === overlayTokenRef.current;
        activeOverlayRef.current = null;
        overlayTokenRef.current = null;
        if (matchesTop) {
          if (viaNavigation) {
            window.history.replaceState(
              { tenkai: true, depth: getCurrentHistoryDepth() },
              '',
              window.location.href
            );
          } else {
            window.history.back();
          }
        }
      }
    },
    []
  );

  const openVaultOverlay = useCallback(() => {
    pushOverlayHistory('vault');
    setVaultOpen(true);
  }, [pushOverlayHistory]);

  const openGuideOverlay = useCallback(
    (guide: BuyingGuide) => {
      pushOverlayHistory('guide');
      setActiveGuide(guide);
    },
    [pushOverlayHistory]
  );

  const openLegalOverlay = useCallback(
    (topic: LegalTopic) => {
      pushOverlayHistory('legal');
      setLegalTopic(topic);
    },
    [pushOverlayHistory]
  );
  const [toastState, setToastState] = useState<{
    message: string;
    tone: ToastTone;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const allMalIds = useMemo(
    () => Array.from(new Set(catalogMangas.map((m) => m.malId).filter((id) => id > 0))),
    [catalogMangas]
  );
  const allCatalogIds = useMemo(() => MANGA_CATALOG.map((item) => item.id), []);

  const [liveCovers, setLiveCovers] = useState<Record<number, string>>(() =>
    getCachedTenraiCovers(allMalIds)
  );
  const [liveCatalogCovers, setLiveCatalogCovers] = useState<Record<number, string>>(() =>
    getCachedCatalog50Covers(allCatalogIds)
  );

  const dismissToast = useCallback(() => {
    setToastState(null);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  }, []);

  const showToast = useCallback((input: string | ToastPayload) => {
    const raw = typeof input === 'string' ? { message: input } : input;
    const lower = raw.message.toLowerCase();
    let resolvedTone: ToastTone = raw.tone || 'info';
    if (!raw.tone) {
      if (
        lower.includes('falta crear') ||
        lower.includes('falta configurar') ||
        lower.includes('permiso denegado') ||
        lower.includes('solo en este navegador') ||
        lower.includes('pendiente') ||
        lower.includes('respaldo local') ||
        lower.includes('expiró')
      ) {
        resolvedTone = 'warning';
      } else if (
        lower.includes('no se pudo') ||
        lower.includes('no pudimos') ||
        lower.includes('error')
      ) {
        resolvedTone = 'error';
      } else if (
        lower.includes('guardado en mi vault') ||
        lower.includes('activada') ||
        lower.includes('bienvenido') ||
        lower.includes('sincronizado')
      ) {
        resolvedTone = 'success';
      }
    }

    const duration =
      raw.durationMs ?? (resolvedTone === 'warning' || resolvedTone === 'error' ? 6200 : 3600);

    setToastState({
      message: raw.message,
      tone: resolvedTone,
      actionLabel: raw.actionLabel,
      onAction: raw.onAction,
    });

    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastState(null);
      toastTimerRef.current = null;
    }, duration);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Guardar región seleccionada (por ahora enfocado en USD / LATAM; España desactivada)
  const handleRegionChange = useCallback((nextRegion: RegionCode) => {
    if (nextRegion !== 'LATAM') {
      return;
    }
    setRegion('LATAM');
    try {
      localStorage.setItem(REGION_STORAGE_KEY, 'LATAM');
    } catch {
      // Ignorar errores de almacenamiento
    }
  }, []);

  // Carga inicial de portadas reales del catálogo
  useEffect(() => {
    const controller = new AbortController();
    void syncTenraiCovers(
      allMalIds,
      (malId, coverUrl) => {
        setLiveCovers((prev) => (prev[malId] ? prev : { ...prev, [malId]: coverUrl }));
      },
      controller.signal
    );
    void syncCatalog50Covers(
      MANGA_CATALOG,
      (catalogId, coverUrl) => {
        setLiveCatalogCovers((prev) =>
          prev[catalogId] ? prev : { ...prev, [catalogId]: coverUrl }
        );
      },
      controller.signal
    );

    return () => controller.abort();
  }, [allMalIds]);

  // Autenticación y carga de Mi Vault + Alertas de stock
  const refreshVaultForUser = useCallback(
    async (u: UserProfile | null) => {
      if (!u) {
        setSavedRecords([]);
        setStockAlerts([]);
        setVaultSyncIssue(null);
        setExpiredVaultNotice(null);
        return;
      }
      console.debug('[Tenkai Vault][UI] Cargando Mi Vault para usuario:', {
        userId: u.id,
        isDemo: Boolean(u.isDemo),
      });
      try {
        const [vaultRes, alertsRes] = await Promise.all([
          fetchSavedMangasWithStatus(u.id),
          fetchStockAlertsWithStatus(u.id),
        ]);
        setSavedRecords(vaultRes.records as SavedMangaRecord[]);
        setVaultSyncIssue((vaultRes.syncIssue as VaultSyncIssue | null) || null);
        setStockAlerts(alertsRes.alerts as StockAlertRecord[]);

        const removedCount = Number(vaultRes.expiredRemovedCount || 0);
        const removedTitles = Array.isArray(vaultRes.expiredRemovedTitles)
          ? (vaultRes.expiredRemovedTitles as string[])
          : [];
        if (removedCount > 0) {
          setExpiredVaultNotice({ count: removedCount, titles: removedTitles });
          showToast({
            message:
              removedCount === 1
                ? '1 manga expiró tras 30 días y se eliminó de Mi Vault.'
                : `${removedCount} mangas expiraron tras 30 días y se eliminaron de Mi Vault.`,
            tone: 'info',
          });
        }

        console.debug('[Tenkai Vault][UI] Carga de Mi Vault completada:', {
          savedCount: vaultRes.records.length,
          vaultSyncIssue: vaultRes.syncIssue || null,
          expiredRemovedCount: removedCount,
          alertsCount: alertsRes.alerts.length,
          alertSyncIssue: alertsRes.syncIssue || null,
        });
      } catch (err) {
        console.error('[Tenkai Vault][UI] Excepción inesperada en refreshVaultForUser:', err);
      }
    },
    [showToast]
  );

  useEffect(() => {
    let active = true;
    const urlAuthError = extractAuthErrorFromUrl();
    if (urlAuthError) {
      setAuthReasonMessage(`No se pudo completar el acceso: ${urlAuthError}`);
      setAppRoute({ kind: 'auth', mode: 'login' });
      navigateHash('#/auth/login', 'replace');
    }

    const shouldCheckAuth =
      isSupabaseConfigured || hasPersistedSessionHint() || hasAuthCallbackInUrl();

    if (!shouldCheckAuth) {
      setAuthReady(true);
    } else {
      void getCurrentUser()
        .then((resolved) => {
          if (!active) return;
          setUser(resolved);
          setAuthReady(true);
          if (resolved) {
            clearAuthParamsFromUrl();
            void refreshVaultForUser(resolved);
          }
        })
        .catch(() => {
          if (active) setAuthReady(true);
        });
    }

    const unsubscribe = subscribeToAuthStateChange(
      (event: string, resolved: UserProfile | null) => {
        if (!active) return;
        setUser(resolved);
        setAuthReady(true);

        if (event === 'PASSWORD_RECOVERY') {
          clearAuthParamsFromUrl();
          setAuthReasonMessage('Introduce tu nueva contraseña para completar la recuperación.');
          setAppRoute({ kind: 'auth', mode: 'recovery' });
          navigateHash('#/auth/recovery', 'replace');
          return;
        }

        if (event === 'SIGNED_IN' && resolved) {
          clearAuthParamsFromUrl();
          setAuthReasonMessage(null);
          void refreshVaultForUser(resolved);
          setAppRoute((prev) => {
            if (prev.kind === 'auth' && prev.mode !== 'recovery') {
              navigateHash('#', 'replace');
              return { kind: 'home' };
            }
            return prev;
          });
          return;
        }

        if (event === 'SIGNED_OUT' || !resolved) {
          setSavedRecords([]);
          setVaultSyncIssue(null);
          setExpiredVaultNotice(null);
        } else {
          void refreshVaultForUser(resolved);
        }
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [refreshVaultForUser]);

  // Sincronización inicial con hash URL
  const findSeriesBySlugOrId = useCallback(
    (key: string): SeriesGroup | null => {
      const cleanKey = normalizeText(key);
      return (
        allSeriesGroups.find(
          (g) =>
            g.seriesId === key ||
            normalizeText(g.seriesId) === cleanKey ||
            normalizeText(g.seriesTitle) === cleanKey
        ) || null
      );
    },
    [allSeriesGroups]
  );

  useEffect(() => {
    const syncFromHash = () => {
      const parsed = parseHashRoute();
      if (parsed.view === 'admin') {
        setAppRoute({ kind: 'admin' });
        setDetailState(null);
        return;
      }
      if (parsed.view === 'auth') {
        setAppRoute({ kind: 'auth', mode: parsed.authMode || 'login' });
        return;
      }

      setAppRoute({ kind: 'home' });

      if (parsed.view === 'search' && parsed.query) {
        setSearchQuery(parsed.query);
        setSubmittedSearch(parsed.query);
        setDetailState(null);
        return;
      }

      if (parsed.view === 'detail' && parsed.seriesKey) {
        const matched = findSeriesBySlugOrId(parsed.seriesKey);
        if (matched) {
          routeSyncCounterRef.current += 1;
          setDetailState({
            series: matched,
            initialEditionName: matched.editions[0]?.editionName || null,
            initialVolumeNumber: parsed.vol ?? 1,
            requestedVolume: parsed.vol ?? null,
            routeSyncId: routeSyncCounterRef.current,
            cameFromResults: Boolean(submittedSearchRef.current),
          });
        }
        return;
      }

      setDetailState(null);
      setSubmittedSearch('');
      setSearchQuery('');
    };

    const handlePopState = () => {
      if (activeOverlayRef.current) {
        const stateToken = (window.history.state as { overlayToken?: string } | null)
          ?.overlayToken;
        if (stateToken !== overlayTokenRef.current) {
          const closing = activeOverlayRef.current;
          activeOverlayRef.current = null;
          overlayTokenRef.current = null;
          if (closing === 'vault') setVaultOpen(false);
          if (closing === 'guide') setActiveGuide(null);
          if (closing === 'legal') setLegalTopic(null);
          return;
        }
      }
      syncFromHash();
    };

    syncFromHash();
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', syncFromHash);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', syncFromHash);
    };
  }, [findSeriesBySlugOrId]);

  const savedIds = useMemo(
    () => savedRecords.map((rec) => rec.manga_id),
    [savedRecords]
  );

  const openAuthView = useCallback((mode: 'login' | 'register', reason?: string) => {
    setAuthReasonMessage(reason || null);
    setAppRoute({ kind: 'auth', mode });
    navigateHash(`#/auth/${mode}`, 'push');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleAuthSuccess = useCallback(
    async (loggedUser: UserProfile) => {
      setUser(loggedUser);
      setAuthReasonMessage(null);
      await refreshVaultForUser(loggedUser);
      if (appRoute.kind === 'auth') {
        setAppRoute({ kind: 'home' });
        navigateHash('#', 'replace');
      }
      showToast(`Bienvenido a Tenkai Vault, ${loggedUser.name}`);
    },
    [appRoute.kind, refreshVaultForUser, showToast]
  );

  const handleLogout = useCallback(async () => {
    await signOutUser();
    setUser(null);
    setSavedRecords([]);
    setVaultSyncIssue(null);
    setExpiredVaultNotice(null);
    setStockAlerts([]);
    closeOverlay('vault', true);
    showToast('Sesión cerrada.');
  }, [closeOverlay, showToast]);

  const handleOpenSeriesDetail = useCallback(
    (
      series: SeriesGroup,
      options?: {
        initialEditionName?: string | null;
        initialVolumeNumber?: number | null;
        requestedVolume?: number | null;
        cameFromResults?: boolean;
      }
    ) => {
      routeSyncCounterRef.current += 1;
      const volNum =
        options?.requestedVolume ??
        options?.initialVolumeNumber ??
        series.availableVolumes[0] ??
        1;

      setAppRoute({ kind: 'home' });
      setDetailState({
        series,
        initialEditionName:
          options?.initialEditionName || series.editions[0]?.editionName || null,
        initialVolumeNumber: options?.initialVolumeNumber ?? volNum,
        requestedVolume: options?.requestedVolume ?? null,
        routeSyncId: routeSyncCounterRef.current,
        cameFromResults: Boolean(options?.cameFromResults),
      });

      const nextHash = `#/manga/${encodeURIComponent(series.seriesId)}${
        volNum ? `?tomo=${volNum}` : ''
      }`;
      navigateHash(nextHash, 'push');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleSelectMangaItem = useCallback(
    (manga: MangaItem) => {
      const targetSeries =
        allSeriesGroups.find((g) => g.seriesId === manga.seriesId) ||
        allSeriesGroups.find(
          (g) => normalizeText(g.seriesTitle) === normalizeText(manga.seriesTitle)
        );
      if (targetSeries) {
        handleOpenSeriesDetail(targetSeries, {
          initialEditionName: manga.editionName,
          initialVolumeNumber: manga.volumeNumber,
          requestedVolume: manga.volumeNumber,
        });
        return;
      }
      const fallbackQuery = manga.seriesTitle || manga.title;
      if (fallbackQuery) {
        setAppRoute({ kind: 'home' });
        setDetailState(null);
        setSearchQuery(fallbackQuery);
        setSubmittedSearch(fallbackQuery);
        navigateHash(`#/buscar/${encodeURIComponent(fallbackQuery)}`, 'push');
      }
    },
    [allSeriesGroups, handleOpenSeriesDetail]
  );

  const handleSelectCatalogManga = useCallback(
    (item: CatalogMangaItem, volumeNumber = 1) => {
      const existing =
        findMatchingSeriesGroup(item, allSeriesGroups) ||
        buildSeriesGroupFromCatalogItem(item);
      handleOpenSeriesDetail(existing, {
        initialEditionName: existing.editions[0]?.editionName || null,
        initialVolumeNumber: volumeNumber,
        requestedVolume: volumeNumber,
      });
    },
    [allSeriesGroups, handleOpenSeriesDetail]
  );

  const handleSubmitSearch = useCallback((queryText: string) => {
    const clean = queryText.trim();
    if (!clean) return;
    setAppRoute({ kind: 'home' });
    setDetailState(null);
    setSearchQuery(clean);
    setSubmittedSearch(clean);
    setRecentSearches(addRecentSearch(clean));
    navigateHash(`#/buscar/${encodeURIComponent(clean)}`, 'push');
    window.setTimeout(() => {
      document
        .getElementById('resultados-busqueda')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }, []);

  const handleSelectSuggestion = useCallback(
    (seriesTitle: string) => {
      const parsed = parseSearchQuery(searchQuery);
      const reqVol = parsed.requestedVolume;
      const target =
        allSeriesGroups.find(
          (g) => normalizeText(g.seriesTitle) === normalizeText(seriesTitle)
        ) || null;

      if (target) {
        const displayLabel = reqVol ? `${seriesTitle} ${reqVol}` : seriesTitle;
        setSearchQuery(displayLabel);
        setSubmittedSearch(displayLabel);
        setRecentSearches(addRecentSearch(displayLabel));
        handleOpenSeriesDetail(target, {
          initialVolumeNumber: reqVol ?? 1,
          requestedVolume: reqVol,
          cameFromResults: true,
        });
        return;
      }

      handleSubmitSearch(seriesTitle);
    },
    [allSeriesGroups, handleOpenSeriesDetail, handleSubmitSearch, searchQuery]
  );

  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
    setSubmittedSearch('');
    setDetailState(null);
    if (window.location.hash.startsWith('#/buscar/') || window.location.hash.startsWith('#/manga/')) {
      navigateHash('#', 'replace');
    }
  }, []);

  const handleBackToCatalog = useCallback(() => {
    const wasSubRoute =
      Boolean(detailState) || Boolean(submittedSearch) || Boolean(window.location.hash);
    setDetailState(null);
    setSubmittedSearch('');
    setSearchQuery('');
    setAppRoute({ kind: 'home' });
    navigateHash('#', wasSubRoute ? 'push' : 'replace');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [detailState, submittedSearch]);

  const handleExploreSimilarInCatalog = useCallback((genre: string) => {
    const map: Record<string, CatalogFilterCategory> = {
      Shonen: 'Shōnen',
      'Shōnen': 'Shōnen',
      Deportes: 'Deportes',
      'Comedia romántica': 'Comedia Romántica',
      'Comedia Romántica': 'Comedia Romántica',
      Seinen: 'Seinen',
      'Shōjo': 'Shōjo',
      'Acción / Fantasía': 'Acción / Fantasía',
    };
    setActiveCategory(map[genre] || 'Todos');
    setCatalogFilterQuery('');
    setDetailState(null);
    setSubmittedSearch('');
    setSearchQuery('');
    setAppRoute({ kind: 'home' });
    navigateHash('#', 'push');
    window.setTimeout(() => {
      document
        .getElementById('comparativas')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  }, []);

  const handleBackToResults = useCallback(() => {
    setDetailState(null);
    if (submittedSearch) {
      navigateHash(`#/buscar/${encodeURIComponent(submittedSearch)}`, 'replace');
      window.setTimeout(() => {
        document
          .getElementById('resultados-busqueda')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  }, [submittedSearch]);

  const handleNavSelect = useCallback(
    (section: NavSectionKey) => {
      const wasSubRoute =
        appRoute.kind !== 'home' || Boolean(detailState) || Boolean(submittedSearch);
      setActiveNav(section);
      setAppRoute({ kind: 'home' });
      setDetailState(null);
      setSubmittedSearch('');
      navigateHash('#', wasSubRoute ? 'push' : 'replace');

      const categoryMap: Partial<Record<NavSectionKey, CatalogFilterCategory>> = {
        shonen: 'Shōnen',
        deportes: 'Deportes',
        'comedia-romantica': 'Comedia Romántica',
        seinen: 'Seinen',
      };

      if (section === 'inicio') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const mappedCat = categoryMap[section];
      if (mappedCat) {
        setActiveCategory(mappedCat);
        window.setTimeout(() => {
          document
            .getElementById('comparativas')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 70);
        return;
      }

      const targetId =
        section === 'catalogo'
          ? 'comparativas'
          : section === 'como-funciona'
            ? 'como-funciona'
            : section === 'guias'
              ? 'guias'
              : 'comparativas';

      window.setTimeout(() => {
        document
          .getElementById(targetId)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 70);
    },
    [appRoute.kind, detailState, submittedSearch]
  );

  const handleToggleSaveRecord = useCallback(
    async (payload: {
      mangaId: string;
      legacySeriesId?: string;
      mangaTitle: string;
      coverUrl: string;
    }) => {
      if (!user) {
        console.info('[Tenkai Vault][UI] Guardado en Mi Vault bloqueado: usuario no autenticado.');
        openAuthView('login', 'Inicia sesión para guardar tomos en Mi Vault.');
        return;
      }

      const matchedExisting =
        savedRecords.find((r) => r.manga_id === payload.mangaId) ||
        (payload.legacySeriesId
          ? savedRecords.find((r) => r.manga_id === payload.legacySeriesId)
          : undefined);
      const targetRemoveId = matchedExisting?.manga_id || null;

      console.debug('[Tenkai Vault][UI] handleToggleSaveRecord:', {
        action: targetRemoveId ? 'remove' : 'add',
        mangaId: payload.mangaId,
        targetRemoveId,
        mangaTitle: payload.mangaTitle,
        userId: user.id,
        isDemo: Boolean(user.isDemo),
        region,
      });

      try {
        if (targetRemoveId) {
          await removeMangaFromVault({ userId: user.id, mangaId: targetRemoveId });
          setSavedRecords((prev) => prev.filter((r) => r.manga_id !== targetRemoveId));
          showToast(`"${payload.mangaTitle}" eliminado de Mi Vault.`);
        } else {
          const created = (await saveMangaToVault({
            userId: user.id,
            mangaId: payload.mangaId,
            mangaTitle: payload.mangaTitle,
            coverUrl: payload.coverUrl,
            region,
          })) as SavedMangaRecord;
          setSavedRecords((prev) => [
            created,
            ...prev.filter((r) => r.manga_id !== payload.mangaId),
          ]);
          if (created._localFallback && created._syncIssue) {
            setVaultSyncIssue(created._syncIssue);
            console.warn('[Tenkai Vault][UI] Guardado en almacenamiento local tras fallo en nube:', {
              mangaId: payload.mangaId,
              syncIssue: created._syncIssue,
            });
            showToast({
              message: `"${payload.mangaTitle}" se guardó en este navegador; falta configurar la sincronización en Supabase.`,
              tone: 'warning',
              actionLabel: 'Ver Mi Vault',
              onAction: () => setVaultOpen(true),
            });
          } else {
            setVaultSyncIssue(null);
            console.info('[Tenkai Vault][UI] Guardado completado en Mi Vault:', {
              id: created.id,
              mangaId: created.manga_id,
            });
            showToast({
              message: `"${payload.mangaTitle}" guardado en Mi Vault (30 días).`,
              tone: 'success',
            });
          }
        }
      } catch (err) {
        const errCode = (err as { code?: string })?.code;
        const msg = err instanceof Error ? err.message : '';
        console.error('[Tenkai Vault][UI] Error al actualizar Mi Vault:', {
          errCode,
          message: msg,
          payload,
          error: err,
        });
        if (errCode === 'session_expired') {
          setUser(null);
          setSavedRecords([]);
          openAuthView('login', 'Tu sesión expiró. Inicia sesión otra vez para guardar en Mi Vault.');
          return;
        }
        showToast({
          message: 'No se pudo actualizar Mi Vault en este momento. Inténtalo nuevamente.',
          tone: 'error',
        });
      }
    },
    [openAuthView, region, savedRecords, showToast, user]
  );

  const handleToggleSaveCatalog = useCallback(
    (item: CatalogMangaItem, coverUrl: string) => {
      void handleToggleSaveRecord({
        mangaId: `catalog-${item.id}`,
        mangaTitle: item.title,
        coverUrl: coverUrl || liveCatalogCovers[item.id] || '',
      });
    },
    [handleToggleSaveRecord, liveCatalogCovers]
  );

  const handleToggleSaveMangaItem = useCallback(
    (manga: MangaItem) => {
      void handleToggleSaveRecord({
        mangaId: manga.id,
        legacySeriesId: manga.volumeNumber === 1 ? manga.seriesId : undefined,
        mangaTitle: manga.title,
        coverUrl: manga.cover || liveCovers[manga.malId] || '',
      });
    },
    [handleToggleSaveRecord, liveCovers]
  );

  const handleToggleSaveExternalManga = useCallback(
    (item: GroundedMangaResult) => {
      void handleToggleSaveRecord({
        mangaId: item.id,
        mangaTitle:
          item.volumeNumber !== null
            ? `${item.seriesTitle} Tomo #${item.volumeNumber}`
            : item.seriesTitle,
        coverUrl: item.coverUrl || item.fallbackCoverUrl || '',
      });
    },
    [handleToggleSaveRecord]
  );

  const handleRemoveSaved = useCallback(
    async (mangaId: string) => {
      if (!user) return;
      console.debug('[Tenkai Vault][UI] handleRemoveSaved:', { mangaId, userId: user.id });
      try {
        await removeMangaFromVault({ userId: user.id, mangaId });
        setSavedRecords((prev) => prev.filter((r) => r.manga_id !== mangaId));
        showToast('Manga eliminado de Mi Vault.');
      } catch (err) {
        const errCode = (err as { code?: string })?.code;
        console.error('[Tenkai Vault][UI] Error en handleRemoveSaved:', { mangaId, errCode, error: err });
        if (errCode === 'session_expired') {
          setUser(null);
          setSavedRecords([]);
          setVaultSyncIssue(null);
          setExpiredVaultNotice(null);
          openAuthView('login', 'Tu sesión expiró. Inicia sesión otra vez para modificar Mi Vault.');
          return;
        }
        showToast(
          err instanceof Error && err.message
            ? err.message
            : 'No pudimos eliminar el manga de Mi Vault.'
        );
      }
    },
    [openAuthView, showToast, user]
  );

  const handleRenewSaved = useCallback(
    async (mangaId: string) => {
      if (!user) return;
      const existing = savedRecords.find((r) => r.manga_id === mangaId) || null;
      try {
        const renewed = (await renewMangaInVault({
          userId: user.id,
          mangaId,
          fallbackRecord: existing,
        })) as SavedMangaRecord | null;
        if (!renewed) {
          showToast({
            message: 'No pudimos renovar este manga en Mi Vault.',
            tone: 'error',
          });
          return;
        }
        setSavedRecords((prev) =>
          prev.map((r) => (r.manga_id === mangaId ? renewed : r))
        );
        if (renewed._localFallback && renewed._syncIssue) {
          setVaultSyncIssue(renewed._syncIssue);
          showToast({
            message: 'Guardado renovado por 30 días en este navegador.',
            tone: 'warning',
          });
        } else {
          showToast({
            message: 'Guardado renovado por 30 días más.',
            tone: 'success',
          });
        }
      } catch (err) {
        const errCode = (err as { code?: string })?.code;
        if (errCode === 'session_expired') {
          setUser(null);
          setSavedRecords([]);
          setVaultSyncIssue(null);
          setExpiredVaultNotice(null);
          openAuthView('login', 'Tu sesión expiró. Inicia sesión otra vez para renovar en Mi Vault.');
          return;
        }
        showToast({
          message: 'No se pudo renovar este guardado en este momento.',
          tone: 'error',
        });
      }
    },
    [openAuthView, savedRecords, showToast, user]
  );

  const handleTrackOfferClick = useCallback(
    (mangaTitle: string, store: string) => {
      showToast(`Abriendo ${mangaTitle} en ${store}...`);
    },
    [showToast]
  );

  if (appRoute.kind === 'admin') {
    return (
      <>
        <BetaBanner />
        <Suspense fallback={<RouteLoadingFallback />}>
          <AdminPricesPage
            allSeries={allSeriesGroups}
            user={user}
            authReady={authReady}
            onAuthSuccess={handleAuthSuccess}
            onBackToSite={() => {
              if (
                (window.history.state as { tenkai?: boolean } | null)?.tenkai &&
                getCurrentHistoryDepth() > 0
              ) {
                window.history.back();
                return;
              }
              setAppRoute({ kind: 'home' });
              navigateHash('#', 'replace');
            }}
            onUserSignedOut={() => {
              setUser(null);
              setSavedRecords([]);
            }}
          />
        </Suspense>
      </>
    );
  }

  if (appRoute.kind === 'auth') {
    return (
      <>
        <BetaBanner />
        <Suspense fallback={<RouteLoadingFallback />}>
          <AuthPage
            mode={appRoute.mode}
            reasonMessage={authReasonMessage}
            onModeChange={(nextMode) => {
              setAppRoute({ kind: 'auth', mode: nextMode });
              navigateHash(`#/auth/${nextMode}`, 'replace');
            }}
            onBack={() => {
              if (
                (window.history.state as { tenkai?: boolean } | null)?.tenkai &&
                getCurrentHistoryDepth() > 0
              ) {
                setAuthReasonMessage(null);
                window.history.back();
                return;
              }
              setAppRoute({ kind: 'home' });
              setAuthReasonMessage(null);
              navigateHash('#', 'replace');
            }}
            onAuthSuccess={handleAuthSuccess}
          />
        </Suspense>
      </>
    );
  }

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#0B0B14] pt-7 text-white">
      <BetaBanner />

      {/* Resplandor ambiental morado sutil */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-7 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.18),transparent_68%)]"
      />

      <Navbar
        region={region}
        onRegionChange={handleRegionChange}
        activeNav={activeNav}
        onNavSelect={handleNavSelect}
        onOpenAuth={(mode) => openAuthView(mode)}
        user={user}
        savedCount={savedRecords.length}
        onOpenVault={() => {
          if (!user) {
            openAuthView('login', 'Inicia sesión para consultar tu colección en Mi Vault.');
            return;
          }
          openVaultOverlay();
          void refreshVaultForUser(user);
        }}
        mangas={catalogMangas}
        seriesGroups={allSeriesGroups}
        liveCovers={liveCovers}
        liveCatalogCovers={liveCatalogCovers}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSubmitSearch={handleSubmitSearch}
        onSelectSuggestion={handleSelectSuggestion}
        onClearSearch={handleClearSearch}
        recentSearches={recentSearches}
        onClearRecentSearches={() => setRecentSearches(clearRecentSearches())}
        searchInputRef={searchInputRef}
        forceOpenNonce={forceOpenSearchNonce}
      />

      <main>
        {detailState ? (
          <Suspense fallback={<RouteLoadingFallback />}>
            <MangaDetailView
              series={detailState.series}
              allSeries={allSeriesGroups}
              initialEditionName={detailState.initialEditionName}
              initialVolumeNumber={detailState.initialVolumeNumber}
              requestedVolume={detailState.requestedVolume}
              routeSyncId={detailState.routeSyncId}
              cameFromResults={detailState.cameFromResults}
              region={region}
              onRegionChange={handleRegionChange}
              liveCovers={liveCovers}
              liveCatalogCovers={liveCatalogCovers}
              savedIds={savedIds}
              userId={user?.id || null}
              userEmail={user?.email || null}
              onVolumeOrEditionChange={(volNum) => {
                if (volNum) {
                  const nextHash = `#/manga/${encodeURIComponent(
                    detailState.series.seriesId
                  )}?tomo=${volNum}`;
                  navigateHash(nextHash, 'replace');
                }
              }}
              onToggleSave={handleToggleSaveMangaItem}
              onSelectRelatedSeries={(relSeries) =>
                handleOpenSeriesDetail(relSeries, {
                  initialVolumeNumber: 1,
                  requestedVolume: null,
                })
              }
              onExploreSimilarInCatalog={handleExploreSimilarInCatalog}
              onBackToCatalog={handleBackToCatalog}
              onBackToResults={handleBackToResults}
              onTrackOfferClick={handleTrackOfferClick}
              onNotifyToast={showToast}
            />
          </Suspense>
        ) : (
          <>
            {submittedSearch && (
              <Suspense fallback={<RouteLoadingFallback />}>
                <SearchResultsSection
                  query={submittedSearch}
                  externalSearchNonce={externalSearchNonce}
                  region={region}
                  catalog={catalogMangas}
                  seriesGroups={allSeriesGroups}
                  liveCovers={liveCovers}
                  liveCatalogCovers={liveCatalogCovers}
                  savedIds={savedIds}
                  onOpenSeriesDetail={(series, reqVol) =>
                    handleOpenSeriesDetail(series, {
                      initialVolumeNumber: reqVol ?? 1,
                      requestedVolume: reqVol,
                      cameFromResults: true,
                    })
                  }
                  onOpenExternalDetail={(series, reqVol) =>
                    handleOpenSeriesDetail(series, {
                      initialVolumeNumber: reqVol ?? 1,
                      requestedVolume: reqVol,
                      cameFromResults: true,
                    })
                  }
                  onToggleSaveExternalManga={handleToggleSaveExternalManga}
                  onCorrectSearch={() => setForceOpenSearchNonce((n) => n + 1)}
                  onBackToCatalog={handleBackToCatalog}
                  onTrackOfferClick={handleTrackOfferClick}
                />
              </Suspense>
            )}

            <HeroSection
              mangas={catalogMangas}
              liveCovers={liveCovers}
              liveCatalogCovers={liveCatalogCovers}
              region={region}
              onSelectManga={handleSelectMangaItem}
              onSelectCatalogItem={(item) => handleSelectCatalogManga(item, 1)}
              onQuickSearch={handleSubmitSearch}
              onFocusSearch={() => setForceOpenSearchNonce((n) => n + 1)}
            />

            <StatsBar />

            <HowItWorksSection />

            <ComparatorSection
              activeCategory={activeCategory}
              onCategoryChange={setActiveCategory}
              searchQuery={catalogFilterQuery}
              onSearchChange={setCatalogFilterQuery}
              onResetFilters={() => {
                setActiveCategory('Todos');
                setCatalogFilterQuery('');
              }}
              onExternalSearch={(q) => {
                setExternalSearchNonce((n) => n + 1);
                handleSubmitSearch(q);
              }}
              savedIds={savedIds}
              region={region}
              liveCatalogCovers={liveCatalogCovers}
              initialShowAll={showAllCatalog}
              onShowAllChange={setShowAllCatalog}
              onToggleSaveCatalog={handleToggleSaveCatalog}
              onSelectCatalogManga={handleSelectCatalogManga}
              onTrackOfferClick={handleTrackOfferClick}
              userId={user?.id || null}
              onOpenAuth={(mode) =>
                openAuthView(mode, 'Inicia sesión para ver todos los mangas del catálogo.')
              }
            />

            <GuidesSection onSelectGuide={openGuideOverlay} />
          </>
        )}
      </main>

      <Footer
        onNavSelect={handleNavSelect}
        onOpenLegal={openLegalOverlay}
        user={user}
        onOpenAuth={(mode) => openAuthView(mode)}
        onAuthSuccess={handleAuthSuccess}
        onNotifyToast={showToast}
      />

      {vaultMounted && (
        <Suspense fallback={null}>
          <VaultDrawer
            open={vaultOpen}
            onClose={() => closeOverlay('vault')}
            user={user}
            onLogout={handleLogout}
            savedRecords={savedRecords}
            stockAlerts={stockAlerts}
            liveCovers={liveCovers}
            liveCatalogCovers={liveCatalogCovers}
            region={region}
            onSelectManga={(manga) => {
              closeOverlay('vault', true);
              handleSelectMangaItem(manga);
            }}
            onSelectCatalogManga={(item, volNum) => {
              closeOverlay('vault', true);
              handleSelectCatalogManga(item, volNum ?? 1);
            }}
            onSearchSavedTitle={(title) => {
              closeOverlay('vault', true);
              handleSubmitSearch(title);
            }}
            onExploreCatalog={() => {
              closeOverlay('vault', true);
              setDetailState(null);
              setSubmittedSearch('');
              setAppRoute({ kind: 'home' });
              navigateHash('#', 'push');
              window.setTimeout(() => {
                document
                  .getElementById('comparativas')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 80);
            }}
            onRemoveSaved={handleRemoveSaved}
            onRenewSaved={handleRenewSaved}
            syncIssue={vaultSyncIssue}
            expiredNoticeCount={expiredVaultNotice?.count || 0}
            expiredNoticeTitles={expiredVaultNotice?.titles || []}
            onDismissExpiredNotice={() => setExpiredVaultNotice(null)}
            onRemoveStockAlert={async (alert) => {
              await removeStockAlert({
                mangaId: alert.manga_id,
                region: alert.region,
                email: alert.email,
              });
              setStockAlerts((prev) =>
                prev.filter(
                  (item) => !(item.manga_id === alert.manga_id && item.region === alert.region)
                )
              );
              showToast({ message: 'Alerta de stock cancelada.', tone: 'info' });
            }}
          />
        </Suspense>
      )}

      {activeGuide && (
        <Suspense fallback={null}>
          <GuideModal
            guide={activeGuide}
            onClose={() => closeOverlay('guide')}
            onExploreGenre={(genre) => {
              closeOverlay('guide', true);
              const map: Record<string, CatalogFilterCategory> = {
                Todos: 'Todos',
                Shonen: 'Shōnen',
                Deportes: 'Deportes',
                'Comedia romántica': 'Comedia Romántica',
                Seinen: 'Seinen',
                Shōjo: 'Shōjo',
                'Acción / Fantasía': 'Acción / Fantasía',
              };
              setActiveCategory(map[genre] || 'Todos');
              setAppRoute({ kind: 'home' });
              setDetailState(null);
              setSubmittedSearch('');
              navigateHash('#', 'push');
              window.setTimeout(() => {
                document
                  .getElementById('comparativas')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 80);
            }}
          />
        </Suspense>
      )}

      {legalTopic && (
        <Suspense fallback={null}>
          <LegalModal topic={legalTopic} onClose={() => closeOverlay('legal')} />
        </Suspense>
      )}

      {toastState && (
        <div
          role={toastState.tone === 'error' || toastState.tone === 'warning' ? 'alert' : 'status'}
          aria-live={toastState.tone === 'error' ? 'assertive' : 'polite'}
          className={`fixed bottom-5 left-1/2 z-[70] flex w-max max-w-[94vw] -translate-x-1/2 items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-[0_14px_34px_rgba(0,0,0,0.72)] backdrop-blur-md sm:max-w-lg ${
            toastState.tone === 'warning'
              ? 'border-amber-400/55 bg-[#221A0E]/95 text-amber-100'
              : toastState.tone === 'error'
                ? 'border-rose-400/55 bg-[#241118]/95 text-rose-100'
                : toastState.tone === 'success'
                  ? 'border-emerald-400/50 bg-[#0F201A]/95 text-emerald-100'
                  : 'border-violet-400/45 bg-[#141328]/95 text-white'
          }`}
        >
          {toastState.tone === 'warning' ? (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          ) : toastState.tone === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
          ) : toastState.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
          ) : (
            <Info className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
          )}

          <span className="text-left leading-snug">{toastState.message}</span>

          {toastState.actionLabel && toastState.onAction && (
            <button
              type="button"
              onClick={() => {
                const action = toastState.onAction;
                dismissToast();
                action?.();
              }}
              className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                toastState.tone === 'warning'
                  ? 'border-amber-300/45 bg-amber-400/20 text-amber-100 hover:bg-amber-400/35'
                  : toastState.tone === 'error'
                    ? 'border-rose-300/45 bg-rose-400/20 text-rose-100 hover:bg-rose-400/35'
                    : 'border-violet-300/45 bg-violet-500/25 text-white hover:bg-violet-500/40'
              }`}
            >
              {toastState.actionLabel}
            </button>
          )}

          <button
            type="button"
            onClick={dismissToast}
            aria-label="Cerrar notificación"
            className="ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-white/65 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
