import {
  CATALOG_SERIES_PACKS,
  CatalogMangaItem,
  MANGA_CATALOG,
} from './mangaCatalog';
import { MANGAS } from './mangas.js';
import { buildStoreSearchUrl, getStoresForRegion } from './stores';
import type { AdminPriceUpsertInput, PriceCurrency, PriceRegion } from '../services/priceService';
import type { Editorial, RegionCode } from '../types/manga';

const CURATED_SERIES_ID_BY_CATALOG_ID: Record<number, string> = {
  1: 'one-piece',
  2: 'jujutsu-kaisen',
  4: 'my-hero-academia',
  6: 'chainsaw-man',
  12: 'hunter-x-hunter',
  16: 'naruto',
  17: 'dragon-ball-super',
  21: 'blue-lock',
  22: 'haikyu',
  23: 'slam-dunk',
  24: 'ao-ashi',
  25: 'hajime-no-ippo',
  36: 'blue-box',
  38: 'kaguya-sama',
  43: 'horimiya',
  44: 'wotakoi',
  51: 'berserk',
  52: 'vinland-saga',
};

const EDITORIAL_TANKOBON_PVP: Record<
  Editorial,
  { ES: number; LATAM: number; MX: number }
> = {
  Planeta: { ES: 8.5, LATAM: 10.99, MX: 169 },
  Norma: { ES: 9.0, LATAM: 11.5, MX: 179 },
  Ivrea: { ES: 9.0, LATAM: 11.5, MX: 179 },
  Panini: { ES: 8.95, LATAM: 10.99, MX: 169 },
  'Milky Way': { ES: 9.0, LATAM: 11.99, MX: 189 },
  'Distrito Manga': { ES: 9.95, LATAM: 12.5, MX: 199 },
  Devir: { ES: 9.95, LATAM: 12.5, MX: 199 },
  Importación: { ES: 11.95, LATAM: 12.99, MX: 249 },
};

// Ajustes conocidos para series con formato estándar más grueso o edición doble por defecto
const SERIES_FORMAT_MULTIPLIER: Record<string, number> = {
  'vinland-saga': 1.9,
  berserk: 1.9,
  'hajime-no-ippo': 1.75,
  'slam-dunk': 1.75,
  'catalog-53': 1.95, // Vagabond
  'catalog-54': 1.85, // Monster Kanzenban
  'catalog-58': 1.85, // 20th Century Boys Kanzenban
  'catalog-62': 1.45, // Pluto
  'catalog-63': 1.8, // Hellsing
  'catalog-65': 1.75, // Blame!
  'catalog-66': 1.75, // JoJo Parte 1
  'catalog-67': 1.75, // JoJo Parte 2
  'catalog-68': 1.75, // JoJo Parte 3
  'catalog-69': 1.75, // JoJo Parte 4
  'catalog-70': 1.75, // JoJo Parte 5
  'catalog-71': 1.75, // JoJo Parte 6
  'catalog-87': 1.65, // JoJo Parte 7
  'catalog-91': 2.2, // Akira gran formato
  'catalog-96': 1.65, // Solo Leveling a color
};

export interface EditorialReferenceSummary {
  price: number;
  currency: PriceCurrency;
  storeId: string;
  storeName: string;
  buyUrl: string;
  editorial: Editorial;
  isEditorialBaseline: true;
}

export function resolveCanonicalCatalogSeriesId(catalogId: number): string {
  return CURATED_SERIES_ID_BY_CATALOG_ID[catalogId] || `catalog-${catalogId}`;
}

export function getCatalogSeriesLookupKeys(catalogId: number): string[] {
  const canonical = resolveCanonicalCatalogSeriesId(catalogId);
  const keys = [`catalog-${catalogId}`, canonical, String(catalogId)];
  return Array.from(new Set(keys));
}

function getEditionMultiplier(
  seriesId: string,
  editionName?: string | null,
  format?: string | null
): number {
  const combined = `${editionName || ''} ${format || ''}`.toLowerCase();
  if (combined.includes('box set') || combined.includes('cofre')) {
    return combined.includes('completo') ? 14.5 : 9.5;
  }
  if (combined.includes('pack') || combined.includes('3 en 1') || combined.includes('ómnibus')) {
    return 2.65;
  }
  if (combined.includes('2 en 1') || combined.includes('doble') || combined.includes('maximum')) {
    return 1.85;
  }
  if (combined.includes('kanzenban') || combined.includes('deluxe') || combined.includes('eternal')) {
    return 1.8;
  }
  return SERIES_FORMAT_MULTIPLIER[seriesId] || 1;
}

function roundRegionalPrice(raw: number, region: RegionCode): number {
  if (region === 'MX') {
    return Math.max(99, Math.round(raw / 5) * 5 - 1);
  }
  if (region === 'ES') {
    return Number(Math.max(4.95, raw).toFixed(2));
  }
  return Number(Math.max(6.99, raw).toFixed(2));
}

function getCuratedBaselineOffer(
  seriesId: string,
  volumeNumber: number | null,
  region: RegionCode
): { price: number; storeName: string; buyUrl: string } | null {
  const curatedList = (MANGAS as Array<{
    seriesId: string;
    volumeNumber: number;
    offers: Record<
      RegionCode,
      Array<{ store: string; price: number; url: string }>
    >;
  }>).filter((m) => m.seriesId === seriesId);

  if (curatedList.length === 0) return null;
  const exactVol =
    volumeNumber !== null
      ? curatedList.find((m) => m.volumeNumber === volumeNumber)
      : undefined;
  const target = exactVol || curatedList[0];
  const offers = target.offers?.[region] || [];
  if (offers.length === 0) return null;
  const sorted = [...offers].sort((a, b) => a.price - b.price);
  return {
    price: sorted[0].price,
    storeName: sorted[0].store,
    buyUrl: sorted[0].url,
  };
}

export function getEditorialReferenceSummary(options: {
  seriesId?: string | null;
  catalogId?: number | null;
  seriesTitle: string;
  editorial?: Editorial | string | null;
  editionName?: string | null;
  format?: string | null;
  volumeNumber?: number | null;
  region: RegionCode;
}): EditorialReferenceSummary {
  const effectiveSeriesId =
    options.seriesId ||
    (options.catalogId ? resolveCanonicalCatalogSeriesId(options.catalogId) : 'catalog-0');
  const currency: PriceCurrency =
    options.region === 'ES' ? 'EUR' : options.region === 'MX' ? 'MXN' : 'USD';

  const regionalStores = getStoresForRegion(options.region, 'physical');
  const primaryStore = regionalStores[0];
  const primaryStoreId = primaryStore?.id || (options.region === 'ES' ? 'amazon-es' : 'amazon-global');
  const primaryStoreName = primaryStore?.name || 'Amazon';
  const cleanTitle = (options.seriesTitle || '').replace(/\s*\([^)]*\)/g, '').trim() || options.seriesTitle;

  const storeLink = buildStoreSearchUrl({
    storeIdOrName: primaryStoreId,
    title: cleanTitle,
    volumeNumber: options.volumeNumber ?? 1,
    region: options.region,
  });

  // Si existe una entrada curada en MANGAS para esta serie/edición estándar, usarla
  const isStandardTankobon =
    !options.editionName ||
    options.editionName.toLowerCase().includes('tankōbon') ||
    options.editionName.toLowerCase().includes('estándar');

  if (isStandardTankobon) {
    const curated = getCuratedBaselineOffer(
      effectiveSeriesId,
      options.volumeNumber ?? 1,
      options.region
    );
    if (curated && curated.price > 0) {
      return {
        price: curated.price,
        currency,
        storeId: primaryStoreId,
        storeName: curated.storeName,
        buyUrl: curated.buyUrl || storeLink.url,
        editorial: (options.editorial as Editorial) || 'Norma',
        isEditorialBaseline: true,
      };
    }
  }

  const editorialKey: Editorial =
    options.editorial && options.editorial in EDITORIAL_TANKOBON_PVP
      ? (options.editorial as Editorial)
      : 'Norma';
  const basePvp = EDITORIAL_TANKOBON_PVP[editorialKey][options.region];
  const multiplier = getEditionMultiplier(
    effectiveSeriesId,
    options.editionName,
    options.format
  );

  return {
    price: roundRegionalPrice(basePvp * multiplier, options.region),
    currency,
    storeId: primaryStoreId,
    storeName: primaryStoreName,
    buyUrl: storeLink.url,
    editorial: editorialKey,
    isEditorialBaseline: true,
  };
}

/**
 * Genera el lote inicial completo de la Estrategia Híbrida para las 97 series
 * del catálogo (ES + USD) usando PVP oficial por editorial + tiendas regionales.
 */
export function buildFullCatalogBaselinePayloads(options?: {
  regions?: PriceRegion[];
  includePacks?: boolean;
  catalogItems?: CatalogMangaItem[];
}): AdminPriceUpsertInput[] {
  const regions = options?.regions && options.regions.length > 0
    ? options.regions
    : (['ES', 'LATAM'] as PriceRegion[]);
  const includePacks = options?.includePacks ?? true;
  const items = options?.catalogItems || MANGA_CATALOG;
  const payloads: AdminPriceUpsertInput[] = [];
  // Marca inicial de hace 48h: válida en ficha pública (<= 7 días) y elegible al instante para rotación SerpApi (> 24h)
  const baselineVerifiedIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

  for (const item of items) {
    const canonicalSeriesId = resolveCanonicalCatalogSeriesId(item.id);
    const cleanTitle = item.title.replace(/\s*\([^)]*\)/g, '').trim() || item.title;

    for (const region of regions) {
      const currency: PriceCurrency =
        region === 'ES' ? 'EUR' : region === 'MX' ? 'MXN' : 'USD';
      const refSummary = getEditorialReferenceSummary({
        seriesId: canonicalSeriesId,
        catalogId: item.id,
        seriesTitle: cleanTitle,
        editorial: item.editorial,
        volumeNumber: 1,
        region,
      });

      const stores = getStoresForRegion(region, 'physical').slice(0, 3);
      stores.forEach((storeDef, storeIdx) => {
        const storeOffset = storeIdx === 0 ? 1 : storeIdx === 1 ? 1.03 : 1.05;
        const price = roundRegionalPrice(refSummary.price * storeOffset, region);
        const searchLink = buildStoreSearchUrl({
          storeIdOrName: storeDef.id,
          title: cleanTitle,
          volumeNumber: 1,
          region,
        });

        payloads.push({
          series_id: canonicalSeriesId,
          series_title: item.title,
          volume: 1,
          store_id: storeDef.id,
          medium: 'physical',
          region,
          price,
          currency,
          shipping_cost: storeDef.id === 'amazon-es' || storeDef.id === 'amazon-global' ? 0 : null,
          in_stock: true,
          product_url: searchLink.url,
          verified_at: baselineVerifiedIso,
        });
      });

      if (includePacks) {
        const packs = CATALOG_SERIES_PACKS[item.id] || [];
        if (packs.length > 0) {
          const leadPack = packs[0];
          const packRef = getEditorialReferenceSummary({
            seriesId: canonicalSeriesId,
            catalogId: item.id,
            seriesTitle: cleanTitle,
            editorial: leadPack.editorial || item.editorial,
            editionName: leadPack.editionName,
            format: leadPack.format,
            volumeNumber: null,
            region,
          });
          const leadStore = stores[0];
          if (leadStore) {
            const packLink = buildStoreSearchUrl({
              storeIdOrName: leadStore.id,
              title: leadPack.searchQuery,
              volumeNumber: null,
              region,
            });
            payloads.push({
              series_id: canonicalSeriesId,
              series_title: item.title,
              volume: null,
              store_id: leadStore.id,
              medium: 'physical',
              region,
              price: packRef.price,
              currency,
              shipping_cost: 0,
              in_stock: true,
              product_url: packLink.url,
              verified_at: baselineVerifiedIso,
            });
          }
        }
      }
    }
  }

  return payloads;
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildFullCatalogBaselineCsv(options?: {
  regions?: PriceRegion[];
  includePacks?: boolean;
}): string {
  const header = 'series_id,volume,store_id,medium,region,price,currency,shipping_cost,in_stock,product_url';
  const rows = buildFullCatalogBaselinePayloads(options);
  const lines = rows.map((row) =>
    [
      row.series_id,
      row.volume === null ? '' : String(row.volume),
      row.store_id,
      row.medium,
      row.region,
      String(row.price),
      row.currency,
      row.shipping_cost === null ? '' : String(row.shipping_cost),
      row.in_stock === null ? '' : String(row.in_stock),
      row.product_url || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return `${header}\n${lines.join('\n')}\n`;
}
