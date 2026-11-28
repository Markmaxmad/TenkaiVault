import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  MANGAS,
  REGIONS,
  getBestOffer,
} from './data/mangas.js';
import {
  supabase,
  getCurrentUser,
  signOutUser,
  fetchSavedMangas,
  saveMangaToVault,
  removeMangaFromVault,
} from './lib/supabase.js';
import { getCachedTenraiCovers, syncTenraiCovers } from './services/tenraiApi';
import {
  BuyingGuide,
  Editorial,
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
import { ComparatorSection, SortOption } from './components/ComparatorSection';
import { GuidesSection } from './components/GuidesSection';
import { Footer, LegalTopic } from './components/Footer';
import { VaultDrawer } from './components/VaultDrawer';
import { AuthPage } from './components/AuthPage';
import { SearchPage } from './components/SearchPage';
import { GuideModal, LegalModal, MangaModal } from './components/Modals';

const CATALOG = MANGAS as MangaItem[];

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
  const [onlyDeals, setOnlyDeals] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('discount');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedManga, setSelectedManga] = useState<MangaItem | null>(null);
  const [selectedGuide, setSelectedGuide] = useState<BuyingGuide | null>(null);
  const [legalTopic, setLegalTopic] = useState<LegalTopic | null>(null);
  const [authModal, setAuthModal] = useState<{
    open: boolean;
    mode: 'login' | 'register';
    reasonMessage: string | null;
    pendingSaveManga?: MangaItem | null;
  }>({ open: false, mode: 'register', reasonMessage: null, pendingSaveManga: null });

  const [searchPageState, setSearchPageState] = useState<{
    open: boolean;
    query: string;
    autoExecute: boolean;
  }>({ open: false, query: '', autoExecute: false });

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
    if (section === 'inicio') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (section === 'deportes') {
      setGenreFilter('Deportes');
      setOnlyDeals(false);
      scrollToSection('comparativas');
      return;
    }
    if (section === 'shonen') {
      setGenreFilter('Shonen');
      setOnlyDeals(false);
      scrollToSection('comparativas');
      return;
    }
    if (section === 'como-funciona') {
      scrollToSection('como-funciona');
      return;
    }
    if (section === 'guias') {
      scrollToSection('guias');
    }
  };

  const handleQuickFilter = (
    action: 'deportes' | 'shonen' | 'ofertas' | 'filtro' | 'guias'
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
    setOnlyDeals(false);
    setSearchQuery('');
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

  // BLOQUEO 2: Buscador conectado a Google exclusivo para usuarios registrados
  const handleRequireAuthForSearch = (intendedQuery?: string) => {
    try {
      sessionStorage.setItem('tenkai_pending_search', intendedQuery || '__OPEN_SEARCH__');
    } catch {
      // Ignore
    }
    setAuthModal({
      open: true,
      mode: 'register',
      reasonMessage:
        'Crea tu cuenta gratis en segundos para desbloquear búsquedas ilimitadas con Google, recomendaciones personalizadas y guardado en la nube.',
      pendingSaveManga: null,
    });
    window.scrollTo({ top: 0 });
  };

  const openDedicatedSearchPage = (queryText: string, autoExecute: boolean) => {
    setSearchQuery(queryText);
    setSearchPageState({
      open: true,
      query: queryText,
      autoExecute,
    });
    window.scrollTo({ top: 0 });
  };

  const handleToggleSaveSearchItem = async (item: GroundedMangaResult) => {
    if (!user) {
      handleRequireAuthForSearch(item.seriesTitle);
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

  // Completa el guardado pendiente o búsqueda pendiente tras iniciar sesión (incluso tras redirección Google OAuth)
  useEffect(() => {
    if (!user) return;
    try {
      const pendingSearch = sessionStorage.getItem('tenkai_pending_search');
      if (pendingSearch) {
        sessionStorage.removeItem('tenkai_pending_search');
        const queryText = pendingSearch === '__OPEN_SEARCH__' ? '' : pendingSearch;
        setSearchPageState({
          open: true,
          query: queryText,
          autoExecute: queryText.trim().length >= 2,
        });
      }
    } catch {
      // Ignore
    }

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

    showToast(`¡Bienvenido a Tenkai Vault, ${profile.name}! Búsqueda con Google desbloqueada.`);
  };

  const handleLogout = async () => {
    await signOutUser();
    setUser(null);
    setSavedRecords([]);
    setVaultOpen(false);
    setSearchPageState({ open: false, query: '', autoExecute: false });
    setSearchQuery('');
    showToast('Sesión cerrada correctamente.');
  };

  const savedIds = useMemo(() => savedRecords.map((r) => r.manga_id), [savedRecords]);

  const filteredMangas = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const list = CATALOG.filter((manga) => {
      if (genreFilter !== 'Todos' && manga.genre !== genreFilter) return false;
      if (editorialFilter !== 'Todas' && manga.editorial !== editorialFilter) return false;

      if (onlyDeals) {
        const { maxDiscountPct } = getBestOffer(manga, region);
        if (maxDiscountPct < 18) return false;
      }

      if (query) {
        const haystack = [
          manga.title,
          manga.author,
          manga.editorial,
          manga.genre,
          manga.subgenre,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'popularity') {
        return b.popularity - a.popularity;
      }
      if (sortBy === 'price') {
        const priceA = getBestOffer(a, region).bestOffer.price;
        const priceB = getBestOffer(b, region).bestOffer.price;
        return priceA - priceB;
      }
      const discA = getBestOffer(a, region).maxDiscountPct;
      const discB = getBestOffer(b, region).maxDiscountPct;
      if (discB !== discA) return discB - discA;
      return b.popularity - a.popularity;
    });
  }, [genreFilter, editorialFilter, onlyDeals, sortBy, searchQuery, region]);

  if (authModal.open) {
    return (
      <AuthPage
        mode={authModal.mode}
        reasonMessage={authModal.reasonMessage}
        onModeChange={(mode) => setAuthModal((prev) => ({ ...prev, mode }))}
        onBack={() => {
          try {
            sessionStorage.removeItem('tenkai_pending_save_id');
            sessionStorage.removeItem('tenkai_pending_search');
          } catch {
            // Ignore
          }
          setAuthModal((prev) => ({ ...prev, open: false, pendingSaveManga: null }));
        }}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  if (searchPageState.open) {
    return (
      <>
        <SearchPage
          initialQuery={searchPageState.query}
          autoExecuteInitial={searchPageState.autoExecute}
          region={region}
          onRegionChange={handleRegionChange}
          user={user}
          catalog={CATALOG}
          liveCovers={liveCovers}
          savedIds={savedIds}
          savedCount={savedRecords.length}
          onBack={() => {
            setSearchPageState({ open: false, query: '', autoExecute: false });
            setSearchQuery('');
            window.scrollTo({ top: 0 });
          }}
          onOpenVault={() => setVaultOpen(true)}
          onSelectCatalogManga={setSelectedManga}
          onToggleSaveSearchItem={handleToggleSaveSearchItem}
          onTrackOfferClick={(title, store) =>
            showToast(`Abriendo tienda ${store} para ${title}...`)
          }
        />

        <VaultDrawer
          open={vaultOpen}
          onClose={() => setVaultOpen(false)}
          user={user}
          savedRecords={savedRecords}
          liveCovers={liveCovers}
          region={region}
          onSelectManga={setSelectedManga}
          onSearchSavedTitle={(title) => openDedicatedSearchPage(title, true)}
          onRemoveSaved={handleRemoveFromDrawer}
        />

        <MangaModal
          manga={selectedManga}
          liveCoverUrl={selectedManga ? liveCovers[selectedManga.malId] : undefined}
          region={region}
          onRegionChange={handleRegionChange}
          onClose={() => setSelectedManga(null)}
          isSaved={selectedManga ? savedIds.includes(selectedManga.id) : false}
          onToggleSave={handleToggleSave}
          onTrackOfferClick={(title, store) =>
            showToast(`Abriendo oferta de ${title} en ${store}...`)
          }
        />

        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-4 left-4 right-4 z-50 rounded-xl border border-violet-400/35 bg-[#141229]/95 px-4 py-2.5 text-center text-xs font-medium text-white shadow-[0_12px_32px_rgba(0,0,0,0.6)] backdrop-blur-md sm:left-auto sm:right-5 sm:bottom-5 sm:text-left"
          >
            {toastMessage}
          </div>
        )}
      </>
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
      />

      <main className="flex-1">
        <HeroSection
          mangas={CATALOG}
          liveCovers={liveCovers}
          region={region}
          user={user}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSelectManga={setSelectedManga}
          onQuickFilter={handleQuickFilter}
          onRequireAuthForSearch={handleRequireAuthForSearch}
          onOpenSearchPage={openDedicatedSearchPage}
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
          }}
          editorialFilter={editorialFilter}
          onEditorialChange={setEditorialFilter}
          onlyDeals={onlyDeals}
          onOnlyDealsChange={setOnlyDeals}
          sortBy={sortBy}
          onSortChange={setSortBy}
          searchQuery={searchQuery}
          onResetFilters={handleResetFilters}
          onSelectManga={setSelectedManga}
          savedIds={savedIds}
          onToggleSave={handleToggleSave}
          onTrackOfferClick={(title, store) =>
            showToast(`Abriendo oferta de ${title} en ${store}...`)
          }
        />

        <GuidesSection onSelectGuide={setSelectedGuide} />
      </main>

      <Footer onNavSelect={handleNavSelect} onOpenLegal={setLegalTopic} />

      {/* Cajón lateral "Mi Vault" */}
      <VaultDrawer
        open={vaultOpen}
        onClose={() => setVaultOpen(false)}
        user={user}
        savedRecords={savedRecords}
        liveCovers={liveCovers}
        region={region}
        onSelectManga={setSelectedManga}
        onSearchSavedTitle={(title) => openDedicatedSearchPage(title, true)}
        onRemoveSaved={handleRemoveFromDrawer}
      />

      {/* Modales */}
      <MangaModal
        manga={selectedManga}
        liveCoverUrl={selectedManga ? liveCovers[selectedManga.malId] : undefined}
        region={region}
        onRegionChange={handleRegionChange}
        onClose={() => setSelectedManga(null)}
        isSaved={selectedManga ? savedIds.includes(selectedManga.id) : false}
        onToggleSave={handleToggleSave}
        onTrackOfferClick={(title, store) =>
          showToast(`Abriendo oferta de ${title} en ${store}...`)
        }
      />

      <GuideModal
        guide={selectedGuide}
        onClose={() => setSelectedGuide(null)}
        onExploreGenre={(genre) => {
          setGenreFilter(genre);
          setOnlyDeals(false);
          scrollToSection('comparativas');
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
