import { Suspense, lazy, useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { MANGAS, REGIONS } from './data/mangas.js';
import { CatalogMangaItem, MANGA_CATALOG } from './data/mangaCatalog';
import {
  supabase,
  getCurrentUser,
  signOutUser,
  fetchSavedMangas,
  saveMangaToVault,
  removeMangaFromVault,
} from './lib/supabase.js';
import {
  groupCatalogBySeries,
  searchSeriesGroups,
  SeriesGroup,
} from './lib/mangaSearch';
import {
  buildSeriesGroupFromCatalogItem,
  findMatchingSeriesGroup,
  mergeCatalogWithSeriesGroups,
} from './lib/catalogAdapter';
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
} from './lib/recentSearches';
import { getCachedTenraiCovers, syncTenraiCovers } from './services/tenraiApi';
import { getCachedCatalogBookCover } from './services/coverService';
import {
  BuyingGuide,
  Genre,
  GroundedMangaResult,
  MangaItem,
  RegionCode,
  SavedMangaRecord,
  UserProfile,
} from './types/manga';
import { Navbar, NavSectionKey, SearchScope } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { StatsBar } from './components/StatsBar';
import { HowItWorksSection } from './components/HowItWorksSection';
import { CatalogFilterCategory, ComparatorSection } from './components/ComparatorSection';
import { GuidesSection } from './components/GuidesSection';
import { Footer, LegalTopic } from './components/Footer';

import { AuthPage } from './components/AuthPage';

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

type AppViewMode = 'catalog' | 'results' | 'detail';

export default function App() {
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
  const [savedRecords, setSavedRecords] = useState<SavedMangaRecord[]>([]);
  const [vaultOpen, setVaultOpen] = useState(false);

  // Portadas reales sincronizadas desde Tenrai API
  const [liveCovers, setLiveCovers] = useState<Record<number, string>>(() =>
    getCachedTenraiCovers(CATALOG.map((m) => m.malId))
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

  useEffect(() => {
    let active = true;
    getCurrentUser().then((u) => {
      if (!active) return;
      setUser(u);
      void loadVaultForUser(u);
    });

    if (supabase) {
      const { data } = supabase.auth.onAuthStateChange((_event, session) => {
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
          setAuthModal((prev) => (prev.open ? { ...prev, open: false } : prev));
          void loadVaultForUser(profile);
        } else {
          setUser(null);
          setSavedRecords([]);
        }
      });

      return () => {
        active = false;
        data.subscription.unsubscribe();
      };
    }

    return () => {
      active = false;
    };
  }, [loadVaultForUser]);

  const [activeNav, setActiveNav] = useState<NavSectionKey>('inicio');
  const [catalogCategory, setCatalogCategory] = useState<CatalogFilterCategory>('Todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSearchQuery, setActiveSearchQuery] = useState('');
  const [recentSearches, setRecentSearches] = useState<string[]>(() => getRecentSearches());
  const [searchScope, setSearchScope] = useState<SearchScope>('Todos');
  const [externalSearchNonce, setExternalSearchNonce] = useState(0);
  const [searchOpenNonce, setSearchOpenNonce] = useState(0);
  const [viewMode, setViewMode] = useState<AppViewMode>('catalog');
  const [detailTarget, setDetailTarget] = useState<{
    seriesId: string;
    editionName: string | null;
    volumeNumber: number | null;
    requestedVolume: number | null;
    cameFromResults: boolean;
    externalSeries?: SeriesGroup | null;
  } | null>(null);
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
    open: false,
    mode: 'register',
    reasonMessage: null,
    pendingSaveManga: null,
    pendingSaveCatalog: null,
  });

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('tenkai_region', region);
    } catch {
      // Ignore
    }
  }, [region]);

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
    return 'Todos';
  };

  const handleNavSelect = (section: NavSectionKey) => {
    setActiveNav(section);
    setViewMode('catalog');
    if (section === 'inicio') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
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
      setCatalogCategory('Todos');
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

  const handleQuickFilter = (
    action: 'deportes' | 'shonen' | 'comedia-romantica' | 'seinen' | 'ofertas' | 'filtro' | 'guias'
  ) => {
    if (action === 'guias') {
      setActiveNav('guias');
      scrollToSection('guias');
      return;
    }
    if (action === 'deportes') {
      setActiveNav('deportes');
      setCatalogCategory('Deportes');
      scrollToSection('comparativas');
      return;
    }
    if (action === 'shonen') {
      setActiveNav('shonen');
      setCatalogCategory('Shōnen');
      scrollToSection('comparativas');
      return;
    }
    if (action === 'comedia-romantica') {
      setActiveNav('comedia-romantica');
      setCatalogCategory('Comedia Romántica');
      scrollToSection('comparativas');
      return;
    }
    if (action === 'seinen' || action === 'ofertas') {
      setCatalogCategory('Todos');
      scrollToSection('comparativas');
      return;
    }
    scrollToSection('comparativas');
  };

  const handleResetFilters = () => {
    setCatalogCategory('Todos');
    setSearchQuery('');
    setActiveSearchQuery('');
  };

  // BLOQUEO 1: Guardar en Mi Vault exclusivo para usuarios autenticados
  const handleToggleSave = async (manga: MangaItem) => {
    if (!user) {
      try {
        sessionStorage.setItem('tenkai_pending_save_id', manga.id);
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
      try {
        const created = await saveMangaToVault({
          userId: user.id,
          mangaId: manga.id,
          mangaTitle: manga.title,
          coverUrl: liveCovers[manga.malId] || manga.cover,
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
    });
    setViewMode('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openMangaDetailFromCatalogItem = (catalogItem: CatalogMangaItem) => {
    const matched = findMatchingSeriesGroup(catalogItem, ALL_SERIES_GROUPS);
    const targetSeries = matched || buildSeriesGroupFromCatalogItem(catalogItem);
    setDetailTarget({
      seriesId: targetSeries.seriesId,
      editionName: null,
      volumeNumber: 1,
      requestedVolume: null,
      cameFromResults: false,
      externalSeries: matched ? null : targetSeries,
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
    setSearchQuery('');
    setActiveSearchQuery('');
  };

  const handleBackToCatalog = () => {
    setViewMode('catalog');
    setActiveSearchQuery('');
    setDetailTarget(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Guardar resultado externo en Mi Vault (también protegido por cuenta)
  const handleToggleSaveExternalManga = async (item: GroundedMangaResult) => {
    if (!user) {
      setAuthModal({
        open: true,
        mode: 'register',
        reasonMessage: `Crea tu cuenta gratis en segundos para guardar "${item.seriesTitle}" en Mi Vault y sincronizar tus mangas en la nube.`,
        pendingSaveManga: null,
      });
      window.scrollTo({ top: 0 });
      return;
    }

    const exists = savedRecords.some((r) => r.manga_id === item.id);
    const fullTitle = `${item.seriesTitle} — ${item.volumeLabel}`;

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
    let pendingId: string | null = null;
    try {
      pendingId = sessionStorage.getItem('tenkai_pending_save_id');
      if (pendingId) sessionStorage.removeItem('tenkai_pending_save_id');
    } catch {
      return;
    }
    if (!pendingId) return;

    if (pendingId.startsWith('catalog-')) {
      const pendingCatalog = MANGA_CATALOG.find((c) => `catalog-${c.id}` === pendingId);
      if (!pendingCatalog) return;
      const catalogMangaId = `catalog-${pendingCatalog.id}`;
      void saveMangaToVault({
        userId: user.id,
        mangaId: catalogMangaId,
        mangaTitle: pendingCatalog.title,
        coverUrl: getCachedCatalogBookCover(pendingCatalog.id) || '',
        region,
      })
        .then((created) => {
          setSavedRecords((prev) => [
            created,
            ...prev.filter((r) => r.manga_id !== catalogMangaId),
          ]);
          showToast(`¡Bienvenido, ${user.name}! "${pendingCatalog.title}" se guardó en Mi Vault.`);
        })
        .catch(() => {
          // Ignore silent errors
        });
      return;
    }

    const pendingManga = CATALOG.find((m) => m.id === pendingId);
    if (!pendingManga) return;

    void saveMangaToVault({
      userId: user.id,
      mangaId: pendingManga.id,
      mangaTitle: pendingManga.title,
      coverUrl: liveCovers[pendingManga.malId] || pendingManga.cover,
      region,
    })
      .then((created) => {
        setSavedRecords((prev) => [created, ...prev.filter((r) => r.manga_id !== pendingManga.id)]);
        showToast(`¡Bienvenido, ${user.name}! "${pendingManga.title}" se guardó en Mi Vault.`);
      })
      .catch(() => {
        // Ignore silent errors
      });
  }, [user, liveCovers, region]);

  const handleAuthSuccess = async (profile: UserProfile) => {
    setUser(profile);
    await loadVaultForUser(profile);

    let pending = authModal.pendingSaveManga || null;
    let pendingCatalog = authModal.pendingSaveCatalog || null;
    if (!pending && !pendingCatalog) {
      try {
        const pendingId = sessionStorage.getItem('tenkai_pending_save_id');
        if (pendingId) {
          if (pendingId.startsWith('catalog-')) {
            const matched = MANGA_CATALOG.find((c) => `catalog-${c.id}` === pendingId);
            if (matched) {
              pendingCatalog = {
                item: matched,
                coverUrl: getCachedCatalogBookCover(matched.id) || '',
              };
            }
          } else {
            pending = CATALOG.find((m) => m.id === pendingId) || null;
          }
          sessionStorage.removeItem('tenkai_pending_save_id');
        }
      } catch {
        // Ignore
      }
    } else {
      try {
        sessionStorage.removeItem('tenkai_pending_save_id');
      } catch {
        // Ignore
      }
    }

    setAuthModal({
      open: false,
      mode: 'login',
      reasonMessage: null,
      pendingSaveManga: null,
      pendingSaveCatalog: null,
    });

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
      <AuthPage
        mode={authModal.mode}
        reasonMessage={authModal.reasonMessage}
        onModeChange={(mode) => setAuthModal((prev) => ({ ...prev, mode }))}
        onBack={() => {
          try {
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
        }}
        onAuthSuccess={handleAuthSuccess}
      />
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
        onLogout={handleLogout}
        savedCount={savedRecords.length}
        onOpenVault={() => setVaultOpen(true)}
        mangas={UNIFIED_MANGA_ITEMS}
        liveCovers={liveCovers}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchScope={searchScope}
        onSearchScopeChange={(scope) => {
          setSearchScope(scope);
          setCatalogCategory(mapGenreToCatalogCategory(scope));
        }}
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
                  key={`${detailTarget.seriesId}-${detailTarget.requestedVolume ?? 'none'}`}
                  series={matchedSeries}
                  allSeries={ALL_SERIES_GROUPS}
                  initialEditionName={detailTarget.editionName}
                  initialVolumeNumber={detailTarget.volumeNumber}
                  requestedVolume={detailTarget.requestedVolume}
                  cameFromResults={detailTarget.cameFromResults}
                  region={region}
                  onRegionChange={handleRegionChange}
                  liveCovers={liveCovers}
                  savedIds={savedIds}
                  userId={user?.id || null}
                  userEmail={user?.email || null}
                  onToggleSave={(manga) => {
                    if (manga.seriesId.startsWith('catalog-')) {
                      const catItem = MANGA_CATALOG.find(
                        (c) => `catalog-${c.id}` === manga.seriesId
                      );
                      if (catItem) {
                        void handleToggleSaveCatalog(catItem, manga.cover || '');
                        return;
                      }
                    }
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
              savedIds={savedIds}
              onOpenSeriesDetail={(series, requestedVol) => {
                setDetailTarget({
                  seriesId: series.seriesId,
                  editionName: null,
                  volumeNumber: requestedVol,
                  requestedVolume: requestedVol,
                  cameFromResults: true,
                  externalSeries: null,
                });
                setViewMode('detail');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenExternalDetail={(externalSeries, requestedVol) => {
                setDetailTarget({
                  seriesId: externalSeries.seriesId,
                  editionName: null,
                  volumeNumber: requestedVol,
                  requestedVolume: requestedVol,
                  cameFromResults: true,
                  externalSeries,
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
              region={region}
              onSelectManga={openMangaDetailFromItem}
              onSelectCatalogItem={openMangaDetailFromCatalogItem}
              onQuickFilter={handleQuickFilter}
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
                else setActiveNav('inicio');
              }}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onResetFilters={handleResetFilters}
              onExternalSearch={(q) => runIntegratedSearch(q, true)}
              savedIds={savedIds}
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
                    'Inicia sesión o crea tu cuenta gratis para ver todo el catálogo de 50 mangas y guardar tus favoritos en Mi Vault.',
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
            savedRecords={savedRecords}
            liveCovers={liveCovers}
            region={region}
            onSelectManga={(manga) => {
              setVaultOpen(false);
              openMangaDetailFromItem(manga);
            }}
            onSelectCatalogManga={(catItem) => {
              setVaultOpen(false);
              openMangaDetailFromCatalogItem(catItem);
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
