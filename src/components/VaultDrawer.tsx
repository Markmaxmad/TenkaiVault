import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  BellRing,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudOff,
  Code2,
  Copy,
  ExternalLink,
  Folder,
  FolderOpen,
  LogOut,
  RefreshCw,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { MANGAS, REGIONS, formatPrice, getBestOffer } from '../data/mangas.js';
import { CatalogMangaItem, MANGA_CATALOG } from '../data/mangaCatalog';
import { VAULT_ALL_TABLES_SQL } from '../lib/supabase.js';
import { getCachedCatalogBookCover } from '../services/coverService';
import {
  MangaItem,
  RegionCode,
  SavedMangaRecord,
  StockAlertRecord,
  UserProfile,
  VaultSyncIssue,
} from '../types/manga';
import { useLockBodyScroll } from '../lib/useLockBodyScroll';
import { ImageWithFallback } from './ImageWithFallback';

interface VaultDrawerProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onLogout?: () => void;
  savedRecords: SavedMangaRecord[];
  stockAlerts?: StockAlertRecord[];
  syncIssue?: VaultSyncIssue | null;
  stockAlertSyncIssue?: VaultSyncIssue | null;
  isSyncing?: boolean;
  onRetrySync?: () => Promise<void> | void;
  liveCovers: Record<number, string>;
  liveCatalogCovers?: Record<number, string>;
  region: RegionCode;
  onSelectManga: (manga: MangaItem) => void;
  onSelectCatalogManga?: (item: CatalogMangaItem, volumeNumber?: number) => void;
  onSearchSavedTitle: (title: string) => void;
  onRemoveSaved: (mangaId: string) => void;
  onRemoveStockAlert?: (alert: StockAlertRecord) => Promise<void> | void;
}

interface NormalizedVaultEntry {
  record: SavedMangaRecord;
  catalogMatch?: MangaItem;
  fallbackSeriesMangaMatch?: MangaItem;
  catalog50Match?: CatalogMangaItem;
  seriesName: string;
  seriesKey: string;
  volumeNumber: number | null;
  displayTitle: string;
  coverSrc: string | null;
  fallbackUrls: Array<string | null | undefined>;
  best: ReturnType<typeof getBestOffer>['bestOffer'];
}

interface SeriesVaultGroup {
  seriesKey: string;
  seriesName: string;
  items: NormalizedVaultEntry[];
}

function normalizeSeriesKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function VaultDrawer({
  open,
  onClose,
  user,
  onLogout,
  savedRecords,
  stockAlerts = [],
  syncIssue = null,
  stockAlertSyncIssue = null,
  isSyncing = false,
  onRetrySync,
  liveCovers,
  liveCatalogCovers = {},
  region,
  onSelectManga,
  onSelectCatalogManga,
  onSearchSavedTitle,
  onRemoveSaved,
  onRemoveStockAlert,
}: VaultDrawerProps) {
  useLockBodyScroll(open);
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({});
  const [copiedSql, setCopiedSql] = useState(false);
  const [showSqlPreview, setShowSqlPreview] = useState(false);
  const [retryingSync, setRetryingSync] = useState(false);

  const activeIssue = syncIssue || stockAlertSyncIssue;
  const affectedTableLabel = activeIssue?.tableName || 'saved_mangas';

  const showSqlControls =
    activeIssue?.code === 'table_missing' ||
    activeIssue?.code === 'schema_mismatch' ||
    activeIssue?.code === 'rls_denied';

  const syncIssueTitle =
    activeIssue?.code === 'table_missing'
      ? `Tabla ${affectedTableLabel} pendiente en Supabase`
      : activeIssue?.code === 'schema_mismatch'
        ? `Actualiza la estructura de ${affectedTableLabel}`
        : activeIssue?.code === 'rls_denied'
          ? `Permisos RLS pendientes en ${affectedTableLabel}`
          : activeIssue?.code === 'session_expired'
            ? 'Sesión expirada en la nube'
            : activeIssue?.code === 'network_error'
              ? 'Sin conexión con Supabase'
              : 'Sincronización con Supabase en pausa';

  const handleCopySql = async () => {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(VAULT_ALL_TABLES_SQL);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = VAULT_ALL_TABLES_SQL;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2600);
    } else {
      setShowSqlPreview(true);
    }
  };

  const handleRetrySync = async () => {
    if (!onRetrySync || retryingSync) return;
    setRetryingSync(true);
    try {
      await onRetrySync();
    } finally {
      setRetryingSync(false);
    }
  };

  const seriesGroups = useMemo<SeriesVaultGroup[]>(() => {
    const groupsMap = new Map<string, SeriesVaultGroup>();

    for (const record of savedRecords) {
      const catalogMatch = MANGAS.find((m) => m.id === record.manga_id) as MangaItem | undefined;
      const baseId = record.manga_id.replace(/-vol-\d+$/, '');
      const fallbackSeriesMangaMatch =
        catalogMatch || (MANGAS.find((m) => m.seriesId === baseId) as MangaItem | undefined);

      const catalogIdMatch = record.manga_id.match(/^catalog-(\d+)(?:-vol-(\d+))?$/);
      const catalog50Match = catalogIdMatch
        ? MANGA_CATALOG.find((c) => String(c.id) === catalogIdMatch[1])
        : undefined;

      const volFromIdMatch = record.manga_id.match(/-vol-(\d+)$/);
      const volFromTitleMatch = record.manga_title.match(/(?:Tomo|Vol\.?)\s*#?(\d+)/i);
      const volumeNumber: number | null = volFromIdMatch
        ? Number(volFromIdMatch[1])
        : catalogMatch?.volumeNumber ??
          (volFromTitleMatch ? Number(volFromTitleMatch[1]) : catalog50Match ? 1 : null);

      const strippedTitle = record.manga_title
        .replace(/\s*(?:[—\-·]\s*)?(?:Tomo|Vol\.?)\s*#?\d+.*$/i, '')
        .trim();

      const seriesName =
        catalog50Match?.title ||
        catalogMatch?.seriesTitle ||
        fallbackSeriesMangaMatch?.seriesTitle ||
        strippedTitle ||
        record.manga_title;

      const displayTitle =
        volumeNumber !== null && volumeNumber > 0
          ? `${seriesName} Tomo #${volumeNumber}`
          : seriesName;

      const savedCover =
        record.cover_url && !record.cover_url.startsWith('data:') ? record.cover_url : null;
      const seriesFallbackCover =
        (catalogMatch && (liveCovers[catalogMatch.malId] || catalogMatch.cover)) ||
        (fallbackSeriesMangaMatch &&
          (liveCovers[fallbackSeriesMangaMatch.malId] || fallbackSeriesMangaMatch.cover)) ||
        (catalog50Match &&
          (liveCatalogCovers[catalog50Match.id] || getCachedCatalogBookCover(catalog50Match.id))) ||
        null;

      const coverSrc = savedCover || seriesFallbackCover;
      const best = catalogMatch ? getBestOffer(catalogMatch, region).bestOffer : null;
      const seriesKey = normalizeSeriesKey(seriesName);

      const entry: NormalizedVaultEntry = {
        record,
        catalogMatch,
        fallbackSeriesMangaMatch,
        catalog50Match,
        seriesName,
        seriesKey,
        volumeNumber,
        displayTitle,
        coverSrc,
        fallbackUrls: [
          seriesFallbackCover,
          catalogMatch?.cover,
          fallbackSeriesMangaMatch?.cover,
        ],
        best,
      };

      const existingGroup = groupsMap.get(seriesKey);
      if (existingGroup) {
        existingGroup.items.push(entry);
      } else {
        groupsMap.set(seriesKey, {
          seriesKey,
          seriesName,
          items: [entry],
        });
      }
    }

    const result = Array.from(groupsMap.values());
    for (const group of result) {
      group.items.sort((a, b) => (a.volumeNumber ?? 1) - (b.volumeNumber ?? 1));
    }
    return result;
  }, [savedRecords, liveCovers, liveCatalogCovers, region]);

  const handleOpenEntry = (entry: NormalizedVaultEntry) => {
    onClose();
    if (entry.catalog50Match && onSelectCatalogManga) {
      onSelectCatalogManga(entry.catalog50Match, entry.volumeNumber ?? 1);
      return;
    }
    if (entry.catalogMatch) {
      onSelectManga(entry.catalogMatch);
      return;
    }
    if (entry.fallbackSeriesMangaMatch) {
      onSelectManga({
        ...entry.fallbackSeriesMangaMatch,
        volumeNumber: entry.volumeNumber ?? entry.fallbackSeriesMangaMatch.volumeNumber,
      });
      return;
    }
    onSearchSavedTitle(entry.displayTitle);
  };

  const renderVolumeRow = (entry: NormalizedVaultEntry, nested = false) => {
    const subtitle = entry.best
      ? `${formatPrice(entry.best.price, region)} · ${entry.best.store}`
      : entry.catalog50Match
        ? `${entry.catalog50Match.category} · ${entry.catalog50Match.creator}`
        : `Guardado en ${REGIONS[entry.record.region as RegionCode]?.label || region}`;

    const actionLabel =
      entry.catalog50Match || entry.fallbackSeriesMangaMatch
        ? 'Ver tomo y tiendas'
        : 'Buscar ediciones y tiendas';

    return (
      <motion.div
        key={entry.record.id || entry.record.manga_id}
        layout
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, x: 32 }}
        className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
          nested
            ? 'border-white/10 bg-[#141426]/85 hover:border-violet-400/35'
            : 'border-white/10 bg-white/5 backdrop-blur-md hover:border-violet-400/35'
        }`}
      >
        <button
          type="button"
          onClick={() => handleOpenEntry(entry)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <div className="h-16 w-12 shrink-0 overflow-hidden rounded-lg border border-white/10">
            <ImageWithFallback
              src={entry.coverSrc}
              fallbackUrls={entry.fallbackUrls}
              alt={entry.displayTitle}
              title={entry.displayTitle}
              loading="eager"
              minWidth={60}
              minHeight={60}
              compact
            />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-white">{entry.displayTitle}</p>
            <p
              className={`mt-0.5 truncate text-xs ${
                entry.best ? 'font-mono-nums text-emerald-300' : 'text-[#9CA3AF]'
              }`}
            >
              {subtitle}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
              <span className="inline-flex items-center gap-1 text-violet-300">
                {actionLabel} <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </span>
              {!user?.isDemo && (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-medium ${
                    entry.record._localFallback || syncIssue
                      ? 'text-amber-300'
                      : 'text-emerald-300/90'
                  }`}
                >
                  {entry.record._localFallback || syncIssue ? (
                    <>
                      <CloudOff className="h-3 w-3" aria-hidden="true" />
                      <span>Solo local</span>
                    </>
                  ) : (
                    <>
                      <Cloud className="h-3 w-3" aria-hidden="true" />
                      <span>En la nube</span>
                    </>
                  )}
                </span>
              )}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onRemoveSaved(entry.record.manga_id)}
          aria-label={`Eliminar ${entry.displayTitle} de Mi Vault`}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-gray-400 transition-colors hover:border-rose-400/40 hover:text-rose-300"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </motion.div>
    );
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 280 }}
            aria-label="Mi Vault"
            className="relative z-10 flex h-full w-full max-w-md flex-col overscroll-contain border-l border-white/10 bg-[#0E0E1B] shadow-2xl"
          >
            {/* Cabecera del cajón con logo 100% transparente */}
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <img
                  src="./assets/aistudio/logo_tenkai_vault_png_7c621237.png"
                  alt="Tenkai Vault"
                  className="h-8 w-auto bg-transparent object-contain"
                />
                <div>
                  <h2 className="font-display text-xl font-extrabold uppercase tracking-wide text-white">
                    Mi Vault
                  </h2>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px]">
                    {user?.isDemo ? (
                      <span className="inline-flex items-center gap-1 text-[#9CA3AF]">
                        <CloudOff className="h-3 w-3" aria-hidden="true" />
                        <span>Modo demostración local</span>
                      </span>
                    ) : isSyncing || retryingSync ? (
                      <span className="inline-flex items-center gap-1 text-violet-300">
                        <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                        <span>Sincronizando...</span>
                      </span>
                    ) : activeIssue ? (
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <CloudOff className="h-3 w-3" aria-hidden="true" />
                        <span>Respaldo local · pendiente nube</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <Cloud className="h-3 w-3" aria-hidden="true" />
                        <span>Sincronizado en Supabase</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar Mi Vault"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {user && (
              <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-5 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-violet-400/35 bg-[#7C3AED]/20 text-violet-200">
                    <User className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">{user.name}</p>
                    <p className="truncate text-[11px] text-[#9CA3AF]">{user.email}</p>
                  </div>
                </div>

                {onLogout && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLogout();
                    }}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.06] px-2.5 text-[11px] font-semibold text-gray-200 transition-colors hover:border-rose-400/45 hover:bg-rose-500/15 hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED]"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Cerrar sesión</span>
                  </button>
                )}
              </div>
            )}

            {/* Contenido */}
            <div className="flex-1 overflow-y-auto p-5">
              {activeIssue && !user?.isDemo && (
                <div
                  role="alert"
                  className="mb-4 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-100"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-amber-200">{syncIssueTitle}</p>
                      <p className="mt-0.5 text-[11px] text-amber-100/90">
                        {activeIssue.message} Tus cambios siguen guardados en este navegador hasta
                        completar la sincronización.
                      </p>

                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {showSqlControls && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleCopySql()}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300/40 bg-black/40 px-2.5 text-[11px] font-semibold text-amber-100 transition-colors hover:bg-black/60"
                            >
                              {copiedSql ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                                  <span>¡SQL copiado!</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Copiar SQL (Vault + Alertas)</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowSqlPreview((prev) => !prev)}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 text-[11px] font-semibold text-gray-200 transition-colors hover:bg-white/12 hover:text-white"
                            >
                              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{showSqlPreview ? 'Ocultar SQL' : 'Ver SQL'}</span>
                            </button>
                          </>
                        )}

                        {onRetrySync && (
                          <button
                            type="button"
                            onClick={() => void handleRetrySync()}
                            disabled={retryingSync || isSyncing}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-60"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${
                                retryingSync || isSyncing ? 'animate-spin' : ''
                              }`}
                              aria-hidden="true"
                            />
                            <span>
                              {retryingSync || isSyncing ? 'Sincronizando...' : 'Sincronizar'}
                            </span>
                          </button>
                        )}
                      </div>

                      {showSqlControls && showSqlPreview && (
                        <div className="mt-2.5 rounded-lg border border-white/15 bg-[#090912] p-2.5">
                          <p className="mb-1.5 text-[10px] text-amber-200/80">
                            Pégalo en <strong>Supabase → SQL Editor</strong> y pulsa{' '}
                            <strong>Run</strong> (crea <code>saved_mangas</code> y{' '}
                            <code>stock_alerts</code>):
                          </p>
                          <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-gray-200 select-all">
                            {VAULT_ALL_TABLES_SQL}
                          </pre>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {savedRecords.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/5 p-8 text-center">
                  <Bookmark className="mb-3 h-8 w-8 text-violet-400" />
                  <h3 className="text-base font-bold text-white">Tu bóveda está vacía</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#9CA3AF]">
                    Pulsa &ldquo;Guardar en Mi Vault&rdquo; en cualquier manga o tomo para
                    organizarlo aquí por series.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {seriesGroups.map((group) => {
                    if (group.items.length === 1) {
                      return renderVolumeRow(group.items[0], false);
                    }

                    const isOpen = !!openFolders[group.seriesKey];
                    const leadEntry = group.items[0];
                    const volumePreview = group.items
                      .slice(0, 4)
                      .map((it) => `#${it.volumeNumber ?? 1}`)
                      .join(', ');
                    const extraCount =
                      group.items.length > 4 ? ` +${group.items.length - 4}` : '';

                    return (
                      <div
                        key={`folder-${group.seriesKey}`}
                        className="overflow-hidden rounded-xl border border-violet-400/25 bg-white/[0.04] backdrop-blur-md"
                      >
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() =>
                            setOpenFolders((prev) => ({
                              ...prev,
                              [group.seriesKey]: !isOpen,
                            }))
                          }
                          className="flex w-full items-center justify-between gap-3 p-3 text-left transition-colors hover:bg-white/[0.04]"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded-lg border border-violet-400/30 bg-[#141426]">
                              <ImageWithFallback
                                src={leadEntry.coverSrc}
                                fallbackUrls={leadEntry.fallbackUrls}
                                alt={group.seriesName}
                                title={group.seriesName}
                                loading="eager"
                                minWidth={50}
                                minHeight={50}
                                compact
                              />
                              <span className="absolute right-0.5 bottom-0.5 flex h-5 w-5 items-center justify-center rounded-md bg-violet-600/95 text-white shadow">
                                {isOpen ? (
                                  <FolderOpen className="h-3 w-3" aria-hidden="true" />
                                ) : (
                                  <Folder className="h-3 w-3" aria-hidden="true" />
                                )}
                              </span>
                            </div>

                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="truncate text-sm font-bold text-white">
                                  {group.seriesName}
                                </p>
                                <span className="shrink-0 rounded-full border border-violet-400/35 bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold text-violet-200">
                                  {group.items.length} tomos
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-xs text-[#9CA3AF]">
                                Tomos guardados: {volumePreview}
                                {extraCount}
                              </p>
                            </div>
                          </div>

                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-violet-300">
                            {isOpen ? (
                              <ChevronDown className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="h-4 w-4" aria-hidden="true" />
                            )}
                          </span>
                        </button>

                        {isOpen && (
                          <div className="space-y-2 border-t border-white/10 bg-black/20 p-2.5">
                            {group.items.map((entry) => renderVolumeRow(entry, true))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {stockAlerts.length > 0 && (
                <div className="mt-5 border-t border-white/10 pt-4">
                  <div className="mb-2.5 flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-200">
                      <BellRing className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                      <span>Alertas de stock activas</span>
                    </h3>
                    <span className="font-mono-nums text-[11px] text-violet-300">
                      {stockAlerts.length}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {stockAlerts.map((alert) => {
                      const alertIsLocal = Boolean(
                        alert._localFallback || stockAlertSyncIssue || user?.isDemo
                      );
                      return (
                        <div
                          key={`${alert.manga_id}-${alert.region}-${alert.email}`}
                          className="flex items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-white">
                              {alert.manga_title} · {alert.volume_label}
                            </p>
                            <p className="truncate text-[11px] text-[#9CA3AF]">{alert.email}</p>
                            {!user?.isDemo && (
                              <span
                                className={`mt-1 inline-flex items-center gap-1 text-[10px] font-medium ${
                                  alertIsLocal ? 'text-amber-300' : 'text-emerald-300/90'
                                }`}
                              >
                                {alertIsLocal ? (
                                  <>
                                    <CloudOff className="h-3 w-3" aria-hidden="true" />
                                    <span>Solo local</span>
                                  </>
                                ) : (
                                  <>
                                    <Cloud className="h-3 w-3" aria-hidden="true" />
                                    <span>En Supabase</span>
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                          {onRemoveStockAlert && (
                            <button
                              type="button"
                              onClick={() => void onRemoveStockAlert(alert)}
                              aria-label={`Cancelar alerta de ${alert.manga_title}`}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-gray-400 transition-colors hover:border-rose-400/40 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Pie del cajón */}
            <div className="flex items-center justify-between gap-2 border-t border-white/10 px-5 py-3.5 text-[11px] text-[#9CA3AF]">
              <span>
                {user?.isDemo
                  ? 'Modo demostración local activo (guardado en este navegador).'
                  : activeIssue
                    ? 'Respaldo local activo (pendiente de sincronizar con Supabase).'
                    : 'Sincronizado en la nube con Supabase.'}
              </span>
              {savedRecords.length > 0 && (
                <span className="font-mono-nums shrink-0 text-[11px] text-violet-300">
                  {savedRecords.length} {savedRecords.length === 1 ? 'tomo' : 'tomos'}
                </span>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
