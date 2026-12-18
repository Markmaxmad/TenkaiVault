import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  BellRing,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Folder,
  FolderOpen,
  Loader2,
  LogOut,
  RefreshCw,
  Trash2,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { MANGAS, REGIONS, getBestOffer } from '../data/mangas.js';
import { CatalogMangaItem, MANGA_CATALOG } from '../data/mangaCatalog';
import { getEditorialReferenceSummary } from '../data/editorialBaselinePrices';
import {
  findSpecialCatalogEntry,
  getSpecialCheapestStore,
  SPECIAL_STORE_META,
} from '../data/specialCatalog';
import { formatCurrencyPrice, PriceCurrency } from '../services/priceService';
import { VAULT_SETUP_SQL } from '../lib/supabase.js';
import { getVaultRetentionInfo, VAULT_RENEW_WARNING_DAYS, VAULT_RETENTION_DAYS } from '../lib/vaultRetention';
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
  liveCovers: Record<number, string>;
  liveCatalogCovers?: Record<number, string>;
  region: RegionCode;
  onSelectManga: (manga: MangaItem) => void;
  onSelectCatalogManga?: (item: CatalogMangaItem, volumeNumber?: number) => void;
  onSearchSavedTitle: (title: string) => void;
  onExploreCatalog?: () => void;
  onRemoveSaved: (mangaId: string) => void;
  onRenewSaved?: (mangaId: string) => Promise<void> | void;
  onRemoveStockAlert?: (alert: StockAlertRecord) => Promise<void> | void;
  syncIssue?: VaultSyncIssue | null;
  expiredNoticeCount?: number;
  expiredNoticeTitles?: string[];
  onDismissExpiredNotice?: () => void;
}

interface VaultPriceEstimate {
  amount: number;
  currency: PriceCurrency;
  store: string;
  isVerified: boolean;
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
  priceEstimate: VaultPriceEstimate | null;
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
  liveCovers,
  liveCatalogCovers = {},
  region,
  onSelectManga,
  onSelectCatalogManga,
  onSearchSavedTitle,
  onExploreCatalog,
  onRemoveSaved,
  onRenewSaved,
  onRemoveStockAlert,
  syncIssue = null,
  expiredNoticeCount = 0,
  expiredNoticeTitles = [],
  onDismissExpiredNotice,
}: VaultDrawerProps) {
  useLockBodyScroll(open);
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({});
  const [renewingIds, setRenewingIds] = useState<Record<string, boolean>>({});
  const [copiedSql, setCopiedSql] = useState(false);

  const expiringCount = useMemo(() => {
    let count = 0;
    for (const record of savedRecords) {
      if (getVaultRetentionInfo(record).needsRenewal) {
        count += 1;
      }
    }
    return count;
  }, [savedRecords]);

  const handleRenewClick = async (mangaId: string) => {
    if (!onRenewSaved || renewingIds[mangaId]) return;
    setRenewingIds((prev) => ({ ...prev, [mangaId]: true }));
    try {
      await onRenewSaved(mangaId);
    } finally {
      setRenewingIds((prev) => {
        const next = { ...prev };
        delete next[mangaId];
        return next;
      });
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(VAULT_SETUP_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2600);
    } catch {
      setCopiedSql(false);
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
      const regionCurrency: PriceCurrency =
        region === 'ES' ? 'EUR' : region === 'MX' ? 'MXN' : 'USD';

      let priceEstimate: VaultPriceEstimate | null = null;
      if (best && typeof best.price === 'number' && best.price > 0) {
        priceEstimate = {
          amount: best.price,
          currency: regionCurrency,
          store: best.store,
          isVerified: true,
        };
      } else if (catalog50Match) {
        const cleanCatTitle = catalog50Match.title.replace(/\s*\([^)]*\)/g, '').trim();
        const specialEntry =
          region === 'MX'
            ? findSpecialCatalogEntry({
                catalogId: catalog50Match.id,
                title: cleanCatTitle,
                volumeNumber: volumeNumber ?? 1,
              })
            : null;
        const cheapestSpecial = specialEntry
          ? getSpecialCheapestStore(specialEntry.tiendas)
          : null;

        if (specialEntry && cheapestSpecial) {
          priceEstimate = {
            amount: specialEntry.tiendas[cheapestSpecial].precio,
            currency: 'MXN',
            store: SPECIAL_STORE_META[cheapestSpecial].label,
            isVerified: true,
          };
        } else {
          const ref = getEditorialReferenceSummary({
            catalogId: catalog50Match.id,
            seriesTitle: cleanCatTitle,
            editorial: catalog50Match.editorial,
            volumeNumber: volumeNumber ?? 1,
            region,
          });
          if (ref.price > 0) {
            priceEstimate = {
              amount: ref.price,
              currency: ref.currency,
              store: ref.storeName,
              isVerified: false,
            };
          }
        }
      } else if (fallbackSeriesMangaMatch) {
        const fallbackBest = getBestOffer(fallbackSeriesMangaMatch, region).bestOffer;
        if (fallbackBest && typeof fallbackBest.price === 'number' && fallbackBest.price > 0) {
          priceEstimate = {
            amount: fallbackBest.price,
            currency: regionCurrency,
            store: fallbackBest.store,
            isVerified: true,
          };
        }
      }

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
        priceEstimate,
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

  const vaultSummary = useMemo(() => {
    const totalsByCurrency = new Map<PriceCurrency, number>();
    let pricedCount = 0;
    let verifiedCount = 0;
    let referenceCount = 0;

    for (const group of seriesGroups) {
      for (const entry of group.items) {
        const est = entry.priceEstimate;
        if (!est) continue;
        pricedCount += 1;
        if (est.isVerified) verifiedCount += 1;
        else referenceCount += 1;

        totalsByCurrency.set(
          est.currency,
          (totalsByCurrency.get(est.currency) || 0) + est.amount
        );
      }
    }

    return {
      totals: Array.from(totalsByCurrency.entries()),
      pricedCount,
      verifiedCount,
      referenceCount,
      missingCount: Math.max(0, savedRecords.length - pricedCount),
    };
  }, [seriesGroups, savedRecords.length]);

  const handleOpenEntry = (entry: NormalizedVaultEntry) => {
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
    const est = entry.priceEstimate;
    const subtitle = est
      ? `${est.isVerified ? '' : 'Ref. '}${formatCurrencyPrice(est.amount, est.currency)} · ${est.store}`
      : entry.catalog50Match
        ? `${entry.catalog50Match.category} · ${entry.catalog50Match.creator}`
        : `Guardado en ${REGIONS[entry.record.region as RegionCode]?.label || region}`;

    const actionLabel =
      entry.catalog50Match || entry.fallbackSeriesMangaMatch
        ? 'Ver tomo y tiendas'
        : 'Buscar ediciones y tiendas';

    const retention = getVaultRetentionInfo(entry.record);
    const isRenewing = Boolean(renewingIds[entry.record.manga_id]);

    return (
      <motion.div
        key={entry.record.id || entry.record.manga_id}
        layout
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, x: 32 }}
        className={`rounded-xl border p-3 transition-colors ${
          retention.needsRenewal
            ? 'border-amber-400/45 bg-amber-500/[0.06] hover:border-amber-400/65'
            : nested
              ? 'border-white/10 bg-[#141426]/85 hover:border-violet-400/35'
              : 'border-white/10 bg-white/5 backdrop-blur-md hover:border-violet-400/35'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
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
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-white">{entry.displayTitle}</p>
              <div className="mt-0.5 flex items-center gap-1.5">
                {est && (
                  <span
                    aria-hidden="true"
                    title={est.isVerified ? 'Precio verificado' : 'Precio de referencia PVP'}
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      est.isVerified ? 'bg-emerald-400' : 'bg-violet-400'
                    }`}
                  />
                )}
                <p
                  className={`truncate text-xs ${
                    est?.isVerified
                      ? 'font-mono-nums font-semibold text-emerald-300'
                      : est
                        ? 'font-mono-nums text-violet-200'
                        : 'text-[#9CA3AF]'
                  }`}
                >
                  {subtitle}
                </p>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px]">
                {est && (
                  <span
                    className={`text-[10px] font-semibold uppercase tracking-wide ${
                      est.isVerified ? 'text-emerald-300/90' : 'text-violet-300/85'
                    }`}
                  >
                    {est.isVerified ? 'Verificado' : 'Ref. PVP'}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-violet-300">
                  {actionLabel} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </span>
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
        </div>

        {/* Contador de retención de 30 días */}
        <div className="mt-2.5 border-t border-white/10 pt-2">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span
              className={`inline-flex items-center gap-1.5 font-semibold ${
                retention.needsRenewal ? 'text-amber-300' : 'text-gray-300'
              }`}
            >
              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="font-mono-nums">{retention.label}</span>
              <span className="font-normal text-[#9CA3AF]">
                {retention.needsRenewal ? '· ¡Aprovecha antes de que expire!' : 'para decidir tu compra'}
              </span>
            </span>
            <span className="font-mono-nums shrink-0 text-[10px] text-[#9CA3AF]">
              /{VAULT_RETENTION_DAYS}d
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                retention.needsRenewal
                  ? 'bg-gradient-to-r from-amber-500 to-orange-400'
                  : 'bg-gradient-to-r from-[#7C3AED] to-violet-400'
              }`}
              style={{ width: `${retention.progressPercent}%` }}
            />
          </div>
        </div>

        {/* Aviso y decisión cuando faltan 5 días o menos */}
        {retention.needsRenewal && (
          <div className="mt-2.5 rounded-lg border border-amber-400/35 bg-amber-500/10 p-2.5">
            <p className="text-[11px] font-medium leading-snug text-amber-100">
              Se eliminará automáticamente pronto. ¿Renovar por {VAULT_RETENTION_DAYS} días o
              eliminar de Mi Vault?
            </p>
            <div className="mt-2 flex items-center gap-2">
              {onRenewSaved && (
                <button
                  type="button"
                  disabled={isRenewing}
                  onClick={() => void handleRenewClick(entry.record.manga_id)}
                  className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-300/45 bg-amber-400/20 px-2.5 text-[11px] font-bold text-amber-100 transition-colors hover:bg-amber-400/35 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isRenewing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{isRenewing ? 'Renovando...' : `Renovar ${VAULT_RETENTION_DAYS} días`}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onRemoveSaved(entry.record.manga_id)}
                className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 text-[11px] font-semibold text-rose-200 transition-colors hover:bg-rose-500/25"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                <span>Eliminar</span>
              </button>
            </div>
          </div>
        )}
      </motion.div>
    );
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-x-0 bottom-0 top-7 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-x-0 bottom-0 top-7 bg-black/70 backdrop-blur-sm"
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
                  src="/assets/aistudio/logo_tenkai_vault_png_7c621237.png"
                  alt="Tenkai Vault"
                  className="h-8 w-auto bg-transparent object-contain"
                />
                <div>
                  <h2 className="font-display text-xl font-extrabold uppercase tracking-wide text-white">
                    Mi Vault
                  </h2>
                  <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                    {savedRecords.length === 0
                      ? 'Tu colección personal'
                      : `${savedRecords.length} ${
                          savedRecords.length === 1 ? 'tomo guardado' : 'tomos guardados'
                        }`}
                  </p>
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
              {/* Alertas de sincronización / expiración / renovación */}
              <div className="space-y-2.5">
                {syncIssue && !user?.isDemo && (
                  <div className="rounded-xl border border-amber-400/45 bg-[#221A0E]/90 p-3.5 text-amber-100">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-amber-200">
                          Sincronización en la nube pendiente
                        </p>
                        <p className="mt-1 text-[11px] leading-relaxed text-amber-100/90">
                          {syncIssue.message}
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleCopySql()}
                          className="mt-2.5 inline-flex h-7 items-center gap-1.5 rounded-lg border border-amber-300/45 bg-amber-400/20 px-2.5 text-[11px] font-bold text-amber-100 transition-colors hover:bg-amber-400/35"
                        >
                          {copiedSql ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                              <span>SQL copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Copiar SQL de saved_mangas</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {expiredNoticeCount > 0 && (
                  <div className="flex items-start justify-between gap-2.5 rounded-xl border border-violet-400/35 bg-violet-500/10 p-3 text-violet-100">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white">
                        {expiredNoticeCount === 1
                          ? '1 manga venció tras 30 días y se eliminó automáticamente.'
                          : `${expiredNoticeCount} mangas vencieron tras 30 días y se eliminaron automáticamente.`}
                      </p>
                      {expiredNoticeTitles.length > 0 && (
                        <p className="mt-0.5 truncate text-[11px] text-violet-200/85">
                          {expiredNoticeTitles.slice(0, 3).join(', ')}
                          {expiredNoticeTitles.length > 3
                            ? ` +${expiredNoticeTitles.length - 3}`
                            : ''}
                        </p>
                      )}
                    </div>
                    {onDismissExpiredNotice && (
                      <button
                        type="button"
                        onClick={onDismissExpiredNotice}
                        aria-label="Cerrar aviso de limpieza"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-violet-200/80 hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}

                {expiringCount > 0 && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/45 bg-amber-500/12 p-3 text-amber-100">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                    <p className="text-[11px] leading-snug">
                      <strong className="font-bold text-amber-200">
                        {expiringCount === 1
                          ? '1 manga por vencer'
                          : `${expiringCount} mangas por vencer`}
                      </strong>{' '}
                      (quedan {VAULT_RENEW_WARNING_DAYS} días o menos). Decide abajo si deseas
                      renovar el guardado por {VAULT_RETENTION_DAYS} días más o eliminarlo.
                    </p>
                  </div>
                )}
              </div>

              {(syncIssue && !user?.isDemo) || expiredNoticeCount > 0 || expiringCount > 0 ? (
                <div className="h-3" />
              ) : null}

              {savedRecords.length === 0 ? (
                <div className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] px-6 py-10 text-center">
                  <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl border border-violet-400/35 bg-[#7C3AED]/15 shadow-[0_0_24px_rgba(124,58,237,0.22)]">
                    <Bookmark className="h-6 w-6 text-violet-300" aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-bold text-white">Tu bóveda está vacía</h3>
                  <p className="mt-1.5 max-w-[260px] text-xs leading-relaxed text-[#9CA3AF]">
                    Guarda tus mangas favoritos para comparar precios, ver tu presupuesto estimado y conservarlos durante {VAULT_RETENTION_DAYS} días.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (onExploreCatalog) onExploreCatalog();
                      else onClose();
                    }}
                    className="mt-5 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#7C3AED] px-5 text-xs font-bold text-white shadow-[0_0_18px_rgba(124,58,237,0.38)] transition-colors hover:bg-[#6D28D9]"
                  >
                    <span>Explorar catálogo</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Resumen de presupuesto estimado */}
                  {vaultSummary.pricedCount > 0 && (
                    <div className="rounded-xl border border-violet-400/25 bg-gradient-to-br from-[#7C3AED]/15 via-[#141428] to-[#0E1A18]/90 p-3.5">
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-200">
                          <Wallet className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
                          <span>Presupuesto estimado</span>
                        </p>
                        <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          {vaultSummary.totals.map(([currency, amount]) => (
                            <span
                              key={currency}
                              className="font-mono-nums text-lg font-extrabold tracking-tight text-white"
                            >
                              {formatCurrencyPrice(amount, currency)}
                            </span>
                          ))}
                          <span className="text-[11px] text-[#9CA3AF]">
                            ({vaultSummary.pricedCount}{' '}
                            {vaultSummary.pricedCount === 1 ? 'tomo' : 'tomos'})
                          </span>
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/10 pt-2 text-[10.5px] text-gray-300">
                        {vaultSummary.verifiedCount > 0 && (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                            <span>
                              {vaultSummary.verifiedCount}{' '}
                              {vaultSummary.verifiedCount === 1 ? 'verificado' : 'verificados'}
                            </span>
                          </span>
                        )}
                        {vaultSummary.referenceCount > 0 && (
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-1.5 w-1.5 rounded-full bg-violet-400" aria-hidden="true" />
                            <span>
                              {vaultSummary.referenceCount} ref. PVP
                            </span>
                          </span>
                        )}
                        {vaultSummary.missingCount > 0 && (
                          <span className="text-[#9CA3AF]">
                            · {vaultSummary.missingCount} sin precio
                          </span>
                        )}
                      </div>
                    </div>
                  )}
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

                    const retentions = group.items.map((it) => getVaultRetentionInfo(it.record));
                    const expiringInFolder = retentions.filter((r) => r.needsRenewal).length;
                    const earliestRetention = retentions.reduce((min, cur) =>
                      cur.msRemaining < min.msRemaining ? cur : min
                    );

                    return (
                      <div
                        key={`folder-${group.seriesKey}`}
                        className={`overflow-hidden rounded-xl border backdrop-blur-md ${
                          expiringInFolder > 0
                            ? 'border-amber-400/40 bg-amber-500/[0.04]'
                            : 'border-violet-400/25 bg-white/[0.04]'
                        }`}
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
                              <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                                <Clock
                                  className={`h-3 w-3 shrink-0 ${
                                    expiringInFolder > 0 ? 'text-amber-300' : 'text-violet-300'
                                  }`}
                                  aria-hidden="true"
                                />
                                {expiringInFolder > 0 ? (
                                  <span className="font-semibold text-amber-300">
                                    {expiringInFolder} por vencer · {earliestRetention.label}
                                  </span>
                                ) : (
                                  <span className="font-mono-nums text-gray-300">
                                    {earliestRetention.label}
                                  </span>
                                )}
                              </div>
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
                    {stockAlerts.map((alert) => (
                      <div
                        key={`${alert.manga_id}-${alert.region}-${alert.email}`}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">
                            {alert.manga_title} · {alert.volume_label}
                          </p>
                          <p className="truncate text-[11px] text-[#9CA3AF]">{alert.email}</p>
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
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Pie del cajón */}
            <div className="flex items-center justify-between gap-2 border-t border-white/10 px-5 py-3.5 text-[11px] text-[#9CA3AF]">
              <span>
                {user?.isDemo
                  ? `Guardado por ${VAULT_RETENTION_DAYS} días · modo demo local.`
                  : `Guardado por ${VAULT_RETENTION_DAYS} días · aviso ${VAULT_RENEW_WARNING_DAYS} días antes.`}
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
