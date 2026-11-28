import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  History,
  Loader2,
  Search,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import { REGIONS, formatPrice, getBestOffer } from '../data/mangas.js';
import {
  GroundedMangaResult,
  MangaItem,
  MangaSearchResult,
  RegionCode,
  UserProfile,
} from '../types/manga';
import { searchMangaWithGoogle } from '../services/geminiSearch';

interface SearchPageProps {
  initialQuery: string;
  autoExecuteInitial: boolean;
  region: RegionCode;
  onRegionChange: (r: RegionCode) => void;
  user: UserProfile | null;
  catalog: MangaItem[];
  liveCovers: Record<number, string>;
  savedIds: string[];
  savedCount: number;
  onBack: () => void;
  onOpenVault: () => void;
  onSelectCatalogManga: (manga: MangaItem) => void;
  onToggleSaveSearchItem: (item: GroundedMangaResult) => void;
  onTrackOfferClick: (title: string, store: string) => void;
}

const REGION_MAP = REGIONS as Record<
  RegionCode,
  { code: string; label: string; currency: string; flag: string }
>;

const RECENT_KEY = 'tenkai_recent_searches_v1';

const SUGGESTED_SEARCHES = [
  'Naruto vol. 5',
  'Blue Lock tomo 12',
  'Vagabond vol. 1',
  'Slam Dunk Kanzenban 1',
  'Jujutsu Kaisen tomo 25',
  'Mangas parecidos a Haikyu',
];

function readRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(q: string): string[] {
  const clean = q.trim();
  if (!clean) return readRecentSearches();
  const next = [clean, ...readRecentSearches().filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(
    0,
    6
  );
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

function safeExternalUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '#';
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '#';
}

function ResultCover({
  item,
  badge,
}: {
  item: GroundedMangaResult;
  badge?: string;
}) {
  const [srcIndex, setSrcIndex] = useState(0);
  const candidates = [item.coverUrl, item.fallbackCoverUrl].filter(Boolean) as string[];
  const currentSrc = candidates[srcIndex] || null;

  useEffect(() => {
    setSrcIndex(0);
  }, [item.coverUrl, item.fallbackCoverUrl]);

  return (
    <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-white/15 bg-gradient-to-br from-[#1C1638] via-[#131325] to-[#0B0B14] shadow-[0_18px_40px_rgba(0,0,0,0.65)]">
      {currentSrc ? (
        <img
          src={currentSrc}
          alt={`Portada de ${item.seriesTitle} ${item.volumeLabel}`}
          referrerPolicy="no-referrer"
          onError={() => setSrcIndex((prev) => prev + 1)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
          <BookOpen className="mb-2 h-8 w-8 text-violet-400" />
          <p className="font-display text-lg font-extrabold uppercase leading-tight text-white">
            {item.seriesTitle}
          </p>
          <p className="mt-1 text-xs font-medium text-violet-300">{item.volumeLabel}</p>
        </div>
      )}

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20"
      />

      {badge && (
        <span className="absolute left-2.5 top-2.5 rounded-md border border-violet-300/40 bg-[#0B0B14]/85 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-violet-200 backdrop-blur-md">
          {badge}
        </span>
      )}
    </div>
  );
}

export function SearchPage({
  initialQuery,
  autoExecuteInitial,
  region,
  onRegionChange,
  user,
  catalog,
  liveCovers,
  savedIds,
  savedCount,
  onBack,
  onOpenVault,
  onSelectCatalogManga,
  onToggleSaveSearchItem,
  onTrackOfferClick,
}: SearchPageProps) {
  const [queryInput, setQueryInput] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [searchResult, setSearchResult] = useState<MangaSearchResult | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => readRecentSearches());
  const inputRef = useRef<HTMLInputElement>(null);
  const lastExecutedRef = useRef<{ query: string; region: RegionCode } | null>(null);

  // Enfocar el campo de búsqueda con el cursor al final para continuar escribiendo sin cortes
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    const len = el.value.length;
    try {
      el.setSelectionRange(len, len);
    } catch {
      // Ignore input types that reject setSelectionRange
    }
  }, []);

  // Soporte de tecla Escape para volver rápido si el input no tiene foco
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && document.activeElement !== inputRef.current) {
        onBack();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  const runSearch = async (targetQuery: string, targetRegion: RegionCode) => {
    const clean = targetQuery.trim();
    if (clean.length < 2) return;

    setLoading(true);
    lastExecutedRef.current = { query: clean, region: targetRegion };
    setRecentSearches(saveRecentSearch(clean));

    const res = await searchMangaWithGoogle(clean, targetRegion);
    setSearchResult(res);
    setLoading(false);
  };

  // Si llegó desde un botón/Enter/sugerencia, ejecutar la búsqueda automáticamente
  useEffect(() => {
    if (autoExecuteInitial && initialQuery.trim().length >= 2) {
      void runSearch(initialQuery, region);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Si cambia la región con resultados activos, actualizar precios y tiendas automáticamente
  useEffect(() => {
    if (
      lastExecutedRef.current &&
      lastExecutedRef.current.region !== region &&
      lastExecutedRef.current.query
    ) {
      void runSearch(lastExecutedRef.current.query, region);
    }
  }, [region]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (queryInput.trim().length >= 2) {
      void runSearch(queryInput, region);
    }
  };

  // Coincidencias instantáneas locales mientras el usuario escribe
  const instantCatalogMatches = useMemo(() => {
    const q = queryInput.trim().toLowerCase();
    if (q.length < 2) return [];
    return catalog
      .filter((m) =>
        [m.title, m.author, m.editorial, m.subgenre, m.genre].join(' ').toLowerCase().includes(q)
      )
      .slice(0, 4);
  }, [queryInput, catalog]);

  const regionCfg = REGION_MAP[region];

  return (
    <div className="min-h-screen bg-[#0B0B14] text-white">
      {/* Resplandor sutil superior */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.18)_0%,transparent_70%)]"
      />

      {/* Cabecera dedicada del buscador */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0B14]/92 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-gray-200 transition-colors hover:border-violet-400/50 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver</span>
            </button>

            <button
              type="button"
              onClick={onBack}
              className="hidden items-center gap-2 sm:flex"
            >
              <img
                src="./assets/aistudio/logo_tenkai_vault_png_7c621237.png"
                alt="Logo Tenkai Vault"
                className="h-8 w-auto shrink-0 object-contain bg-transparent"
              />
              <span className="font-display text-base font-extrabold tracking-wide text-white">
                Tenkai Vault
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Selector compacto de región/moneda */}
            <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/5 p-1">
              {(['ES', 'MX', 'LATAM'] as RegionCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onRegionChange(code)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    region === code
                      ? 'bg-[#7C3AED] text-white'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  {REGION_MAP[code].flag} {code}
                </button>
              ))}
            </div>

            {user && (
              <button
                type="button"
                onClick={onOpenVault}
                className="flex min-h-[38px] items-center gap-1.5 rounded-full border border-violet-400/35 bg-[#7C3AED]/20 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#7C3AED]/35"
              >
                <Bookmark className="h-3.5 w-3.5 fill-violet-300/40 text-violet-300" />
                <span className="hidden sm:inline">Mi Vault</span>
                <span className="font-mono-nums rounded-full bg-[#7C3AED] px-1.5 py-0.5 text-[10px] font-bold">
                  {savedCount}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-9">
        {/* Barra de búsqueda principal especializada */}
        <div className="mx-auto max-w-3xl">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9CA3AF]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-violet-300">
              <Sparkles className="h-3.5 w-3.5" />
              Buscador especializado con Google · Precios en {regionCfg.flag} {regionCfg.label} (
              {regionCfg.currency})
            </span>
            {user && <span className="text-[11px]">Sesión: {user.name}</span>}
          </div>

          <form onSubmit={handleSubmit} className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-violet-300" />
            <input
              ref={inputRef}
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Ej: Naruto vol. 5, Blue Lock tomo 12, mangas parecidos a Slam Dunk..."
              aria-label="Buscar manga o tomo específico"
              className="min-h-[56px] w-full rounded-2xl border border-violet-400/35 bg-[#121224] py-3.5 pl-12 pr-36 text-sm text-white placeholder-gray-500 shadow-[0_12px_36px_rgba(0,0,0,0.45)] transition-all focus:border-[#7C3AED] focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/40 sm:pr-44 sm:text-base"
            />

            {queryInput && (
              <button
                type="button"
                onClick={() => {
                  setQueryInput('');
                  inputRef.current?.focus();
                }}
                aria-label="Limpiar búsqueda"
                className="absolute right-28 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-gray-400 hover:text-white sm:right-36"
              >
                <X className="h-4 w-4" />
              </button>
            )}

            <button
              type="submit"
              disabled={loading || queryInput.trim().length < 2}
              className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1.5 rounded-xl bg-[#7C3AED] px-4 py-2.5 text-xs font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.45)] transition-all hover:bg-[#6D28D9] disabled:opacity-60 sm:px-5 sm:text-sm"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Buscando</span>
                </>
              ) : (
                <span>Buscar</span>
              )}
            </button>
          </form>

          {/* Sugerencias rápidas / búsquedas recientes */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {recentSearches.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF]">
                <History className="h-3 w-3" /> Recientes:
              </span>
            )}
            {(recentSearches.length > 0 ? recentSearches : SUGGESTED_SEARCHES).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setQueryInput(item);
                  void runSearch(item, region);
                }}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-gray-300 transition-colors hover:border-violet-400/45 hover:bg-[#7C3AED]/15 hover:text-white"
              >
                {item}
              </button>
            ))}
          </div>

          {/* Coincidencias instantáneas del catálogo mientras escribe */}
          {instantCatalogMatches.length > 0 && !loading && (
            <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                Acceso rápido en catálogo Tenkai ({instantCatalogMatches.length})
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {instantCatalogMatches.map((m) => {
                  const { bestOffer } = getBestOffer(m, region);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onSelectCatalogManga(m)}
                      className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#121222] p-2 text-left transition-colors hover:border-violet-400/50"
                    >
                      <img
                        src={liveCovers[m.malId] || m.cover}
                        alt={m.title}
                        referrerPolicy="no-referrer"
                        className="h-12 w-9 shrink-0 rounded object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-white">{m.title}</p>
                        <p className="truncate text-[11px] text-[#9CA3AF]">
                          {m.editorial} · Desde{' '}
                          <span className="font-mono-nums font-semibold text-emerald-300">
                            {formatPrice(bestOffer.price, region)}
                          </span>
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Estado de carga con esqueletos */}
        {loading && (
          <div className="mx-auto mt-8 max-w-4xl rounded-2xl border border-violet-400/25 bg-[#121222]/90 p-6">
            <div className="flex items-center gap-2.5 text-sm font-medium text-violet-200">
              <Loader2 className="h-4 w-4 animate-spin text-violet-400" />
              <span>
                Buscando portada exacta, editoriales en español y precios actualizados en{' '}
                {regionCfg.label}...
              </span>
            </div>
            <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-[220px_1fr]">
              <div className="aspect-[2/3] w-44 animate-pulse rounded-xl bg-white/10 sm:w-full" />
              <div className="space-y-3">
                <div className="h-7 w-2/3 animate-pulse rounded bg-white/10" />
                <div className="h-4 w-1/2 animate-pulse rounded bg-white/10" />
                <div className="h-20 w-full animate-pulse rounded bg-white/10" />
                <div className="h-12 w-full animate-pulse rounded bg-white/10" />
                <div className="h-12 w-full animate-pulse rounded bg-white/10" />
              </div>
            </div>
          </div>
        )}

        {/* Estado inicial cómodo antes de enviar la búsqueda */}
        {!loading && !searchResult && (
          <div className="mx-auto mt-8 max-w-3xl rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center sm:p-8">
            <Sparkles className="mx-auto h-7 w-7 text-violet-400" />
            <h1 className="font-display mt-3 text-2xl font-extrabold uppercase tracking-tight text-white sm:text-3xl">
              Encuentra cualquier manga o tomo exacto
            </h1>
            <p className="mx-auto mt-2 max-w-xl text-sm text-[#9CA3AF]">
              Escribe el título y el tomo que buscas (por ejemplo{' '}
              <strong className="text-white">“manga naruto vol. 5”</strong>) y pulsa{' '}
              <strong className="text-violet-300">Buscar</strong> para ver su portada real,
              sinopsis, precios actualizados y tiendas donde comprarlo.
            </p>

            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {SUGGESTED_SEARCHES.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setQueryInput(sample);
                    void runSearch(sample, region);
                  }}
                  className="rounded-xl border border-violet-400/25 bg-[#7C3AED]/10 px-3.5 py-2 text-xs font-medium text-violet-100 transition-colors hover:border-violet-400/60 hover:bg-[#7C3AED]/25"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Resultados estructurados de Google Search Grounding + portadas */}
        {!loading && searchResult && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="mx-auto mt-8 max-w-5xl space-y-6"
          >
            {/* Barra resumen */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-violet-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    {searchResult.isDemoMode
                      ? 'Modo Demostración (Enlaces directos)'
                      : 'Google Search Grounding · Precios actualizados'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF]">
                    <Clock className="h-3 w-3" />
                    {regionCfg.flag} {regionCfg.label}
                  </span>
                </div>
                <p className="mt-1 text-sm text-gray-200">{searchResult.summary}</p>
                {searchResult.isDemoMode && searchResult.demoReason && (
                  <p className="mt-1 text-[11px] text-amber-300/90">{searchResult.demoReason}</p>
                )}
              </div>
            </div>

            {/* Tarjetas de resultados (Portada + Info + Tiendas donde comprar) */}
            <div className="space-y-6">
              {searchResult.results.map((item) => {
                const isSaved = savedIds.includes(item.id);
                return (
                  <article
                    key={item.id}
                    className="overflow-hidden rounded-2xl border border-white/12 bg-[#111121]/95 p-5 shadow-2xl backdrop-blur-md sm:p-7"
                  >
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-[220px_1fr]">
                      {/* Columna izquierda: Portada exacta + botón Mi Vault */}
                      <div className="mx-auto w-44 md:mx-0 md:w-full">
                        <ResultCover item={item} badge={item.volumeLabel} />
                        <button
                          type="button"
                          onClick={() => onToggleSaveSearchItem(item)}
                          className={`mt-3 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border py-2 text-xs font-semibold transition-colors ${
                            isSaved
                              ? 'border-violet-400/50 bg-[#7C3AED]/25 text-white'
                              : 'border-white/12 bg-white/5 text-gray-200 hover:border-violet-400/45 hover:text-white'
                          }`}
                        >
                          <Bookmark
                            className={`h-3.5 w-3.5 ${
                              isSaved ? 'fill-violet-300 text-violet-300' : ''
                            }`}
                          />
                          <span>{isSaved ? 'Guardado en Mi Vault' : 'Guardar en mi Vault'}</span>
                        </button>
                      </div>

                      {/* Columna derecha: Ficha completa + Dónde comprar */}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="text-xs font-semibold text-violet-300">
                              {item.genre} · {item.editorialEs}
                            </p>
                            <h2 className="font-display mt-1 text-2xl font-extrabold uppercase tracking-tight text-white sm:text-3xl">
                              {item.seriesTitle} — {item.volumeLabel}
                            </h2>
                            <p className="mt-1 text-xs text-[#9CA3AF]">
                              Autor: {item.author} · {item.editionType} · {item.totalVolumes}
                            </p>
                          </div>

                          <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2 text-right">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                              Precio estimado ({regionCfg.currency})
                            </p>
                            <p className="font-mono-nums text-base font-bold text-white">
                              {item.updatedPriceSummary}
                            </p>
                          </div>
                        </div>

                        <p className="mt-4 text-sm leading-relaxed text-gray-300">
                          {item.synopsis}
                        </p>

                        {/* Tabla cómoda: Dónde comprar */}
                        <div className="mt-5">
                          <div className="mb-2.5 flex items-center justify-between">
                            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-white">
                              <Store className="h-3.5 w-3.5 text-violet-400" />
                              Dónde comprar en {regionCfg.flag} {regionCfg.label}
                            </h3>
                            <span className="text-[11px] text-[#9CA3AF]">
                              Tiendas oficiales verificadas
                            </span>
                          </div>

                          <div className="divide-y divide-white/[0.08] overflow-hidden rounded-xl border border-white/10 bg-[#0B0B14]">
                            {item.stores.map((offer, idx) => (
                              <div
                                key={`${item.id}-${offer.store}-${idx}`}
                                className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${
                                  idx === 0 ? 'bg-[#7C3AED]/10' : ''
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-semibold text-white">
                                      {offer.store}
                                    </span>
                                    {offer.isDirectGrounded && (
                                      <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                                        <CheckCircle2 className="h-2.5 w-2.5" />
                                        Enlace Google
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-[#9CA3AF]">
                                    {offer.shipping} ·{' '}
                                    {offer.inStock ? 'Disponible' : 'Consultar stock'}
                                  </p>
                                </div>

                                <div className="flex items-center gap-3 shrink-0">
                                  <span className="font-mono-nums text-sm font-bold text-white sm:text-base">
                                    {offer.priceText}
                                  </span>
                                  <a
                                    href={safeExternalUrl(offer.buyUrl)}
                                    target="_blank"
                                    rel="sponsored noopener noreferrer"
                                    onClick={() =>
                                      onTrackOfferClick(
                                        `${item.seriesTitle} ${item.volumeLabel}`,
                                        offer.store
                                      )
                                    }
                                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap ${
                                      idx === 0
                                        ? 'bg-[#7C3AED] text-white shadow-[0_0_16px_rgba(124,58,237,0.45)] hover:bg-[#6D28D9]'
                                        : 'border border-white/15 bg-white/5 text-white hover:border-violet-400/50'
                                    }`}
                                  >
                                    <span>Comprar</span>
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                  </a>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Búsquedas relacionadas */}
            {searchResult.relatedQueries.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  Seguir explorando
                </p>
                <div className="flex flex-wrap gap-2">
                  {searchResult.relatedQueries.map((rq) => (
                    <button
                      key={rq}
                      type="button"
                      onClick={() => {
                        setQueryInput(rq);
                        void runSearch(rq, region);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="rounded-xl border border-white/12 bg-white/5 px-3 py-1.5 text-xs font-medium text-gray-200 transition-colors hover:border-violet-400/50 hover:bg-[#7C3AED]/20 hover:text-white"
                    >
                      {rq}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Fuentes web verificadas por Google */}
            {searchResult.sources.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  Fuentes consultadas en Google
                </p>
                <div className="flex flex-wrap gap-2">
                  {searchResult.sources.map((src) => (
                    <a
                      key={src.url}
                      href={safeExternalUrl(src.url)}
                      target="_blank"
                      rel="sponsored noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-violet-200 transition-colors hover:border-violet-400/45 hover:text-white"
                    >
                      <span className="max-w-[220px] truncate">{src.title}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </main>
    </div>
  );
}
