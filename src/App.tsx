import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminPricesPage } from './components/AdminPricesPage';
import { AuthPage } from './components/AuthPage';
import {
  CatalogFilterCategory,
  ComparatorSection,
} from './components/ComparatorSection';
import { Footer, LegalTopic } from './components/Footer';
import { GuidesSection } from './components/GuidesSection';
import { HeroSection } from './components/HeroSection';
import { MangaDetailView } from './components/MangaDetailView';
import { GuideModal, LegalModal } from './components/Modals';
import { Navbar, NavSectionKey } from './components/Navbar';
import { SearchResultsSection } from './components/SearchResultsSection';
import { StatsBar } from './components/StatsBar';
import { VaultDrawer } from './components/VaultDrawer';
import { HowItWorksSection } from './components/HowItWorksSection';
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
  getCurrentUser,
  hasAuthCallbackInUrl,
  hasPersistedSessionHint,
  isSupabaseConfigured,
  removeMangaFromVault,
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
  UserProfile,
} from './types/manga';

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
  const [vaultSyncIssue, setVaultSyncIssue] = useState<{ code: string; message: string } | null>(
    null
  );
  const [vaultOpen, setVaultOpen] = useState(false);

  const [detailState, setDetailState] = useState<ActiveSeriesDetailState | null>(null);
  const routeSyncCounterRef = useRef(1);

  const [activeGuide, setActiveGuide] = useState<BuyingGuide | null>(null);
  const [legalTopic, setLegalTopic] = useState<LegalTopic | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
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

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3400);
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

  // Autenticación y sincronización de Mi Vault
  const refreshVaultForUser = useCallback(
    async (u: UserProfile | null) => {
      if (!u) {
        setSavedRecords([]);
        setVaultSyncIssue(null);
        return;
      }
      try {
        const { records, syncIssue } = await fetchSavedMangasWithStatus(u.id);
        setSavedRecords(records as SavedMangaRecord[]);
        setVaultSyncIssue(syncIssue);
        if (syncIssue?.code === 'table_missing') {
          showToast('Falta crear la tabla saved_mangas en Supabase (puedes copiar el SQL desde Mi Vault).');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/saved_mangas|does not exist|schema cache/i.test(msg)) {
          setVaultSyncIssue({
            code: 'table_missing',
            message: 'Falta crear la tabla saved_mangas en tu Supabase.',
          });
          showToast('Falta crear la tabla saved_mangas en tu Supabase (ver Mi Vault).');
        }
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
      window.history.replaceState(null, '', '#/auth/login');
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
          window.history.replaceState(null, '', '#/auth/recovery');
          return;
        }

        if (event === 'SIGNED_IN' && resolved) {
          clearAuthParamsFromUrl();
          setAuthReasonMessage(null);
          void refreshVaultForUser(resolved);
          setAppRoute((prev) => {
            if (prev.kind === 'auth' && prev.mode !== 'recovery') {
              window.history.replaceState(null, '', '#');
              return { kind: 'home' };
            }
            return prev;
          });
          return;
        }

        if (event === 'SIGNED_OUT' || !resolved) {
          setSavedRecords([]);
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
            cameFromResults: Boolean(submittedSearch),
          });
        }
      } else {
        setDetailState(null);
      }
    };

    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, [findSeriesBySlugOrId, submittedSearch]);

  const savedIds = useMemo(
    () => savedRecords.map((rec) => rec.manga_id),
    [savedRecords]
  );

  const openAuthView = useCallback((mode: 'login' | 'register', reason?: string) => {
    setAuthReasonMessage(reason || null);
    setAppRoute({ kind: 'auth', mode });
    window.history.replaceState(null, '', `#/auth/${mode}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleAuthSuccess = useCallback(
    async (loggedUser: UserProfile) => {
      setUser(loggedUser);
      setAuthReasonMessage(null);
      await refreshVaultForUser(loggedUser);
      if (appRoute.kind === 'auth') {
        setAppRoute({ kind: 'home' });
        window.history.replaceState(null, '', '#');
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
    setVaultOpen(false);
    showToast('Sesión cerrada.');
  }, [showToast]);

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
      window.history.replaceState(null, '', nextHash);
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
    window.history.replaceState(null, '', `#/buscar/${encodeURIComponent(clean)}`);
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
      window.history.replaceState(null, '', '#');
    }
  }, []);

  const handleBackToCatalog = useCallback(() => {
    setDetailState(null);
    setSubmittedSearch('');
    setSearchQuery('');
    setAppRoute({ kind: 'home' });
    window.history.replaceState(null, '', '#');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleBackToResults = useCallback(() => {
    setDetailState(null);
    if (submittedSearch) {
      window.history.replaceState(
        null,
        '',
        `#/buscar/${encodeURIComponent(submittedSearch)}`
      );
      window.setTimeout(() => {
        document
          .getElementById('resultados-busqueda')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  }, [submittedSearch]);

  const handleNavSelect = useCallback(
    (section: NavSectionKey) => {
      setActiveNav(section);
      setAppRoute({ kind: 'home' });
      setDetailState(null);
      setSubmittedSearch('');
      window.history.replaceState(null, '', '#');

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
    []
  );

  const handleToggleSaveRecord = useCallback(
    async (payload: {
      mangaId: string;
      legacySeriesId?: string;
      mangaTitle: string;
      coverUrl: string;
    }) => {
      if (!user) {
        openAuthView('login', 'Inicia sesión para guardar tomos en Mi Vault.');
        return;
      }

      const matchedExisting =
        savedRecords.find((r) => r.manga_id === payload.mangaId) ||
        (payload.legacySeriesId
          ? savedRecords.find((r) => r.manga_id === payload.legacySeriesId)
          : undefined);
      const targetRemoveId = matchedExisting?.manga_id || null;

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
          })) as SavedMangaRecord & {
            _localFallback?: boolean;
            _syncIssue?: { code: string; message: string };
          };
          setSavedRecords((prev) => [
            created,
            ...prev.filter((r) => r.manga_id !== payload.mangaId),
          ]);
          if (created._localFallback && created._syncIssue) {
            setVaultSyncIssue(created._syncIssue);
            showToast(
              `"${payload.mangaTitle}" guardado en este navegador (falta configurar saved_mangas en Supabase).`
            );
          } else {
            setVaultSyncIssue(null);
            showToast(`"${payload.mangaTitle}" guardado en Mi Vault.`);
          }
        }
      } catch (err) {
        const errCode = (err as { code?: string })?.code;
        const msg = err instanceof Error ? err.message : '';
        if (errCode === 'session_expired') {
          setUser(null);
          setSavedRecords([]);
          openAuthView('login', 'Tu sesión expiró. Inicia sesión otra vez para guardar en Mi Vault.');
          return;
        }
        if (/row-level security|permission denied/i.test(msg)) {
          showToast('Permiso denegado en Supabase (revisa las políticas RLS de saved_mangas).');
        } else if (/saved_mangas|does not exist|schema cache/i.test(msg)) {
          showToast('Falta crear la tabla saved_mangas en tu Supabase.');
        } else {
          showToast(msg || 'No se pudo actualizar Mi Vault. Inténtalo nuevamente.');
        }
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
      try {
        await removeMangaFromVault({ userId: user.id, mangaId });
        setSavedRecords((prev) => prev.filter((r) => r.manga_id !== mangaId));
        showToast('Manga eliminado de Mi Vault.');
      } catch (err) {
        const errCode = (err as { code?: string })?.code;
        if (errCode === 'session_expired') {
          setUser(null);
          setSavedRecords([]);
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

  const handleTrackOfferClick = useCallback(
    (mangaTitle: string, store: string) => {
      showToast(`Abriendo ${mangaTitle} en ${store}...`);
    },
    [showToast]
  );

  if (appRoute.kind === 'admin') {
    return (
      <AdminPricesPage
        allSeries={allSeriesGroups}
        user={user}
        authReady={authReady}
        onAuthSuccess={handleAuthSuccess}
        onBackToSite={() => {
          setAppRoute({ kind: 'home' });
          window.history.replaceState(null, '', '#');
        }}
        onUserSignedOut={() => {
          setUser(null);
          setSavedRecords([]);
        }}
      />
    );
  }

  if (appRoute.kind === 'auth') {
    return (
      <AuthPage
        mode={appRoute.mode}
        reasonMessage={authReasonMessage}
        onModeChange={(nextMode) => {
          setAppRoute({ kind: 'auth', mode: nextMode });
          window.history.replaceState(null, '', `#/auth/${nextMode}`);
        }}
        onBack={() => {
          setAppRoute({ kind: 'home' });
          setAuthReasonMessage(null);
          window.history.replaceState(null, '', '#');
        }}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#0B0B14] text-white">
      {/* Resplandor ambiental morado sutil */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.18),transparent_68%)]"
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
          setVaultOpen(true);
          void refreshVaultForUser(user);
        }}
        mangas={catalogMangas}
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
                window.history.replaceState(null, '', nextHash);
              }
            }}
            onToggleSave={handleToggleSaveMangaItem}
            onSelectRelatedSeries={(relSeries) =>
              handleOpenSeriesDetail(relSeries, {
                initialVolumeNumber: 1,
                requestedVolume: null,
              })
            }
            onBackToCatalog={handleBackToCatalog}
            onBackToResults={handleBackToResults}
            onTrackOfferClick={handleTrackOfferClick}
            onNotifyToast={showToast}
          />
        ) : (
          <>
            {submittedSearch && (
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

            <GuidesSection onSelectGuide={setActiveGuide} />
          </>
        )}
      </main>

      <Footer
        onNavSelect={handleNavSelect}
        onOpenLegal={setLegalTopic}
        user={user}
        onOpenAuth={(mode) => openAuthView(mode)}
        onAuthSuccess={handleAuthSuccess}
        onNotifyToast={showToast}
      />

      <VaultDrawer
        open={vaultOpen}
        onClose={() => setVaultOpen(false)}
        user={user}
        onLogout={handleLogout}
        savedRecords={savedRecords}
        syncIssue={vaultSyncIssue}
        onRetrySync={() => refreshVaultForUser(user)}
        liveCovers={liveCovers}
        liveCatalogCovers={liveCatalogCovers}
        region={region}
        onSelectManga={(manga) => {
          setVaultOpen(false);
          handleSelectMangaItem(manga);
        }}
        onSelectCatalogManga={(item, volNum) => {
          setVaultOpen(false);
          handleSelectCatalogManga(item, volNum ?? 1);
        }}
        onSearchSavedTitle={(title) => {
          setVaultOpen(false);
          handleSubmitSearch(title);
        }}
        onRemoveSaved={handleRemoveSaved}
      />

      <GuideModal
        guide={activeGuide}
        onClose={() => setActiveGuide(null)}
        onExploreGenre={(genre) => {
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
          setDetailState(null);
          setSubmittedSearch('');
          window.setTimeout(() => {
            document
              .getElementById('comparativas')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        }}
      />

      <LegalModal topic={legalTopic} onClose={() => setLegalTopic(null)} />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-[70] max-w-[92vw] -translate-x-1/2 rounded-xl border border-violet-400/45 bg-[#141328]/95 px-4 py-2.5 text-center text-xs font-semibold text-white shadow-[0_14px_34px_rgba(0,0,0,0.65)] backdrop-blur-md"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default App;
