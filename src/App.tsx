import { useState, useMemo, useEffect } from 'react';
import {
  BuyingGuide,
  Editorial,
  Genre,
  MANGAS,
  MangaItem,
  REGIONS,
  RegionCode,
  getBestOffer,
} from './data/mangas';
import { getCachedTenraiCovers, syncTenraiCovers } from './services/tenraiApi';
import { Navbar, NavSectionKey } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { ComparatorSection, SortOption } from './components/ComparatorSection';
import { GuidesSection } from './components/GuidesSection';
import { Footer, LegalTopic } from './components/Footer';
import { AuthModal, GuideModal, LegalModal, MangaModal } from './components/Modals';

interface UserProfile {
  name: string;
  email: string;
}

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

  const [savedIds, setSavedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('tenkai_saved');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [user, setUser] = useState<UserProfile | null>(() => {
    try {
      const raw = localStorage.getItem('tenkai_user');
      return raw ? (JSON.parse(raw) as UserProfile) : null;
    } catch {
      return null;
    }
  });

  // Portadas reales sincronizadas desde Tenrai API (https://api.tenrai.org/v1)
  const [liveCovers, setLiveCovers] = useState<Record<number, string>>(() =>
    getCachedTenraiCovers(MANGAS.map((m) => m.malId))
  );

  useEffect(() => {
    const controller = new AbortController();
    const malIds = MANGAS.map((m) => m.malId);

    syncTenraiCovers(
      malIds,
      (malId, coverUrl) => {
        setLiveCovers((prev) => {
          if (prev[malId] === coverUrl) return prev;
          return { ...prev, [malId]: coverUrl };
        });
      },
      controller.signal
    );

    return () => controller.abort();
  }, []);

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
    mode: 'login' | 'register' | 'saved';
  }>({ open: false, mode: 'login' });

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('tenkai_region', region);
    } catch {
      // Ignore
    }
  }, [region]);

  useEffect(() => {
    try {
      localStorage.setItem('tenkai_saved', JSON.stringify(savedIds));
    } catch {
      // Ignore
    }
  }, [savedIds]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2800);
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
    if (section === 'ofertas') {
      setGenreFilter('Todos');
      setOnlyDeals(true);
      setSortBy('discount');
      scrollToSection('comparativas');
      return;
    }
    scrollToSection('comparativas');
  };

  const handleQuickFilter = (
    action: 'deportes' | 'shonen' | 'ofertas' | 'filtro' | 'guias'
  ) => {
    if (action === 'guias') {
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
      setActiveNav('ofertas');
      setGenreFilter('Todos');
      setOnlyDeals(true);
      setSortBy('discount');
      scrollToSection('comparativas');
      return;
    }
    setActiveNav('comparativas');
    scrollToSection('comparativas');
  };

  const handleResetFilters = () => {
    setGenreFilter('Todos');
    setEditorialFilter('Todas');
    setOnlyDeals(false);
    setSearchQuery('');
    setActiveNav('comparativas');
  };

  const handleToggleSave = (mangaId: string) => {
    setSavedIds((prev) => {
      const exists = prev.includes(mangaId);
      const next = exists ? prev.filter((id) => id !== mangaId) : [...prev, mangaId];
      const title = MANGAS.find((m) => m.id === mangaId)?.title ?? 'Manga';
      showToast(
        exists ? `${title} eliminado de tu Bóveda` : `${title} guardado en tu Bóveda`
      );
      return next;
    });
  };

  const handleAuthSuccess = (profile: UserProfile) => {
    setUser(profile);
    try {
      localStorage.setItem('tenkai_user', JSON.stringify(profile));
    } catch {
      // Ignore
    }
    showToast(`¡Bienvenido a Tenkai Vault, ${profile.name}!`);
  };

  const handleLogout = () => {
    setUser(null);
    try {
      localStorage.removeItem('tenkai_user');
    } catch {
      // Ignore
    }
    showToast('Sesión cerrada correctamente.');
  };

  const filteredMangas = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const list = MANGAS.filter((manga) => {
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

  const savedMangas = useMemo(
    () => MANGAS.filter((m) => savedIds.includes(m.id)),
    [savedIds]
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0B14] text-white">
      <Navbar
        region={region}
        onRegionChange={handleRegionChange}
        activeNav={activeNav}
        onNavSelect={handleNavSelect}
        onOpenAuth={(mode) => setAuthModal({ open: true, mode })}
        user={user}
        onLogout={handleLogout}
        savedCount={savedIds.length}
        onOpenSaved={() => setAuthModal({ open: true, mode: 'saved' })}
      />

      <main className="flex-1">
        <HeroSection
          mangas={MANGAS}
          liveCovers={liveCovers}
          region={region}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onSelectManga={setSelectedManga}
          onQuickFilter={handleQuickFilter}
          matchingCount={filteredMangas.length}
        />

        <ComparatorSection
          mangas={filteredMangas}
          liveCovers={liveCovers}
          region={region}
          genreFilter={genreFilter}
          onGenreChange={(g) => {
            setGenreFilter(g);
            if (g === 'Deportes') setActiveNav('deportes');
            else if (g === 'Shonen') setActiveNav('shonen');
            else setActiveNav('comparativas');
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

      <Footer
        onNavSelect={handleNavSelect}
        onOpenLegal={setLegalTopic}
        onOpenGuides={() => scrollToSection('guias')}
      />

      {/* Modales interactivos */}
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

      <AuthModal
        open={authModal.open}
        mode={authModal.mode}
        onModeChange={(mode) => setAuthModal({ open: true, mode })}
        onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
        onAuthSuccess={handleAuthSuccess}
        savedMangas={savedMangas}
        liveCovers={liveCovers}
        region={region}
        onSelectManga={setSelectedManga}
        onToggleSave={handleToggleSave}
      />

      <LegalModal topic={legalTopic} onClose={() => setLegalTopic(null)} />

      {/* Toast de feedback discreto */}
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
