import { applyAffiliateParams } from '../lib/affiliate';
import { RegionCode } from '../types/manga';

export type StoreMedium = 'physical' | 'digital';

export interface StoreDefinition {
  id: string;
  name: string;
  aliases?: string[];
  domain: string;
  color: string;
  brandBgClass: string;
  regions: RegionCode[];
  regionPriority: Partial<Record<RegionCode, number>>;
  medium: StoreMedium;
  trustNote?: string;
  shippingHint?: string;
}

export const STORES_REGISTRY: StoreDefinition[] = [
  // ======================== ESPAÑA (FÍSICO) ========================
  {
    id: 'amazon-es',
    name: 'Amazon ES',
    domain: 'amazon.es',
    color: '#FF9900',
    brandBgClass: 'bg-amber-600',
    regions: ['ES'],
    regionPriority: { ES: 1, LATAM: 10 },
    medium: 'physical',
    shippingHint: 'Envío según tarifa o Prime',
  },
  {
    id: 'casa-del-libro',
    name: 'Casa del Libro',
    domain: 'casadellibro.com',
    color: '#007A33',
    brandBgClass: 'bg-emerald-700',
    regions: ['ES'],
    regionPriority: { ES: 2 },
    medium: 'physical',
    shippingHint: 'Envío nacional o recogida en librería',
  },
  {
    id: 'norma-comics',
    name: 'Norma Comics',
    domain: 'normacomics.com',
    color: '#DC2626',
    brandBgClass: 'bg-red-600',
    regions: ['ES'],
    regionPriority: { ES: 3 },
    medium: 'physical',
    shippingHint: 'Librería especializada en manga',
  },
  {
    id: 'fnac-es',
    name: 'Fnac ES',
    aliases: ['Fnac España'],
    domain: 'fnac.es',
    color: '#D97706',
    brandBgClass: 'bg-amber-700',
    regions: ['ES'],
    regionPriority: { ES: 4 },
    medium: 'physical',
    shippingHint: 'Envío a domicilio o recogida en tienda',
  },
  {
    id: 'panini-es',
    name: 'Panini España',
    domain: 'panini.es',
    color: '#2563EB',
    brandBgClass: 'bg-blue-600',
    regions: ['ES'],
    regionPriority: { ES: 5 },
    medium: 'physical',
    shippingHint: 'Tienda oficial editorial Panini',
  },

  // ======================== MÉXICO (FÍSICO) ========================
  {
    id: 'mercado-libre',
    name: 'Mercado Libre',
    aliases: ['Mercado Libre MX'],
    domain: 'mercadolibre.com.mx',
    color: '#EAB308',
    brandBgClass: 'bg-yellow-600',
    regions: ['MX', 'LATAM'],
    regionPriority: { MX: 1, LATAM: 3 },
    medium: 'physical',
    trustNote: 'Revisa que el vendedor sea oficial; existen copias no originales.',
    shippingHint: 'Envío según vendedor y código postal',
  },
  {
    id: 'amazon-mx',
    name: 'Amazon MX',
    domain: 'amazon.com.mx',
    color: '#FF9900',
    brandBgClass: 'bg-amber-600',
    regions: ['MX'],
    regionPriority: { MX: 2 },
    medium: 'physical',
    shippingHint: 'Envío nacional en México o Prime',
  },
  {
    id: 'panini-mx',
    name: 'Panini México',
    domain: 'tiendapanini.com.mx',
    color: '#1D4ED8',
    brandBgClass: 'bg-blue-700',
    regions: ['MX'],
    regionPriority: { MX: 3 },
    medium: 'physical',
    shippingHint: 'Tienda oficial editorial Panini México',
  },
  {
    id: 'buscalibre-mx',
    name: 'Buscalibre MX',
    domain: 'buscalibre.com.mx',
    color: '#F97316',
    brandBgClass: 'bg-orange-600',
    regions: ['MX'],
    regionPriority: { MX: 4 },
    medium: 'physical',
    shippingHint: 'Envío con seguimiento en México',
  },

  // ======================== LATAM / GLOBAL (FÍSICO) ========================
  {
    id: 'buscalibre',
    name: 'Buscalibre',
    domain: 'buscalibre.com',
    color: '#F97316',
    brandBgClass: 'bg-orange-600',
    regions: ['LATAM'],
    regionPriority: { LATAM: 1, ES: 6 },
    medium: 'physical',
    shippingHint: 'Envío internacional con seguimiento',
  },
  {
    id: 'amazon-global',
    name: 'Amazon Global',
    aliases: ['Amazon'],
    domain: 'amazon.com',
    color: '#FF9900',
    brandBgClass: 'bg-amber-600',
    regions: ['LATAM'],
    regionPriority: { LATAM: 2, MX: 5, ES: 7 },
    medium: 'physical',
    shippingHint: 'Importación internacional según país',
  },
  {
    id: 'mangamart',
    name: 'MangaMart',
    domain: 'mangamart.com',
    color: '#7C3AED',
    brandBgClass: 'bg-violet-600',
    regions: ['LATAM'],
    regionPriority: { LATAM: 4 },
    medium: 'physical',
    shippingHint: 'Tienda especializada en manga en USD',
  },

  // ======================== DIGITAL (TODAS LAS REGIONES) ========================
  {
    id: 'kindle',
    name: 'Kindle',
    aliases: ['Edición Digital Kindle', 'Amazon Kindle'],
    domain: 'amazon.com',
    color: '#0284C7',
    brandBgClass: 'bg-sky-600',
    regions: ['ES', 'MX', 'LATAM'],
    regionPriority: { ES: 1, MX: 1, LATAM: 1 },
    medium: 'digital',
    shippingHint: 'Lectura digital inmediata',
  },
  {
    id: 'google-play-books',
    name: 'Google Play Libros',
    aliases: ['Google Play Books'],
    domain: 'play.google.com',
    color: '#10B981',
    brandBgClass: 'bg-emerald-600',
    regions: ['ES', 'MX', 'LATAM'],
    regionPriority: { ES: 2, MX: 2, LATAM: 2 },
    medium: 'digital',
    shippingHint: 'Lectura digital en Android, web e iOS',
  },
  {
    id: 'apple-books',
    name: 'Apple Books',
    aliases: ['iBooks'],
    domain: 'books.apple.com',
    color: '#EC4899',
    brandBgClass: 'bg-pink-600',
    regions: ['ES', 'MX', 'LATAM'],
    regionPriority: { ES: 3, MX: 3, LATAM: 3 },
    medium: 'digital',
    shippingHint: 'Lectura digital en iPhone, iPad y Mac',
  },
];

const STORE_BY_ID = new Map<string, StoreDefinition>(
  STORES_REGISTRY.map((store) => [store.id, store])
);

const STORE_BY_NAME = new Map<string, StoreDefinition>();
for (const store of STORES_REGISTRY) {
  STORE_BY_NAME.set(store.name.toLowerCase(), store);
  if (store.aliases) {
    for (const alias of store.aliases) {
      STORE_BY_NAME.set(alias.toLowerCase(), store);
    }
  }
}

export function findStoreDefinition(
  storeIdOrName: string,
  regionHint?: RegionCode
): StoreDefinition | null {
  const clean = (storeIdOrName || '').trim().toLowerCase();
  if (!clean) return null;

  const byId = STORE_BY_ID.get(clean);
  if (byId) return byId;

  const byName = STORE_BY_NAME.get(clean);
  if (byName) return byName;

  if (clean.includes('mercadolibre') || clean.includes('mercado libre')) {
    return STORE_BY_ID.get('mercado-libre') || null;
  }
  if (clean.includes('kindle')) {
    return STORE_BY_ID.get('kindle') || null;
  }
  if (clean.includes('google play')) {
    return STORE_BY_ID.get('google-play-books') || null;
  }
  if (clean.includes('amazon')) {
    if (clean.includes('mx')) return STORE_BY_ID.get('amazon-mx') || null;
    if (clean.includes('es')) return STORE_BY_ID.get('amazon-es') || null;
    if (regionHint === 'ES') return STORE_BY_ID.get('amazon-es') || null;
    if (regionHint === 'MX') return STORE_BY_ID.get('amazon-mx') || null;
    return STORE_BY_ID.get('amazon-global') || null;
  }
  if (clean.includes('buscalibre')) {
    if (clean.includes('mx') || regionHint === 'MX') {
      return STORE_BY_ID.get('buscalibre-mx') || null;
    }
    return STORE_BY_ID.get('buscalibre') || null;
  }
  if (clean.includes('panini')) {
    if (clean.includes('mx') || clean.includes('méxico') || regionHint === 'MX') {
      return STORE_BY_ID.get('panini-mx') || null;
    }
    return STORE_BY_ID.get('panini-es') || null;
  }
  if (clean.includes('mangamart')) {
    return STORE_BY_ID.get('mangamart') || null;
  }
  if (clean.includes('apple books') || clean.includes('ibooks')) {
    return STORE_BY_ID.get('apple-books') || null;
  }
  return null;
}

export function resolveFallbackStoreMetadata(
  storeName: string,
  domainHint?: string
): StoreDefinition {
  const matched = findStoreDefinition(storeName);
  if (matched) return matched;
  const cleanName = (storeName || 'Tienda').trim();
  const safeId = cleanName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return {
    id: safeId || 'store',
    name: cleanName,
    domain: domainHint || 'google.com',
    color: '#7C3AED',
    brandBgClass: 'bg-[#7C3AED]',
    regions: ['ES', 'MX', 'LATAM'],
    regionPriority: {},
    medium: 'physical',
  };
}

export function getStoresForRegion(
  region: RegionCode,
  medium: StoreMedium
): StoreDefinition[] {
  return STORES_REGISTRY.filter(
    (s) => s.medium === medium && s.regions.includes(region)
  ).sort(
    (a, b) => (a.regionPriority[region] ?? 99) - (b.regionPriority[region] ?? 99)
  );
}

export function getOtherRegionStores(
  region: RegionCode,
  medium: StoreMedium
): StoreDefinition[] {
  if (medium === 'digital') return [];
  const otherOrder: RegionCode[] =
    region === 'MX' ? ['ES', 'LATAM'] : region === 'ES' ? ['MX', 'LATAM'] : ['MX', 'ES'];
  return STORES_REGISTRY.filter(
    (s) => s.medium === medium && !s.regions.includes(region)
  ).sort((a, b) => {
    const aGroup = otherOrder.findIndex((r) => a.regions.includes(r));
    const bGroup = otherOrder.findIndex((r) => b.regions.includes(r));
    if (aGroup !== bGroup) return aGroup - bGroup;
    const regA = a.regions[0];
    const regB = b.regions[0];
    return (a.regionPriority[regA] ?? 99) - (b.regionPriority[regB] ?? 99);
  });
}

export function buildSearchTerm(options: {
  title: string;
  volumeNumber?: number | null;
  isbn?: string | null;
}): string {
  const cleanIsbn = options.isbn ? options.isbn.replace(/[^0-9Xx]/g, '') : '';
  if (cleanIsbn.length === 10 || cleanIsbn.length === 13) {
    return cleanIsbn;
  }
  const cleanTitle = (options.title || '')
    .replace(/\([^)]*\)/g, '')
    .replace(/×/g, 'x')
    .trim();
  const hasVol =
    options.volumeNumber !== null &&
    options.volumeNumber !== undefined &&
    options.volumeNumber >= 0;
  return hasVol ? `${cleanTitle} ${options.volumeNumber}` : cleanTitle;
}

/**
 * Función única y centralizada para generar enlaces de búsqueda precisos por tienda.
 * Usa el ISBN si está disponible; en caso contrario, "título + número de tomo" con encodeURIComponent.
 */
export function buildStoreSearchUrl(options: {
  storeIdOrName: string;
  title: string;
  volumeNumber?: number | null;
  isbn?: string | null;
  region?: RegionCode;
}): { url: string; isAffiliate: boolean } {
  const region = options.region || 'ES';
  const def = findStoreDefinition(options.storeIdOrName, region);
  const storeId = def?.id || options.storeIdOrName.toLowerCase();
  const term = buildSearchTerm({
    title: options.title,
    volumeNumber: options.volumeNumber,
    isbn: options.isbn,
  });
  const encoded = encodeURIComponent(term);

  let rawUrl = `https://www.google.com/search?q=${encoded}`;
  switch (storeId) {
    case 'amazon-es':
      rawUrl = `https://www.amazon.es/s?k=${encoded}&i=stripbooks`;
      break;
    case 'amazon-mx':
      rawUrl = `https://www.amazon.com.mx/s?k=${encoded}&i=stripbooks`;
      break;
    case 'amazon-global':
      rawUrl = `https://www.amazon.com/s?k=${encoded}&i=stripbooks`;
      break;
    case 'casa-del-libro':
      rawUrl = `https://www.casadellibro.com/busqueda-libros?busqueda=${encoded}`;
      break;
    case 'norma-comics':
      rawUrl = `https://www.normacomics.com/catalogsearch/result/?q=${encoded}`;
      break;
    case 'fnac-es':
      rawUrl = `https://www.fnac.es/SearchResult/ResultList.aspx?Search=${encoded}`;
      break;
    case 'panini-es':
      rawUrl = `https://www.panini.es/shp_esp_es/catalogsearch/result/?q=${encoded}`;
      break;
    case 'panini-mx':
      rawUrl = `https://tiendapanini.com.mx/catalogsearch/result/?q=${encoded}`;
      break;
    case 'buscalibre-mx':
      rawUrl = `https://www.buscalibre.com.mx/libros/search?q=${encoded}`;
      break;
    case 'buscalibre':
      rawUrl = `https://www.buscalibre.com/libros/search?q=${encoded}`;
      break;
    case 'mercado-libre': {
      rawUrl =
        region === 'LATAM'
          ? `https://listado.mercadolibre.com.ar/${encoded}`
          : `https://listado.mercadolibre.com.mx/${encoded}`;
      break;
    }
    case 'kindle': {
      const domain =
        region === 'ES' ? 'amazon.es' : region === 'MX' ? 'amazon.com.mx' : 'amazon.com';
      rawUrl = `https://www.${domain}/s?k=${encoded}&i=digital-text`;
      break;
    }
    case 'google-play-books':
      rawUrl = `https://play.google.com/store/search?q=${encoded}&c=books`;
      break;
    case 'apple-books':
      rawUrl = `https://books.apple.com/us/search?term=${encoded}`;
      break;
    case 'mangamart':
      rawUrl = `https://mangamart.com/search?q=${encoded}&type=product`;
      break;
    default:
      break;
  }

  return applyAffiliateParams(rawUrl, storeId);
}
