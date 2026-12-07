import { STATIC_CATALOG_COVERS } from './verifiedSeriesCovers';
import { CatalogMangaEntry, StoreKey } from '../types/catalogManga';
import { MangaPriceRecord } from '../services/priceService';
import { RegionCode } from '../types/manga';

/**
 * ============================================================================
 * CATÁLOGO ESPECIAL DE PRECIOS FIJOS (LISTO PARA 97 MANGAS)
 * ============================================================================
 * Configurado inicialmente con 2 mangas de ejemplo reales del catálogo principal
 * (#1 One Piece Tomo 1 y #2 Jujutsu Kaisen Tomo 1) para verificar el comparador
 * de 3 tiendas (Buscalibre, Amazon y Mercado Libre), los enlaces de afiliado
 * y el respaldo "Consultar precio en la página".
 */
export const SPECIAL_MANGA_CATALOG: CatalogMangaEntry[] = [
  {
    id: 1,
    titulo: 'One Piece',
    tomo: 1,
    editorial: 'Planeta Cómic',
    portada:
      STATIC_CATALOG_COVERS[1] ||
      'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30013-BeslEMqiPhlk.jpg',
    tiendas: {
      buscalibre: {
        precio: 249.0,
        url: 'https://www.buscalibre.com/libros/search?q=One+Piece+Tomo+1+Planeta+Comic',
      },
      amazon: {
        precio: 215.0,
        url: 'https://www.amazon.com/s?k=One+Piece+Tomo+1+Manga',
      },
      mercadolibre: {
        precio: 265.0,
        url: 'https://listado.mercadolibre.com.mx/One-Piece-Tomo-1-Manga',
      },
    },
  },
  {
    id: 2,
    titulo: 'Jujutsu Kaisen',
    tomo: 1,
    editorial: 'Norma Editorial',
    portada:
      STATIC_CATALOG_COVERS[2] ||
      'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx101517-H3TdM3g5ZUe9.jpg',
    tiendas: {
      buscalibre: {
        precio: 198.0,
        url: 'https://www.buscalibre.com/libros/search?q=Jujutsu+Kaisen+Tomo+1',
      },
      amazon: {
        precio: 239.0,
        url: 'https://www.amazon.com/s?k=Jujutsu+Kaisen+Tomo+1+Manga',
      },
      mercadolibre: {
        precio: 229.0,
        url: 'https://listado.mercadolibre.com.mx/Jujutsu-Kaisen-Tomo-1-Manga',
      },
    },
  },
];

export const SPECIAL_STORE_META: Record<
  StoreKey,
  { key: StoreKey; label: string; storeIdByRegion: Record<RegionCode, string> }
> = {
  buscalibre: {
    key: 'buscalibre',
    label: 'Buscalibre',
    storeIdByRegion: { ES: 'buscalibre', MX: 'buscalibre-mx', LATAM: 'buscalibre' },
  },
  amazon: {
    key: 'amazon',
    label: 'Amazon',
    storeIdByRegion: { ES: 'amazon-es', MX: 'amazon-mx', LATAM: 'amazon-global' },
  },
  mercadolibre: {
    key: 'mercadolibre',
    label: 'Mercado Libre',
    storeIdByRegion: { ES: 'mercado-libre', MX: 'mercado-libre', LATAM: 'mercado-libre' },
  },
};

export const SPECIAL_STORE_ORDER: StoreKey[] = ['buscalibre', 'amazon', 'mercadolibre'];

function normalizeLookupTitle(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/×/g, 'x')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function findSpecialCatalogEntry(options: {
  catalogId?: number | string | null;
  seriesId?: string | null;
  title?: string | null;
  volumeNumber?: number | null;
}): CatalogMangaEntry | null {
  const targetVol =
    options.volumeNumber !== null && options.volumeNumber !== undefined
      ? Number(options.volumeNumber)
      : 1;

  const numericFromSeries =
    options.seriesId && options.seriesId.startsWith('catalog-')
      ? Number(options.seriesId.replace('catalog-', ''))
      : null;

  const directId =
    options.catalogId !== null && options.catalogId !== undefined
      ? Number(options.catalogId)
      : numericFromSeries;

  if (directId !== null && Number.isFinite(directId)) {
    const byId = SPECIAL_MANGA_CATALOG.find(
      (entry) => Number(entry.id) === directId && Number(entry.tomo) === targetVol
    );
    if (byId) return byId;
  }

  const normalizedQueryTitle = options.title ? normalizeLookupTitle(options.title) : '';
  const normalizedSeriesId = options.seriesId ? normalizeLookupTitle(options.seriesId) : '';

  for (const entry of SPECIAL_MANGA_CATALOG) {
    if (Number(entry.tomo) !== targetVol) continue;
    const normEntryTitle = normalizeLookupTitle(entry.titulo);
    if (
      (normalizedQueryTitle && normEntryTitle === normalizedQueryTitle) ||
      (normalizedSeriesId && normEntryTitle === normalizedSeriesId)
    ) {
      return entry;
    }
  }

  return null;
}

export function getSpecialCheapestStore(
  tiendas: CatalogMangaEntry['tiendas']
): StoreKey {
  let bestKey: StoreKey = 'buscalibre';
  let bestPrice = tiendas.buscalibre.precio;

  for (const key of SPECIAL_STORE_ORDER) {
    if (tiendas[key].precio < bestPrice) {
      bestPrice = tiendas[key].precio;
      bestKey = key;
    }
  }

  return bestKey;
}

export function formatSpecialReferencePrice(precio: number): string {
  return `$${precio.toFixed(2)}`;
}

/**
 * Convierte una entrada del catálogo especial de precios fijos a registros compatibles
 * con `StoreOfferList` para mostrarse en la ficha detallada sin alterar la UI morada.
 */
export function buildSpecialFixedPriceRecords(
  entry: CatalogMangaEntry,
  seriesId: string,
  region: RegionCode
): MangaPriceRecord[] {
  const todayIso = new Date().toISOString();
  const currency = region === 'ES' ? 'EUR' : region === 'LATAM' ? 'USD' : 'MXN';

  return SPECIAL_STORE_ORDER.map((storeKey) => {
    const offer = entry.tiendas[storeKey];
    const meta = SPECIAL_STORE_META[storeKey];
    const storeId = meta.storeIdByRegion[region] || storeKey;

    return {
      id: `special-${entry.id}-${entry.tomo}-${storeKey}`,
      series_id: seriesId,
      series_title: entry.titulo,
      volume: Number(entry.tomo),
      store_id: storeId,
      medium: 'physical',
      region,
      price: offer.precio,
      currency,
      shipping_cost: null,
      in_stock: true,
      product_url: offer.url,
      verified_at: todayIso,
      updated_by: null,
      previous_price: null,
      manga_id: `${seriesId}-${entry.tomo}`,
      manga_slug: seriesId,
      volume_number: Number(entry.tomo),
      store_name: meta.label,
      buy_url: offer.url,
      current_price: offer.precio,
      last_updated: todayIso,
    };
  });
}
