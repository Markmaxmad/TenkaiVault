import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Store,
  Tablet,
} from 'lucide-react';
import { REGIONS } from '../data/mangas.js';
import {
  buildStoreSearchUrl,
  findStoreDefinition,
  getOtherRegionStores,
  getStoresForRegion,
  resolveFallbackStoreMetadata,
  StoreDefinition,
  StoreMedium,
} from '../data/stores';
import { applyAffiliateParams } from '../lib/affiliate';
import { formatCurrencyPrice, MangaPriceRecord } from '../services/priceService';
import { RegionCode, StoreOffer } from '../types/manga';
import { StoreLogo } from './StoreLogo';

const REGION_MAP = REGIONS as Record<
  RegionCode,
  { code: RegionCode; label: string; currency: string; flag: string }
>;

const MEDIUM_STORAGE_KEY = 'tenkai_medium_pref_v1';

function readSavedMedium(): StoreMedium {
  try {
    const val = localStorage.getItem(MEDIUM_STORAGE_KEY);
    if (val === 'digital' || val === 'physical') return val;
  } catch {
    // Ignorar errores de acceso a almacenamiento
  }
  return 'physical';
}

function saveMediumPreference(medium: StoreMedium): void {
  try {
    localStorage.setItem(MEDIUM_STORAGE_KEY, medium);
  } catch {
    // Ignorar errores de almacenamiento
  }
}

function calculateDaysSince(isoOrDate: string | null | undefined): number | null {
  if (!isoOrDate) return null;
  const parsed = Date.parse(isoOrDate);
  if (!Number.isFinite(parsed)) return null;
  const diffMs = Math.max(0, Date.now() - parsed);
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function formatDaysAgoLabel(daysAgo: number | null): string {
  if (daysAgo === null) return 'verificado recientemente';
  if (daysAgo === 0) return 'verificado hace 0 días';
  if (daysAgo === 1) return 'verificado hace 1 día';
  return `verificado hace ${daysAgo} días`;
}

function getRegionFlagLabel(regionCode: RegionCode): string {
  const cfg = REGION_MAP[regionCode];
  if (cfg) return `${cfg.flag} ${cfg.label}`;
  return '🌎 Internacional';
}

export interface NormalizedStoreRowData {
  id: string;
  store: StoreDefinition;
  region: RegionCode;
  regionLabel: string;
  medium: StoreMedium;
  verifiedPrice: number | null;
  previousPrice: number | null;
  currency: string;
  shippingCost: number | null;
  inStock: boolean | null;
  verifiedAt: string | null;
  daysAgo: number | null;
  isRecent: boolean;
  totalPrice: number | null;
  url: string;
  isAffiliate: boolean;
  isBestPrice: boolean;
  priorityOrder: number;
}

interface CurrencyOfferGroup {
  currency: string;
  regionLabel?: string;
  rows: NormalizedStoreRowData[];
}

interface StoreOfferRowProps {
  row: NormalizedStoreRowData;
  itemLabel: string;
  onTrackOfferClick?: (mangaTitle: string, store: string) => void;
}

export function StoreOfferRow({
  row,
  itemLabel,
  onTrackOfferClick,
}: StoreOfferRowProps) {
  const hasPrice = row.verifiedPrice !== null && row.verifiedPrice > 0;
  const isStale = row.daysAgo !== null && row.daysAgo > 7;
  const mediumLabel = row.medium === 'digital' ? 'Digital' : 'Físico';

  const shippingLabel = useMemo(() => {
    if (!hasPrice || row.shippingCost === null) return null;
    if (row.shippingCost === 0) return 'Envío gratis';
    return `Envío: ${formatCurrencyPrice(row.shippingCost, row.currency)}`;
  }, [hasPrice, row.shippingCost, row.currency]);

  return (
    <li
      className={`flex flex-col gap-3.5 px-4 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
        row.isBestPrice
          ? 'bg-gradient-to-r from-[#7C3AED]/15 via-[#15182C] to-emerald-500/[0.08] ring-1 ring-inset ring-emerald-400/40'
          : 'hover:bg-white/[0.025]'
      }`}
    >
      {/* Bloque izquierdo: Logo 40x40 + Nombre + País/Región + Etiqueta Físico/Digital */}
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <StoreLogo store={row.store} className="mt-0.5" />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-white">{row.store.name}</span>

            <span className="rounded-md border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[11px] font-medium text-gray-200">
              {row.regionLabel}
            </span>

            <span
              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                row.medium === 'digital'
                  ? 'border-sky-400/35 bg-sky-500/15 text-sky-200'
                  : 'border-violet-400/35 bg-[#7C3AED]/15 text-violet-200'
              }`}
            >
              {mediumLabel}
            </span>

            {row.isBestPrice && (
              <span className="rounded-md border border-emerald-400/60 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-extrabold text-emerald-200">
                Mejor precio
              </span>
            )}
          </div>

          {/* Precio / Antigüedad / Envío / Stock */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-gray-300">
            {hasPrice && row.verifiedPrice !== null ? (
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {row.previousPrice !== null && row.previousPrice > row.verifiedPrice && (
                  <span className="font-mono-nums text-xs text-gray-400 line-through">
                    {formatCurrencyPrice(row.previousPrice, row.currency)}
                  </span>
                )}
                <strong className="font-mono-nums text-sm font-extrabold text-emerald-300">
                  {formatCurrencyPrice(row.verifiedPrice, row.currency)}
                </strong>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] ${
                    isStale ? 'text-amber-300' : 'text-[#B4B9C7]'
                  }`}
                >
                  <Clock
                    className={`h-3 w-3 shrink-0 ${
                      isStale ? 'text-amber-300' : 'text-violet-300'
                    }`}
                    aria-hidden="true"
                  />
                  <span>
                    {formatDaysAgoLabel(row.daysAgo)}
                    {isStale ? ' · puede haber cambiado' : ''}
                  </span>
                </span>
              </span>
            ) : (
              <span className="font-medium text-gray-300">Ver precio en tienda</span>
            )}

            {shippingLabel && (
              <span className="text-[11px] text-[#B4B9C7]">· {shippingLabel}</span>
            )}

            {hasPrice && row.inStock === true && (
              <span className="rounded border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                En stock
              </span>
            )}
            {hasPrice && row.inStock === false && (
              <span className="rounded border border-amber-400/35 bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-200">
                Sin existencias
              </span>
            )}
          </div>

          {row.store.trustNote && (
            <p className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug text-amber-200/95">
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300"
                aria-hidden="true"
              />
              <span>{row.store.trustNote}</span>
            </p>
          )}
        </div>
      </div>

      {/* Botón "Ir a la tienda" */}
      <div className="shrink-0 sm:pl-2">
        <a
          href={row.url}
          target="_blank"
          rel="nofollow sponsored noopener noreferrer"
          aria-label={`Ir a la tienda ${row.store.name} para ${itemLabel}`}
          onClick={() => onTrackOfferClick?.(itemLabel, row.store.name)}
          className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0B14] ${
            row.isBestPrice
              ? 'bg-[#7C3AED] text-white shadow-[0_0_16px_rgba(124,58,237,0.45)] hover:bg-[#6D28D9]'
              : hasPrice
                ? 'border border-violet-400/50 bg-[#7C3AED]/25 text-white hover:bg-[#7C3AED]/40'
                : 'border border-white/20 bg-white/[0.06] text-white hover:border-violet-400/60 hover:bg-[#7C3AED]/25'
          }`}
        >
          <span>Ir a la tienda</span>
          <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </a>
      </div>
    </li>
  );
}

function groupAndSortRowsByRegionAndCurrency(
  rows: NormalizedStoreRowData[],
  preferredCurrency: string,
  includeRegionInGroup = false
): {
  currencyGroups: CurrencyOfferGroup[];
  unverifiedRows: NormalizedStoreRowData[];
} {
  const verifiedRows = rows.filter((r) => r.verifiedPrice !== null && r.verifiedPrice > 0);
  const unverifiedRows = rows
    .filter((r) => r.verifiedPrice === null || r.verifiedPrice <= 0)
    .sort((a, b) => a.priorityOrder - b.priorityOrder);

  const grouped = new Map<string, CurrencyOfferGroup>();
  for (const row of verifiedRows) {
    const key = includeRegionInGroup ? `${row.region}::${row.currency}` : row.currency;
    const existing = grouped.get(key);
    if (existing) {
      existing.rows.push(row);
    } else {
      grouped.set(key, {
        currency: row.currency,
        regionLabel: includeRegionInGroup ? row.regionLabel : undefined,
        rows: [row],
      });
    }
  }

  const currencyGroups = Array.from(grouped.values()).map((group) => {
    const recent = group.rows.filter((r) => r.isRecent);
    const stale = group.rows.filter((r) => !r.isRecent);
    const comparableRecent = recent.filter((r) => r.inStock !== false);

    if (group.rows.length >= 2) {
      recent.sort((a, b) => {
        if ((a.inStock === false) !== (b.inStock === false)) {
          return a.inStock === false ? 1 : -1;
        }
        const totalDiff = (a.totalPrice ?? 0) - (b.totalPrice ?? 0);
        if (totalDiff !== 0) return totalDiff;
        return a.priorityOrder - b.priorityOrder;
      });
      stale.sort((a, b) => {
        const totalDiff = (a.totalPrice ?? 0) - (b.totalPrice ?? 0);
        if (totalDiff !== 0) return totalDiff;
        return a.priorityOrder - b.priorityOrder;
      });
    } else {
      recent.sort((a, b) => a.priorityOrder - b.priorityOrder);
      stale.sort((a, b) => a.priorityOrder - b.priorityOrder);
    }

    // Marcar "Mejor precio" únicamente si existen >= 2 ofertas recientes (<= 7 días) y comparables
    if (comparableRecent.length >= 2) {
      const sortedComparable = [...comparableRecent].sort((a, b) => {
        const diff = (a.totalPrice ?? 0) - (b.totalPrice ?? 0);
        if (diff !== 0) return diff;
        return a.priorityOrder - b.priorityOrder;
      });
      if (sortedComparable[0]) {
        sortedComparable[0].isBestPrice = true;
      }
    }

    return {
      ...group,
      rows: [...recent, ...stale],
    };
  });

  currencyGroups.sort((a, b) => {
    if (a.currency === preferredCurrency && b.currency !== preferredCurrency) return -1;
    if (b.currency === preferredCurrency && a.currency !== preferredCurrency) return 1;
    if (b.rows.length !== a.rows.length) return b.rows.length - a.rows.length;
    return a.currency.localeCompare(b.currency);
  });

  return { currencyGroups, unverifiedRows };
}

interface StoreOfferListProps {
  title: string;
  volumeNumber?: number | null;
  isbn?: string | null;
  region: RegionCode;
  curatedOffers?: StoreOffer[];
  livePrices?: MangaPriceRecord[];
  liveLoading?: boolean;
  isEmptyCatalogFallback?: boolean;
  medium?: StoreMedium;
  onMediumChange?: (medium: StoreMedium) => void;
  onTrackOfferClick?: (mangaTitle: string, store: string) => void;
}

export function StoreOfferList({
  title,
  volumeNumber = null,
  isbn = null,
  region,
  livePrices = [],
  liveLoading = false,
  medium: controlledMedium,
  onMediumChange,
  onTrackOfferClick,
}: StoreOfferListProps) {
  const [internalMedium, setInternalMedium] = useState<StoreMedium>(() => readSavedMedium());
  const activeMedium = controlledMedium ?? internalMedium;
  const [otherRegionsOpen, setOtherRegionsOpen] = useState(false);

  const handleSelectMedium = (next: StoreMedium) => {
    setInternalMedium(next);
    saveMediumPreference(next);
    onMediumChange?.(next);
  };

  const regionCfg = REGION_MAP[region];
  const itemLabel =
    volumeNumber !== null && volumeNumber >= 0
      ? `${title} (Tomo #${volumeNumber})`
      : title;

  const {
    primaryCurrencyGroups,
    primaryUnverifiedRows,
    otherCurrencyGroups,
    otherUnverifiedRows,
    hasAnyVerifiedPrimary,
    hasAffiliateLinks,
    totalOtherCount,
  } = useMemo(() => {
    const regionStores = getStoresForRegion(region, activeMedium);
    const otherStores = getOtherRegionStores(region, activeMedium);
    const primaryPlaceholderMap = new Map<string, NormalizedStoreRowData>();
    const otherPlaceholderMap = new Map<string, NormalizedStoreRowData>();

    // 1. Sembrar tiendas base de la región elegida (sin precios inventados)
    for (const store of regionStores) {
      const searchUrlResult = buildStoreSearchUrl({
        storeIdOrName: store.id,
        title,
        volumeNumber,
        isbn,
        region,
      });
      primaryPlaceholderMap.set(store.id, {
        id: store.id,
        store,
        region,
        regionLabel: getRegionFlagLabel(region),
        medium: activeMedium,
        verifiedPrice: null,
        previousPrice: null,
        currency: regionCfg.currency,
        shippingCost: null,
        inStock: null,
        verifiedAt: null,
        daysAgo: null,
        isRecent: false,
        totalPrice: null,
        url: searchUrlResult.url,
        isAffiliate: searchUrlResult.isAffiliate,
        isBestPrice: false,
        priorityOrder: store.regionPriority[region] ?? 99,
      });
    }

    // 2. Sembrar tiendas de otras regiones
    for (const store of otherStores) {
      const targetRegion: RegionCode = store.regions[0] || 'ES';
      const searchUrlResult = buildStoreSearchUrl({
        storeIdOrName: store.id,
        title,
        volumeNumber,
        isbn,
        region: targetRegion,
      });
      otherPlaceholderMap.set(store.id, {
        id: `${store.id}::${targetRegion}`,
        store,
        region: targetRegion,
        regionLabel: getRegionFlagLabel(targetRegion),
        medium: activeMedium,
        verifiedPrice: null,
        previousPrice: null,
        currency: REGION_MAP[targetRegion]?.currency || regionCfg.currency,
        shippingCost: null,
        inStock: null,
        verifiedAt: null,
        daysAgo: null,
        isRecent: false,
        totalPrice: null,
        url: searchUrlResult.url,
        isAffiliate: searchUrlResult.isAffiliate,
        isBestPrice: false,
        priorityOrder: 50,
      });
    }

    const primaryVerifiedRows: NormalizedStoreRowData[] = [];
    const otherVerifiedRows: NormalizedStoreRowData[] = [];
    const pricedPrimaryStoreIds = new Set<string>();
    const pricedOtherStoreIds = new Set<string>();

    // 3. Aplicar precios reales guardados en Supabase (`manga_prices`)
    for (const live of livePrices) {
      if (live.medium !== activeMedium) continue;
      if (typeof live.price !== 'number' || live.price <= 0) continue;

      const offerRegion: RegionCode = live.region || region;
      const matchedDef =
        findStoreDefinition(live.store_id || live.store_name, offerRegion) ||
        resolveFallbackStoreMetadata(live.store_name || live.store_id);

      const daysAgo = calculateDaysSince(live.verified_at);
      const isRecent = daysAgo === null || daysAgo <= 7;
      const currency = (live.currency || REGION_MAP[offerRegion]?.currency || regionCfg.currency).toUpperCase();
      const shippingCost =
        typeof live.shipping_cost === 'number' && Number.isFinite(live.shipping_cost)
          ? live.shipping_cost
          : null;
      const totalPrice = live.price + (shippingCost ?? 0);

      const resolvedLink = live.product_url
        ? applyAffiliateParams(live.product_url, matchedDef.id)
        : buildStoreSearchUrl({
            storeIdOrName: matchedDef.id,
            title,
            volumeNumber,
            isbn,
            region: offerRegion,
          });

      const finalUrl =
        resolvedLink.url ||
        buildStoreSearchUrl({
          storeIdOrName: matchedDef.id,
          title,
          volumeNumber,
          isbn,
          region: offerRegion,
        }).url;

      const row: NormalizedStoreRowData = {
        id: live.id || `${matchedDef.id}::${offerRegion}::${currency}`,
        store: matchedDef,
        region: offerRegion,
        regionLabel: getRegionFlagLabel(offerRegion),
        medium: activeMedium,
        verifiedPrice: live.price,
        previousPrice:
          live.previous_price !== null && live.previous_price > live.price
            ? live.previous_price
            : null,
        currency,
        shippingCost,
        inStock: typeof live.in_stock === 'boolean' ? live.in_stock : null,
        verifiedAt: live.verified_at,
        daysAgo,
        isRecent,
        totalPrice,
        url: finalUrl,
        isAffiliate: resolvedLink.isAffiliate,
        isBestPrice: false,
        priorityOrder: matchedDef.regionPriority[offerRegion] ?? 99,
      };

      if (offerRegion === region) {
        primaryVerifiedRows.push(row);
        pricedPrimaryStoreIds.add(matchedDef.id);
      } else {
        otherVerifiedRows.push(row);
        pricedOtherStoreIds.add(matchedDef.id);
      }
    }

    const remainingPrimaryPlaceholders = Array.from(primaryPlaceholderMap.values()).filter(
      (p) => !pricedPrimaryStoreIds.has(p.store.id)
    );
    const remainingOtherPlaceholders = Array.from(otherPlaceholderMap.values()).filter(
      (p) => !pricedOtherStoreIds.has(p.store.id)
    );

    const primaryGrouped = groupAndSortRowsByRegionAndCurrency(
      [...primaryVerifiedRows, ...remainingPrimaryPlaceholders],
      regionCfg.currency,
      false
    );

    const otherGrouped = groupAndSortRowsByRegionAndCurrency(
      [...otherVerifiedRows, ...remainingOtherPlaceholders],
      regionCfg.currency,
      true
    );

    const allRows = [
      ...primaryGrouped.currencyGroups.flatMap((g) => g.rows),
      ...primaryGrouped.unverifiedRows,
      ...otherGrouped.currencyGroups.flatMap((g) => g.rows),
      ...otherGrouped.unverifiedRows,
    ];

    return {
      primaryCurrencyGroups: primaryGrouped.currencyGroups,
      primaryUnverifiedRows: primaryGrouped.unverifiedRows,
      otherCurrencyGroups: otherGrouped.currencyGroups,
      otherUnverifiedRows: otherGrouped.unverifiedRows,
      hasAnyVerifiedPrimary: primaryVerifiedRows.length > 0,
      hasAffiliateLinks: allRows.some((r) => r.isAffiliate),
      totalOtherCount:
        otherGrouped.currencyGroups.reduce((acc, g) => acc + g.rows.length, 0) +
        otherGrouped.unverifiedRows.length,
    };
  }, [activeMedium, isbn, livePrices, region, regionCfg.currency, title, volumeNumber]);

  const showMultipleCurrencyHeaders = primaryCurrencyGroups.length >= 2;

  return (
    <div className="space-y-3">
      {/* Control segmentado Físico | Digital */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label="Formato de compra: Físico o Digital"
          className="inline-flex rounded-xl border border-white/15 bg-[#0B0B14] p-1"
        >
          <button
            type="button"
            aria-pressed={activeMedium === 'physical'}
            onClick={() => handleSelectMedium('physical')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
              activeMedium === 'physical'
                ? 'bg-[#7C3AED] text-white shadow-sm'
                : 'text-[#9CA3AF] hover:bg-white/5 hover:text-white'
            }`}
          >
            <Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Físico</span>
          </button>
          <button
            type="button"
            aria-pressed={activeMedium === 'digital'}
            onClick={() => handleSelectMedium('digital')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
              activeMedium === 'digital'
                ? 'bg-[#7C3AED] text-white shadow-sm'
                : 'text-[#9CA3AF] hover:bg-white/5 hover:text-white'
            }`}
          >
            <Tablet className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Digital</span>
          </button>
        </div>

        <span className="text-[11px] text-[#B4B9C7]">
          {activeMedium === 'digital'
            ? `${regionCfg.flag} ${regionCfg.label} · Digital`
            : `${regionCfg.flag} ${regionCfg.label}`}
        </span>
      </div>

      {/* Lista vertical semántica de tiendas de la región elegida (agrupada por moneda) */}
      <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0B0B14]/90">
        {liveLoading && !hasAnyVerifiedPrimary && (
          <div
            role="status"
            aria-label="Comprobando precios"
            className="divide-y divide-white/[0.06] border-b border-white/[0.08]"
          >
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3">
                  <div className="animate-tenkai-shimmer h-10 w-10 shrink-0 rounded-xl bg-white/[0.05]" />
                  <div className="space-y-2">
                    <div className="animate-tenkai-shimmer h-3.5 w-36 rounded bg-white/[0.07]" />
                    <div className="animate-tenkai-shimmer h-3 w-52 rounded bg-white/[0.05]" />
                  </div>
                </div>
                <div className="animate-tenkai-shimmer h-10 w-full rounded-xl bg-white/[0.06] sm:w-32" />
              </div>
            ))}
          </div>
        )}

        {showMultipleCurrencyHeaders ? (
          <div className="divide-y divide-white/[0.08]">
            {primaryCurrencyGroups.map((group) => (
              <div key={`curr-${group.currency}`}>
                <div className="border-b border-white/[0.08] bg-white/[0.03] px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                  Precios en {group.currency} ({group.rows.length})
                </div>
                <ul
                  aria-label={`Tiendas en ${group.currency} para ${itemLabel}`}
                  className="divide-y divide-white/[0.08]"
                >
                  {group.rows.map((row) => (
                    <StoreOfferRow
                      key={row.id}
                      row={row}
                      itemLabel={itemLabel}
                      onTrackOfferClick={onTrackOfferClick}
                    />
                  ))}
                </ul>
              </div>
            ))}

            {primaryUnverifiedRows.length > 0 && (
              <div>
                <div className="border-b border-white/[0.08] bg-white/[0.02] px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  Otras tiendas disponibles
                </div>
                <ul
                  aria-label={`Otras tiendas para ${itemLabel}`}
                  className="divide-y divide-white/[0.08]"
                >
                  {primaryUnverifiedRows.map((row) => (
                    <StoreOfferRow
                      key={row.id}
                      row={row}
                      itemLabel={itemLabel}
                      onTrackOfferClick={onTrackOfferClick}
                    />
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <ul
            aria-label={`Tiendas para ${itemLabel} (${
              activeMedium === 'digital' ? 'Digital' : regionCfg.label
            })`}
            className="divide-y divide-white/[0.08]"
          >
            {primaryCurrencyGroups.flatMap((g) => g.rows).map((row) => (
              <StoreOfferRow
                key={row.id}
                row={row}
                itemLabel={itemLabel}
                onTrackOfferClick={onTrackOfferClick}
              />
            ))}
            {primaryUnverifiedRows.map((row) => (
              <StoreOfferRow
                key={row.id}
                row={row}
                itemLabel={itemLabel}
                onTrackOfferClick={onTrackOfferClick}
              />
            ))}
          </ul>
        )}
      </div>

      {/* Bloque colapsable "Otras regiones" */}
      {totalOtherCount > 0 && (
        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0B0B14]/65">
          <button
            type="button"
            aria-expanded={otherRegionsOpen}
            onClick={() => setOtherRegionsOpen((prev) => !prev)}
            className="flex min-h-[44px] w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-gray-200 transition-colors hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#7C3AED]"
          >
            <span>Otras regiones ({totalOtherCount} tiendas)</span>
            {otherRegionsOpen ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
            )}
          </button>

          {otherRegionsOpen && (
            <div className="divide-y divide-white/[0.08] border-t border-white/10">
              {otherCurrencyGroups.map((group) => (
                <div key={`other-${group.regionLabel}-${group.currency}`}>
                  <div className="border-b border-white/[0.08] bg-white/[0.03] px-4 py-1.5 text-[11px] font-semibold text-violet-200">
                    {group.regionLabel} · {group.currency}
                  </div>
                  <ul
                    aria-label={`Tiendas de ${group.regionLabel} en ${group.currency}`}
                    className="divide-y divide-white/[0.08]"
                  >
                    {group.rows.map((row) => (
                      <StoreOfferRow
                        key={row.id}
                        row={row}
                        itemLabel={itemLabel}
                        onTrackOfferClick={onTrackOfferClick}
                      />
                    ))}
                  </ul>
                </div>
              ))}
              {otherUnverifiedRows.length > 0 && (
                <ul
                  aria-label={`Tiendas de otras regiones para ${itemLabel}`}
                  className="divide-y divide-white/[0.08]"
                >
                  {otherUnverifiedRows.map((row) => (
                    <StoreOfferRow
                      key={row.id}
                      row={row}
                      itemLabel={itemLabel}
                      onTrackOfferClick={onTrackOfferClick}
                    />
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* Aviso discreto de referencia y transparencia de afiliados */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9CA3AF]">
        <span>Precios de referencia actualizados</span>
        {hasAffiliateLinks && (
          <span>Enlaces de afiliado sin coste adicional para ti.</span>
        )}
      </div>
    </div>
  );
}
