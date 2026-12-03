import { ArrowUpRight, Clock, Loader2, Search, ShoppingBag, Store, TrendingDown } from 'lucide-react';
import { buildStoreSearchUrl, buildSearchTerm } from '../data/stores';
import {
  calculatePriceDrop,
  formatCurrencyPrice,
  formatRelativeHours,
  MangaPriceRecord,
} from '../services/priceService';
import { RegionCode } from '../types/manga';

interface SupabasePriceComparisonProps {
  mangaTitle: string;
  volumeNumber: number | null;
  region: RegionCode;
  prices: MangaPriceRecord[];
  loading: boolean;
  autoUpdating?: boolean;
  onTrackOfferClick?: (mangaTitle: string, store: string) => void;
}

export function SupabasePriceComparison({
  mangaTitle,
  volumeNumber,
  region,
  prices,
  loading,
  autoUpdating = false,
  onTrackOfferClick,
}: SupabasePriceComparisonProps) {
  const effectiveVolume = volumeNumber !== null && volumeNumber >= 0 ? volumeNumber : 1;
  const itemLabel = `${mangaTitle} (Tomo #${effectiveVolume})`;

  const sortedPrices = [...prices].sort((a, b) => a.current_price - b.current_price);

  const amazonStoreId =
    region === 'ES' ? 'amazon-es' : region === 'MX' ? 'amazon-mx' : 'amazon-global';
  const amazonFallbackUrl = buildStoreSearchUrl({
    storeIdOrName: amazonStoreId,
    title: mangaTitle,
    volumeNumber: effectiveVolume,
    region,
  }).url;

  const googleShoppingQuery = encodeURIComponent(
    `${buildSearchTerm({ title: mangaTitle, volumeNumber: effectiveVolume })} manga`
  );
  const googleShoppingUrl = `https://www.google.com/search?tbm=shop&q=${googleShoppingQuery}`;

  const showInitialSkeleton = loading && sortedPrices.length === 0 && !autoUpdating;
  const showAutoUpdatingEmpty = autoUpdating && sortedPrices.length === 0;
  const showEmptyFallback = !loading && !autoUpdating && sortedPrices.length === 0;

  return (
    <section
      aria-label="Comparativa de precios en tiendas"
      className="space-y-3 rounded-xl border border-[#7C3AED]/30 bg-[#0D0C1A]/90 p-4 shadow-[0_12px_32px_rgba(0,0,0,0.35)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-white sm:text-base">
          <ShoppingBag className="h-4 w-4 shrink-0 text-[#9333EA]" aria-hidden="true" />
          <span>Comparativa de precios en tiendas</span>
        </h3>
        {!loading && !autoUpdating && sortedPrices.length > 0 && (
          <span className="rounded-md border border-[#7C3AED]/40 bg-[#7C3AED]/15 px-2.5 py-0.5 text-[11px] font-semibold text-violet-200">
            {sortedPrices.length} {sortedPrices.length === 1 ? 'tienda' : 'tiendas'} · Menor precio primero
          </span>
        )}
        {autoUpdating && (
          <span
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#7C3AED]/45 bg-[#7C3AED]/15 px-2.5 py-1 text-[11px] font-semibold text-violet-200"
          >
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#9333EA]" aria-hidden="true" />
            <span>Buscando mejores precios en tiendas...</span>
          </span>
        )}
      </div>

      {showInitialSkeleton && (
        <div className="space-y-2.5" aria-busy="true" aria-label="Cargando precios en tiendas">
          <div className="h-20 animate-pulse rounded-xl border border-white/10 bg-[#141328]" />
          <div className="h-20 animate-pulse rounded-xl border border-white/10 bg-[#141328]" />
        </div>
      )}

      {showAutoUpdatingEmpty && (
        <div
          className="space-y-3 rounded-xl border border-[#7C3AED]/35 bg-[#121024]/90 p-4"
          aria-busy="true"
          aria-live="polite"
        >
          <div className="flex items-center gap-2.5 text-xs font-medium text-violet-200 sm:text-sm">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#9333EA]" aria-hidden="true" />
            <span>Buscando mejores precios en tiendas...</span>
          </div>
          <div className="space-y-2">
            <div className="h-16 animate-pulse rounded-xl border border-white/10 bg-[#181632]" />
            <div className="h-16 animate-pulse rounded-xl border border-white/10 bg-[#181632]" />
          </div>
        </div>
      )}

      {sortedPrices.length > 0 && (
        <ul className="space-y-2.5">
          {sortedPrices.map((priceRow, idx) => {
            const drop = calculatePriceDrop(priceRow.current_price, priceRow.previous_price);
            const rowVolume = priceRow.volume_number ?? effectiveVolume;
            const buyHref = priceRow.buy_url || priceRow.product_url;
            const timestamp = priceRow.updated_at || priceRow.last_updated;
            const isCheapest = idx === 0;

            return (
              <li
                key={priceRow.id}
                className={`flex flex-col gap-3 rounded-xl border p-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                  isCheapest
                    ? 'border-[#7C3AED]/60 bg-[#7C3AED]/12'
                    : 'border-white/10 bg-[#0B0B14]/85 hover:border-[#9333EA]/40'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-white">
                      <Store className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
                      <span>{priceRow.store_name}</span>
                    </span>

                    <span className="rounded-md border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[11px] font-semibold text-gray-200">
                      Tomo #{rowVolume}
                    </span>

                    {drop.hasDrop && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/60 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-extrabold text-emerald-200">
                        <TrendingDown className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>¡Bajó de precio!</span>
                      </span>
                    )}
                  </div>

                  <p className="flex items-center gap-1.5 text-[11px] text-[#9CA3AF]">
                    <Clock className="h-3 w-3 shrink-0 text-violet-300" aria-hidden="true" />
                    <span>{formatRelativeHours(timestamp)}</span>
                  </p>
                </div>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-4">
                  <div className="flex items-baseline gap-2 sm:flex-col sm:items-end sm:gap-0.5">
                    {drop.hasDrop && priceRow.previous_price !== null && (
                      <span className="font-mono-nums text-xs text-gray-400 line-through">
                        {formatCurrencyPrice(priceRow.previous_price, priceRow.currency)}
                      </span>
                    )}
                    <span className="font-mono-nums text-base font-extrabold text-white sm:text-lg">
                      {formatCurrencyPrice(priceRow.current_price, priceRow.currency)}{' '}
                      <span className="text-xs font-semibold text-violet-200">
                        {priceRow.currency}
                      </span>
                    </span>
                  </div>

                  <a
                    href={buyHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrackOfferClick?.(itemLabel, priceRow.store_name)}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_18px_rgba(124,58,237,0.45)] transition-colors hover:bg-[#9333EA] whitespace-nowrap sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <span>Ir a la tienda</span>
                    <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {showEmptyFallback && (
        <div className="rounded-xl border border-white/10 bg-[#0B0B14]/80 p-4">
          <p className="text-xs leading-relaxed text-gray-200 sm:text-sm">
            Todavía no hay precios en vivo registrados en Supabase para{' '}
            <strong className="text-white">{itemLabel}</strong>. Puedes comprobar su precio y
            disponibilidad directamente en tienda:
          </p>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <a
              href={amazonFallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onTrackOfferClick?.(itemLabel, 'Amazon')}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#7C3AED] px-4 py-2 text-xs font-semibold text-white shadow-[0_0_16px_rgba(124,58,237,0.4)] transition-colors hover:bg-[#9333EA] whitespace-nowrap sm:flex-none"
            >
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Buscar en Amazon</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>

            <a
              href={googleShoppingUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onTrackOfferClick?.(itemLabel, 'Google Shopping')}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#9333EA]/50 bg-[#9333EA]/15 px-4 py-2 text-xs font-semibold text-violet-100 transition-colors hover:bg-[#9333EA]/30 hover:text-white whitespace-nowrap sm:flex-none"
            >
              <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Buscar en Google Shopping</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
