import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Info,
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
import { MangaPriceRecord } from '../services/priceService';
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
  if (daysAgo === null) return 'actualizado recientemente';
  if (daysAgo === 0) return 'actualizado hace 0 días';
  if (daysAgo === 1) return 'actualizado hace 1 día';
  return `actualizado hace ${daysAgo} días`;
}

function formatOfferMoney(amount: number, currency: string): string {
  const code = (currency || 'EUR').toUpperCase();
  try {
    return new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${code}`;
  }
}

function getRegionFlagLabel(store: StoreDefinition, activeRegion: RegionCode): string {
  if (store.medium === 'digital') {
    const activeCfg = REGION_MAP[activeRegion];
    return `${activeCfg.flag} ${activeCfg.label}`;
  }
  if (store.regions.includes(activeRegion)) {
    const cfg = REGION_MAP[activeRegion];
    return `${cfg.flag} ${cfg.label}`;
  }
  const primaryRegion = store.regions[0];
  if (primaryRegion && REGION_MAP[primaryRegion]) {
    const cfg = REGION_MAP[primaryRegion];
    return `${cfg.flag} ${cfg.label}`;
  }
  return '🌎 Internacional';
}

export interface NormalizedStoreRowData {
  id: string;
  store: StoreDefinition;
  regionLabel: string;
  medium: StoreMedium;
  verifiedPrice: number | null;
  previousPrice: number | null;
  currency: string;
  shippingCost: number | null;
  shippingText: string | null;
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
    if (row.shippingCost !== null) {
      if (row.shippingCost === 0) return 'Envío gratis';
      return `Envío: ${formatOfferMoney(row.shippingCost, row.currency)}`;
    }
    if (row.shippingText && row.shippingText.trim()) {
      return row.shippingText.trim();
    }
    return null;
  }, [row.shippingCost, row.shippingText, row.currency]);

  return (
    <li
      className={`flex flex-col gap-3.5 px-4 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
        row.isBestPrice
          ? 'bg-[#7C3AED]/14 ring-1 ring-inset ring-violet-400/35'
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

          {/* Precio / Antigüedad / Envío / Stock (solo si se conocen) */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-gray-300">
            {hasPrice && row.verifiedPrice !== null ? (
              <span className="inline-flex flex-wrap items-center gap-1.5">
                {row.previousPrice !== null && row.previousPrice > row.verifiedPrice && (
                  <span className="font-mono-nums text-xs text-gray-400 line-through">
                    {formatOfferMoney(row.previousPrice, row.currency)}
                  </span>
                )}
                <strong className="font-mono-nums text-sm font-extrabold text-emerald-300">
                  {formatOfferMoney(row.verifiedPrice, row.currency)} {row.currency}
                </strong>
                <span className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF]">
                  <Clock className="h-3 w-3 shrink-0 text-violet-300" aria-hidden="true" />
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
              <span className="text-[11px] text-[#9CA3AF]">· {shippingLabel}</span>
            )}

            {row.inStock === true && (
              <span className="rounded border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                En stock
              </span>
            )}
            {row.inStock === false && (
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

      {/* Botón "Ir a la tienda" — >= 44px de altura, ancho completo en móvil */}
      <div className="shrink-0 sm:pl-2">
        <a
          href={row.url}
          target="_blank"
          rel="noopener noreferrer sponsored"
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
  curatedOffers = [],
  livePrices = [],
  liveLoading = false,
  isEmptyCatalogFallback = false,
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

  const { primaryRows, otherRegionRows, hasVerifiedPriceInActiveMedium, hasAffiliateLinks } =
    useMemo(() => {
      const regionStores = getStoresForRegion(region, activeMedium);
      const otherStores = getOtherRegionStores(region, activeMedium);
      const regionStoreIds = new Set(regionStores.map((s) => s.id));
      const otherStoreIds = new Set(otherStores.map((s) => s.id));

      const rawMap = new Map<string, NormalizedStoreRowData>();

      // 1. Sembrar tiendas oficiales de la región elegida y otras regiones para el medio activo
      for (const store of [...regionStores, ...otherStores]) {
        const searchUrlResult = buildStoreSearchUrl({
          storeIdOrName: store.id,
          title,
          volumeNumber,
          isbn,
          region,
        });
        rawMap.set(store.id, {
          id: store.id,
          store,
          regionLabel: getRegionFlagLabel(store, region),
          medium: activeMedium,
          verifiedPrice: null,
          previousPrice: null,
          currency: regionCfg.currency,
          shippingCost: null,
          shippingText: null,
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

      // 2. Superponer ofertas curadas si coinciden con el medio (por defecto 'physical')
      for (const offer of curatedOffers) {
        const offerMedium: StoreMedium = offer.medium || 'physical';
        if (offerMedium !== activeMedium) continue;

        const storeDef =
          findStoreDefinition(offer.store, region) ||
          resolveFallbackStoreMetadata(offer.store);
        const daysAgo = calculateDaysSince(offer.verifiedAt);
        const hasRealPrice = typeof offer.price === 'number' && offer.price > 0;
        const verifiedPrice = hasRealPrice ? offer.price : null;
        const totalPrice =
          verifiedPrice !== null
            ? verifiedPrice + (offer.shippingCost !== null ? offer.shippingCost : 0)
            : null;
        const isRecent = verifiedPrice !== null && (daysAgo === null || daysAgo <= 7);

        const resolvedLink = hasRealPrice
          ? applyAffiliateParams(offer.url, storeDef.id)
          : buildStoreSearchUrl({
              storeIdOrName: storeDef.id,
              title,
              volumeNumber,
              isbn,
              region,
            });

        const existing = rawMap.get(storeDef.id);
        const candidate: NormalizedStoreRowData = {
          id: storeDef.id,
          store: storeDef,
          regionLabel: getRegionFlagLabel(storeDef, region),
          medium: activeMedium,
          verifiedPrice,
          previousPrice:
            hasRealPrice && offer.originalPrice && offer.originalPrice > offer.price
              ? offer.originalPrice
              : null,
          currency: regionCfg.currency,
          shippingCost: hasRealPrice ? offer.shippingCost : null,
          shippingText: hasRealPrice ? offer.shipping : null,
          inStock: hasRealPrice ? offer.inStock : null,
          verifiedAt: hasRealPrice ? offer.verifiedAt : null,
          daysAgo: hasRealPrice ? daysAgo : null,
          isRecent,
          totalPrice,
          url: resolvedLink.url || (existing?.url ?? offer.url),
          isAffiliate: resolvedLink.isAffiliate,
          isBestPrice: false,
          priorityOrder: existing?.priorityOrder ?? storeDef.regionPriority[region] ?? 99,
        };

        // Priorizar si no existía o si aporta precio real frente a enlace de búsqueda
        if (!existing || (candidate.verifiedPrice !== null && existing.verifiedPrice === null)) {
          rawMap.set(storeDef.id, candidate);
        }
      }

      // 3. Superponer precios reales en vivo (Supabase / Google Books fallback)
      for (const live of livePrices) {
        const matchedDef =
          findStoreDefinition(live.store_name, region) ||
          resolveFallbackStoreMetadata(live.store_name);
        const liveMedium: StoreMedium =
          live.is_google_fallback || matchedDef.medium === 'digital' ? 'digital' : 'physical';

        if (liveMedium !== activeMedium) continue;
        const hasRealPrice = typeof live.current_price === 'number' && live.current_price > 0;
        if (!hasRealPrice) continue;

        const daysAgo = calculateDaysSince(live.last_updated);
        const isRecent = daysAgo === null || daysAgo <= 7;
        const resolvedLink = applyAffiliateParams(live.product_url, matchedDef.id);
        if (!resolvedLink.url) continue;

        const existing = rawMap.get(matchedDef.id);
        rawMap.set(matchedDef.id, {
          id: matchedDef.id,
          store: matchedDef,
          regionLabel: getRegionFlagLabel(matchedDef, region),
          medium: activeMedium,
          verifiedPrice: live.current_price,
          previousPrice:
            live.previous_price !== null && live.previous_price > live.current_price
              ? live.previous_price
              : null,
          currency: (live.currency || regionCfg.currency).toUpperCase(),
          shippingCost: existing?.shippingCost ?? null,
          shippingText: existing?.shippingText ?? null,
          inStock: typeof live.in_stock === 'boolean' ? live.in_stock : null,
          verifiedAt: live.last_updated,
          daysAgo,
          isRecent,
          totalPrice: live.current_price + (existing?.shippingCost ?? 0),
          url: resolvedLink.url,
          isAffiliate: resolvedLink.isAffiliate,
          isBestPrice: false,
          priorityOrder: existing?.priorityOrder ?? matchedDef.regionPriority[region] ?? 99,
        });
      }

      const sortRows = (rows: NormalizedStoreRowData[]): NormalizedStoreRowData[] => {
        const recentVerified = rows.filter(
          (r) => r.verifiedPrice !== null && r.isRecent && r.totalPrice !== null
        );
        const staleVerified = rows.filter(
          (r) => r.verifiedPrice !== null && !r.isRecent
        );
        const unverified = rows.filter((r) => r.verifiedPrice === null);

        if (recentVerified.length >= 2) {
          recentVerified.sort((a, b) => (a.totalPrice ?? 0) - (b.totalPrice ?? 0));
          const cheapestEligible =
            recentVerified.find((r) => r.inStock !== false) || recentVerified[0];
          if (cheapestEligible) {
            cheapestEligible.isBestPrice = true;
          }
        } else {
          recentVerified.sort((a, b) => a.priorityOrder - b.priorityOrder);
        }

        staleVerified.sort((a, b) => {
          if (a.priorityOrder !== b.priorityOrder) return a.priorityOrder - b.priorityOrder;
          return (a.totalPrice ?? 0) - (b.totalPrice ?? 0);
        });
        unverified.sort((a, b) => a.priorityOrder - b.priorityOrder);

        return [...recentVerified, ...staleVerified, ...unverified];
      };

      const primaryList: NormalizedStoreRowData[] = [];
      const otherList: NormalizedStoreRowData[] = [];

      for (const row of rawMap.values()) {
        if (
          activeMedium === 'digital' ||
          regionStoreIds.has(row.id) ||
          (!otherStoreIds.has(row.id) && row.store.regions.includes(region))
        ) {
          primaryList.push(row);
        } else {
          otherList.push(row);
        }
      }

      const sortedPrimary = sortRows(primaryList);
      const sortedOther = otherList.sort((a, b) => {
        const idxA = otherStores.findIndex((s) => s.id === a.id);
        const idxB = otherStores.findIndex((s) => s.id === b.id);
        return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
      });

      const allRows = [...sortedPrimary, ...sortedOther];
      const hasVerified = allRows.some((r) => r.verifiedPrice !== null && r.verifiedPrice > 0);
      const anyAffiliate = allRows.some((r) => r.isAffiliate);

      return {
        primaryRows: sortedPrimary,
        otherRegionRows: sortedOther,
        hasVerifiedPriceInActiveMedium: hasVerified,
        hasAffiliateLinks: anyAffiliate,
      };
    }, [
      activeMedium,
      curatedOffers,
      isbn,
      livePrices,
      region,
      regionCfg.currency,
      title,
      volumeNumber,
    ]);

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

        <span className="text-[11px] text-[#9CA3AF]">
          {activeMedium === 'digital'
            ? 'Lectura digital en plataformas oficiales'
            : `Tiendas de ${regionCfg.flag} ${regionCfg.label}`}
        </span>
      </div>

      {/* Estado vacío útil cuando no hay precio verificado */}
      {(isEmptyCatalogFallback || (!liveLoading && !hasVerifiedPriceInActiveMedium)) && (
        <div className="flex items-start gap-2 rounded-xl border border-violet-400/25 bg-[#7C3AED]/10 px-3.5 py-2.5 text-xs text-violet-100">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
          <span>
            Aún no tenemos precio verificado para este título. Usa los enlaces directos para
            comprobar el precio y la disponibilidad actual en cada tienda.
          </span>
        </div>
      )}

      {/* Lista vertical semántica de tiendas de la región elegida */}
      <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0B0B14]/90">
        {liveLoading && primaryRows.every((r) => r.verifiedPrice === null) && (
          <div className="border-b border-white/[0.08] px-4 py-3 text-xs text-[#9CA3AF]">
            Comprobando precios verificados en tienda...
          </div>
        )}

        <ul
          aria-label={`Tiendas para ${itemLabel} (${
            activeMedium === 'digital' ? 'Digital' : regionCfg.label
          })`}
          className="divide-y divide-white/[0.08]"
        >
          {primaryRows.map((row) => (
            <StoreOfferRow
              key={row.id}
              row={row}
              itemLabel={itemLabel}
              onTrackOfferClick={onTrackOfferClick}
            />
          ))}
        </ul>
      </div>

      {/* Bloque colapsable "Otras regiones" */}
      {otherRegionRows.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-white/10 bg-[#0B0B14]/65">
          <button
            type="button"
            aria-expanded={otherRegionsOpen}
            onClick={() => setOtherRegionsOpen((prev) => !prev)}
            className="flex min-h-[44px] w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-gray-200 transition-colors hover:bg-white/[0.04] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#7C3AED]"
          >
            <span>Otras regiones ({otherRegionRows.length} tiendas)</span>
            {otherRegionsOpen ? (
              <ChevronUp className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
            )}
          </button>

          {otherRegionsOpen && (
            <ul
              aria-label={`Tiendas de otras regiones para ${itemLabel}`}
              className="divide-y divide-white/[0.08] border-t border-white/10"
            >
              {otherRegionRows.map((row) => (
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

      {/* Transparencia de afiliados (solo visible si al menos un enlace lleva parámetro de afiliado) */}
      {hasAffiliateLinks && (
        <p className="text-[11px] leading-relaxed text-[#9CA3AF]">
          Algunos enlaces son de afiliado; no pagas más y nos ayudas a mantener la página.
        </p>
      )}
    </div>
  );
}
