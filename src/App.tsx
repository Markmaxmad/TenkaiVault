import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  MANGAS,
  REGIONS,
  getBestOffer,
  getOfferBreakdown,
  matchesBudgetFilter,
  matchesFormatFilter,
} from './data/mangas.js';
import {
  supabase,
  getCurrentUser,
  signOutUser,
  fetchSavedMangas,
  saveMangaToVault,
  removeMangaFromVault,
} from './lib/supabase.js';
import { groupCatalogBySeries, searchMangaCatalog } from './lib/mangaSearch';
import {
  addRecentSearch,
  clearRecentSearches,
  getRecentSearches,
} from './lib/recentSearches';
import { getCachedTenraiCovers, syncTenraiCovers } from './services/tenraiApi';
import {
  BudgetFilter,
  BuyingGuide,
  Editorial,
  FormatFilter,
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
import { ComparatorSection, SortOption } from './components/ComparatorSection';
import { GuidesSection } from './components/GuidesSection';
import { Footer, LegalTopic } from './components/Footer';
import { VaultDrawer } from './components/VaultDrawer';
import { AuthPage } from './components/AuthPage';
import { SearchResultsSection } from './components/SearchResultsSection';
import { MangaDetailView } from './components/MangaDetailView';
import { GuideModal, LegalModal } from './components/Modals';

const CATALOG = MANGAS as MangaItem[];
const SERIES_GROUPS = groupCatalogBySeries(CATALOG);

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
  const [genreFilter, setGenreFilter] = useState<'Todos' | Genre>('Todos');
  const [editorialFilter, setEditorialFilter] = useState<'Todas' | Editorial>('Todas');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('Todos');
  const [budgetFilter, setBudgetFilter] = useState<BudgetFilter>('all');
  const [onlyDeals, setOnlyDeals] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('discount');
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
  } | null>(null);
  const headerSearchInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedGuide, setSelectedGuide] = useState<BuyingGuide | null>(null);
  const [legalTopic, setLegalTopic] = useState<LegalTopic | null>(null);
  const [authModal, setAuthModal] = useState<{
    open: boolean;
    mode: 'login' | 'register';
    reasonMessage: string | null;
    pendingSaveManga?: MangaItem | null;
  }>({ open: false, mode: 'register', reasonMessage: null, pendingSaveManga: null });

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

  const handleNavSelect = (section: NavSectionKey) => {
    setActiveNav(section);
    setViewMode('catalog');
    if (section === 'inicio') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (section === 'deportes') {
      setGenreFilter('Deportes');
      setOnlyDeals(false);
      window.setTimeout(() => scrollToSection('comparativas'), 50);
      return;
    }
    if (section === 'shonen') {
      setGenreFilter('Shonen');
      setOnlyDeals(false);
      window.setTimeout(() => scrollToSection('comparativas'), 50);
      return;
    }
    if (section === 'comedia-romantica') {
      setGenreFilter('Comedia romántica');
      setOnlyDeals(false);
      window.setTimeout(() => scrollToSection('comparativas'), 50);
      return;
    }
    if (section === 'seinen') {
      setGenreFilter('Seinen');
      setOnlyDeals(false);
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
      setGenreFilter('Deportes');
      setOnlyDeals(false);
      scrollToSection('comparativas');
      return;
    }
    if (action === 'shonen') {
      setActiveNav('shonen');
      setGenreFilter('Shonen');
      setOnlyDeals(false);
      scrollToSection('comparativas');
      return;
    }
    if (action === 'comedia-romantica') {
      setActiveNav('comedia-romantica');
      setGenreFilter('Comedia romántica');
      setOnlyDeals(false);
      scrollToSection('comparativas');
      return;
    }
    if (action === 'seinen') {
      setActiveNav('seinen');
      setGenreFilter('Seinen');
      setOnlyDeals(false);
      scrollToSection('comparativas');
      return;
    }
    if (action === 'ofertas') {
      setGenreFilter('Todos');
      setOnlyDeals(true);
      setSortBy('discount');
      scrollToSection('comparativas');
      return;
    }
    scrollToSection('comparativas');
  };

  const handleResetFilters = () => {
    setGenreFilter('Todos');
    setEditorialFilter('Todas');
    setFormatFilter('Todos');
    setBudgetFilter('all');
    setOnlyDeals(false);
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

    const outcome = searchMangaCatalog(clean, CATALOG);
    if (outcome.status === 'exact_series' && outcome.matches[0]) {
      setDetailTarget({
        seriesId: outcome.matches[0].series.seriesId,
        editionName: null,
        volumeNumber: outcome.parsed.requestedVolume,
        requestedVolume: outcome.parsed.requestedVolume,
        cameFromResults: false,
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
    if (!pending) {
      try {
        const pendingId = sessionStorage.getItem('tenkai_pending_save_id');
        if (pendingId) {
          pending = CATALOG.find((m) => m.id === pendingId) || null;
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

    setAuthModal({ open: false, mode: 'login', reasonMessage: null, pendingSaveManga: null });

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

  const filteredMangas = useMemo(() => {
    const query = searchQuery.trim();
    let matchedItemIds: Set<string> | null = null;

    if (query) {
      const searchOutcome = searchMangaCatalog(query, CATALOG);
      matchedItemIds = new Set(
        searchOutcome.matches.flatMap((m) => m.series.items.map((item) => item.id))
      );
    }

    const list = CATALOG.filter((manga) => {
      if (genreFilter !== 'Todos' && manga.genre !== genreFilter) return false;
      if (editorialFilter !== 'Todas' && manga.editorial !== editorialFilter) return false;
      if (!matchesFormatFilter(manga, formatFilter)) return false;
      if (!matchesBudgetFilter(manga, budgetFilter, region)) return false;

      if (onlyDeals) {
        const { maxDiscountPct } = getBestOffer(manga, region);
        if (maxDiscountPct < 18) return false;
      }

      if (matchedItemIds && !matchedItemIds.has(manga.id)) {
        return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'popularity') {
        return b.popularity - a.popularity;
      }
      if (sortBy === 'price') {
        const bestA = getBestOffer(a, region).bestOffer;
        const bestB = getBestOffer(b, region).bestOffer;
        const valA = getOfferBreakdown(bestA).totalPrice ?? bestA.price;
        const valB = getOfferBreakdown(bestB).totalPrice ?? bestB.price;
        return valA - valB;
      }
      const discA = getBestOffer(a, region).maxDiscountPct;
      const discB = getBestOffer(b, region).maxDiscountPct;
      if (discB !== discA) return discB - discA;
      return b.popularity - a.popularity;
    });
  }, [genreFilter, editorialFilter, formatFilter, budgetFilter, onlyDeals, sortBy, searchQuery, region]);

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
          setAuthModal((prev) => ({ ...prev, open: false, pendingSaveManga: null }));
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
        mangas={CATALOG}
        liveCovers={liveCovers}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchScope={searchScope}
        onSearchScopeChange={(scope) => {
          setSearchScope(scope);
          if (scope !== 'Todos') {
            setGenreFilter(scope);
          } else {
            setGenreFilter('Todos');
          }
        }}
        onSubmitSearch={(q) => runIntegratedSearch(q, true)}
        onSelectSuggestion={(seriesTitle) => runIntegratedSearch(seriesTitle, false)}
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
            const matchedSeries = SERIES_GROUPS.find(
              (s) => s.seriesId === detailTarget.seriesId
            );
            if (!matchedSeries) return null;
            return (
              <MangaDetailView
                series={matchedSeries}
                allSeries={SERIES_GROUPS}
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
                onToggleSave={handleToggleSave}
                onSelectRelatedSeries={(nextSeries) => {
                  setDetailTarget({
                    seriesId: nextSeries.seriesId,
                    editionName: null,
                    volumeNumber: null,
                    requestedVolume: null,
                    cameFromResults: detailTarget.cameFromResults,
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
            );
          })()
        ) : viewMode === 'results' && activeSearchQuery ? (
          <SearchResultsSection
            query={activeSearchQuery}
            externalSearchNonce={externalSearchNonce}
            region={region}
            catalog={CATALOG}
            liveCovers={liveCovers}
            savedIds={savedIds}
            onOpenSeriesDetail={(series, requestedVol) => {
              setDetailTarget({
                seriesId: series.seriesId,
                editionName: null,
                volumeNumber: requestedVol,
                requestedVolume: requestedVol,
                cameFromResults: true,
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
        ) : (
          <>
            <HeroSection
              mangas={CATALOG}
              liveCovers={liveCovers}
              region={region}
              onSelectManga={openMangaDetailFromItem}
              onQuickFilter={handleQuickFilter}
              onQuickSearch={(q) => runIntegratedSearch(q, false)}
              onFocusSearch={handleCorrectSearch}
            />

            <StatsBar />

            <HowItWorksSection />

            <ComparatorSection
              mangas={filteredMangas}
              liveCovers={liveCovers}
              region={region}
              genreFilter={genreFilter}
              onGenreChange={(g) => {
                setGenreFilter(g);
                if (g === 'Deportes') setActiveNav('deportes');
                else if (g === 'Shonen') setActiveNav('shonen');
                else if (g === 'Comedia romántica') setActiveNav('comedia-romantica');
                else if (g === 'Seinen') setActiveNav('seinen');
              }}
              editorialFilter={editorialFilter}
              onEditorialChange={setEditorialFilter}
              formatFilter={formatFilter}
              onFormatChange={setFormatFilter}
              budgetFilter={budgetFilter}
              onBudgetChange={setBudgetFilter}
              onlyDeals={onlyDeals}
              onOnlyDealsChange={setOnlyDeals}
              sortBy={sortBy}
              onSortChange={setSortBy}
              searchQuery={searchQuery}
              onResetFilters={handleResetFilters}
              onSelectManga={openMangaDetailFromItem}
              savedIds={savedIds}
              onToggleSave={handleToggleSave}
              onTrackOfferClick={(title, store) =>
                showToast(`Abriendo oferta de ${title} en ${store}...`)
              }
              userId={user?.id || null}
              onOpenAuth={(mode) => {
                setAuthModal({ open: true, mode, reasonMessage: null, pendingSaveManga: null });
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

      {/* Cajón lateral "Mi Vault" */}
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
        onSearchSavedTitle={(title) => {
          setVaultOpen(false);
          runIntegratedSearch(title, true);
        }}
        onRemoveSaved={handleRemoveFromDrawer}
      />

      {/* Modales */}
      <GuideModal
        guide={selectedGuide}
        onClose={() => setSelectedGuide(null)}
        onExploreGenre={(genre) => {
          setViewMode('catalog');
          setGenreFilter(genre);
          setOnlyDeals(false);
          window.setTimeout(() => scrollToSection('comparativas'), 50);
        }}
      />

      <LegalModal topic={legalTopic} onClose={() => setLegalTopic(null)} />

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
