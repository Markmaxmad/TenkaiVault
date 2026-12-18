import {
  CATALOG_SERIES_PACKS,
  CATALOG_SYNOPSES_ES,
  CatalogMangaItem,
  MANGA_CATALOG,
} from '../data/mangaCatalog';
import { SERIES_ALIASES } from '../data/mangas.js';
import { getCachedCatalogBookCover } from '../services/coverService';
import { buildVolumePurchaseLinks } from '../services/priceService';
import { Genre, MangaItem, RegionCode, StoreOffer } from '../types/manga';
import { normalizeText, SeriesGroup } from './mangaSearch';

function mapCategoryToGenre(category: CatalogMangaItem['category']): Genre {
  if (category === 'Deportes') return 'Deportes';
  if (category === 'Comedia Romántica') return 'Comedia romántica';
  if (category === 'Seinen') return 'Seinen';
  if (category === 'Shōjo') return 'Shōjo';
  if (category === 'Acción / Fantasía') return 'Acción / Fantasía';
  return 'Shonen';
}

const EXTRA_CATALOG_ALIASES: Record<number, string[]> = {
  1: ['OP', 'Luffy'],
  2: ['JJK'],
  3: ['Kimetsu', 'Demon Slayer', 'KNY', 'Tanjiro'],
  4: ['MHA', 'BNHA', 'Boku no Hero'],
  5: ['TR'],
  6: ['CSM', 'Denji'],
  8: ['Spy x Family', 'Spy Family', 'SpyxFamily', 'SXF'],
  11: ['AOT', 'SNK', 'Shingeki no Kyojin', 'Attack on Titan', 'Titans'],
  12: ['HxH', 'Hunter x Hunter', 'HunterxHunter'],
  16: ['Naruto Shippuden'],
  17: ['DBS', 'Dragon Ball Super'],
  21: ['BL'],
  22: ['Haikyuu', 'Haikyu'],
  51: ['Guts'],
  56: ['TG', 'Kaneki'],
  66: ['JoJo Parte 1', 'Phantom Blood', 'JoJos Bizarre Adventure Part 1'],
  67: ['JoJo Parte 2', 'Battle Tendency', 'JoJos Bizarre Adventure Part 2'],
  68: ['JoJo Parte 3', 'Stardust Crusaders', 'JoJos Bizarre Adventure Part 3'],
  69: ['JoJo Parte 4', 'Diamond Is Unbreakable', 'JoJos Bizarre Adventure Part 4'],
  70: ['JoJo Parte 5', 'Golden Wind', 'Vento Aureo', 'JoJos Bizarre Adventure Part 5'],
  71: ['JoJo Parte 6', 'Stone Ocean', 'JoJos Bizarre Adventure Part 6'],
  72: ['Dragon Ball Original', 'DB', 'Goku'],
  73: ['DBZ', 'Goku'],
  74: ['Deathnote', 'DN', 'Light Yagami'],
  75: ['FMA', 'Full Metal Alchemist'],
  76: ['Yu Yu Hakusho', 'Yuyu Hakusho', 'YYH'],
  77: ['Los Caballeros del Zodiaco', 'Caballeros del Zodiaco', 'Saint Seiya'],
  78: ['Mashle'],
  81: ['Hanako-kun', 'Hanako kun', 'Toilet-Bound Hanako-kun'],
  84: ['MHA Vigilantes', 'Vigilantes', 'My Hero Academia Vigilantes'],
  85: ['JJK Modulo', 'Jujutsu Kaisen Modulo'],
  86: ['Baki', 'Grappler Baki'],
  87: ['JoJo Parte 7', 'Steel Ball Run', 'SBR'],
  88: ['JoJo Parte 8', 'JoJolion', 'Jojolion'],
  89: ['JoJo Parte 9', 'The JOJOLands', 'Jojolands'],
  90: ['Oshi no Ko', 'Oshinoko', 'ONK'],
  92: ['One Punch Man', 'One Punch', 'OPM', 'Saitama'],
  94: ['Record of Ragnarok', 'Shuumatsu no Valkyrie', 'SNV'],
  95: ['Los diarios de la boticaria', 'The Apothecary Diaries', 'Kusuriya no Hitorigoto'],
  96: ['Solo Leveling', 'Sololeveling', 'Jinwoo'],
  97: ['Sailor Moon', 'Bishojo Senshi Sailor Moon'],
};

function buildTitleVariants(rawTitle: string, catalogId?: number): string[] {
  const withoutParens = rawTitle.replace(/\s*\([^)]*\)/g, '').trim();
  const parenMatch = rawTitle.match(/\(([^)]+)\)/);
  const parenPart = parenMatch?.[1]?.trim() || '';
  const extras = catalogId ? EXTRA_CATALOG_ALIASES[catalogId] || [] : [];
  const variants = [
    rawTitle,
    withoutParens,
    withoutParens.replace(/×/g, 'x'),
    parenPart,
    ...extras,
  ].filter((t) => t.length >= 2);
  return Array.from(new Set(variants));
}

export function getCatalogSearchAliases(item: CatalogMangaItem): string[] {
  return buildTitleVariants(item.title, item.id);
}

function buildVolumeList(totalVolumes: number): number[] {
  const count = Math.max(1, Math.floor(totalVolumes || 1));
  return Array.from({ length: count }, (_, idx) => idx + 1);
}

function buildRegionOffersForTitle(
  seriesTitle: string,
  volumeNumber: number | null,
  region: RegionCode
): StoreOffer[] {
  const links = buildVolumePurchaseLinks(seriesTitle, volumeNumber, region);
  return links.map((lnk) => ({
    store: lnk.store,
    price: 0,
    shippingCost: null,
    shipping: lnk.shippingNote,
    inStock: true,
    verifiedAt: new Date().toISOString().slice(0, 10),
    url: lnk.buyUrl,
  }));
}

/**
 * Busca si un título de MANGA_CATALOG ya existe dentro del catálogo curado (MANGAS).
 */
export function findMatchingSeriesGroup(
  catalogItem: CatalogMangaItem,
  seriesGroups: SeriesGroup[]
): SeriesGroup | null {
  const variants = buildTitleVariants(catalogItem.title, catalogItem.id).map(normalizeText);
  const aliasDict = SERIES_ALIASES as Record<string, string[]>;

  for (const group of seriesGroups) {
    const groupTitles = [
      group.seriesTitle,
      ...group.aliases,
      ...(aliasDict[group.seriesId] || []),
    ].map((t) => normalizeText(t).replace(/×/g, 'x'));

    for (const v of variants) {
      const cleanV = v.replace(/×/g, 'x');
      if (groupTitles.some((gt) => gt === cleanV)) {
        return group;
      }
    }
  }

  return null;
}

/**
 * Convierte un elemento de MANGA_CATALOG en un SeriesGroup completo
 * con sinopsis en español, rango completo de tomos y paquetes disponibles (si existen).
 */
export function buildSeriesGroupFromCatalogItem(
  item: CatalogMangaItem
): SeriesGroup {
  const cleanTitle = item.title.replace(/\s*\([^)]*\)/g, '').trim();
  const variants = buildTitleVariants(item.title, item.id);
  const cachedCover = getCachedCatalogBookCover(item.id) || '';
  const genre = mapCategoryToGenre(item.category);
  const seriesId = `catalog-${item.id}`;
  const fullVolumes = buildVolumeList(item.totalVolumes);
  const spanishSynopsis =
    CATALOG_SYNOPSES_ES[item.id] ||
    `Descubre la historia de ${item.title} (${item.creator}). Selecciona cualquiera de sus ${item.totalVolumes} tomos publicados para ver su portada oficial y acceder a tiendas disponibles en tu región.`;

  const baseItem: MangaItem = {
    id: `${seriesId}-1`,
    seriesId,
    seriesTitle: item.title,
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 0,
    title: `${cleanTitle} Vol. 1`,
    japaneseTitle: item.title,
    volumeLabel: 'Tomo #1',
    author: item.creator,
    genre,
    subgenre: item.salesBadge,
    editorial: item.editorial,
    format: 'Tomo individual',
    pages: 192,
    cover: cachedCover,
    accentColor: '#7C3AED',
    badge: item.salesBadge,
    popularity: 200 - item.id,
    verifiedAt: new Date().toISOString().slice(0, 10),
    synopsis: spanishSynopsis,
    offers: {
      ES: buildRegionOffersForTitle(cleanTitle, 1, 'ES'),
      MX: buildRegionOffersForTitle(cleanTitle, 1, 'MX'),
      LATAM: buildRegionOffersForTitle(cleanTitle, 1, 'LATAM'),
    },
  };

  const packDefs = CATALOG_SERIES_PACKS[item.id] || [];
  const packEditions = packDefs.map((pack, idx) => {
    const packItem: MangaItem = {
      ...baseItem,
      id: `${seriesId}-pack-${idx + 1}`,
      editionName: pack.editionName,
      volumeNumber: 1,
      title: `${cleanTitle} — ${pack.editionName}`,
      volumeLabel: pack.editionName,
      editorial: pack.editorial || item.editorial,
      format: pack.format,
      pages: pack.pages || 576,
      badge: 'Paquete',
      offers: {
        ES: buildRegionOffersForTitle(pack.searchQuery, null, 'ES'),
        MX: buildRegionOffersForTitle(pack.searchQuery, null, 'MX'),
        LATAM: buildRegionOffersForTitle(pack.searchQuery, null, 'LATAM'),
      },
    };
    return {
      editionName: pack.editionName,
      editorial: pack.editorial || item.editorial,
      format: pack.format,
      items: [packItem],
    };
  });

  return {
    seriesId,
    seriesTitle: item.title,
    japaneseTitle: item.salesBadge,
    author: item.creator,
    genre,
    subgenre: item.category,
    malId: 0,
    cover: cachedCover,
    popularity: 200 - item.id,
    releaseYear: null,
    totalVolumes: item.totalVolumes,
    publicationStatus: item.status,
    aliases: variants,
    items: [baseItem, ...packEditions.flatMap((e) => e.items)],
    editions: [
      {
        editionName: 'Edición Tankōbon',
        editorial: item.editorial,
        format: 'Tomo individual',
        items: [baseItem],
      },
      ...packEditions,
    ],
    availableVolumes: fullVolumes,
  };
}

/**
 * Devuelve la lista unificada de series verificadas (curadas + todo MANGA_CATALOG)
 * garantizando que todas muestren su rango completo de tomos registrados.
 */
export function mergeCatalogWithSeriesGroups(
  curatedGroups: SeriesGroup[],
  catalogItems: CatalogMangaItem[] = MANGA_CATALOG
): SeriesGroup[] {
  const merged = curatedGroups.map((g) => ({
    ...g,
    availableVolumes: [...g.availableVolumes],
  }));

  for (const catItem of catalogItems) {
    const existing = findMatchingSeriesGroup(catItem, merged);
    if (existing) {
      const mergedVolSet = new Set<number>([
        ...existing.availableVolumes,
        ...buildVolumeList(catItem.totalVolumes),
      ]);
      existing.availableVolumes = Array.from(mergedVolSet).sort((a, b) => a - b);
      existing.totalVolumes = Math.max(existing.totalVolumes ?? 0, catItem.totalVolumes);
      existing.publicationStatus = catItem.status;
      existing.aliases = Array.from(
        new Set([...existing.aliases, ...buildTitleVariants(catItem.title, catItem.id)])
      );
    } else {
      merged.push(buildSeriesGroupFromCatalogItem(catItem));
    }
  }
  return merged;
}

/**
 * Construye un SeriesGroup dinámico para cualquier manga buscado fuera del catálogo local
 * cuando el usuario quiere explorar todos sus tomos a la venta y comprar uno específico.
 */
export function buildSeriesGroupFromExternalTitle(options: {
  seriesTitle: string;
  volumeNumber?: number | null;
  author?: string;
  synopsis?: string;
  coverUrl?: string | null;
}): SeriesGroup {
  const cleanTitle = options.seriesTitle.trim();
  const vol = options.volumeNumber && options.volumeNumber >= 0 ? options.volumeNumber : 1;
  const slug = normalizeText(cleanTitle).replace(/\s+/g, '-') || 'manga';
  const seriesId = `ext-${slug}`;

  const item: MangaItem = {
    id: `${seriesId}-${vol}`,
    seriesId,
    seriesTitle: cleanTitle,
    editionName: 'Edición Tankōbon',
    volumeNumber: vol,
    malId: 0,
    title: `${cleanTitle} Vol. ${vol}`,
    japaneseTitle: cleanTitle,
    volumeLabel: `Tomo #${vol}`,
    author: options.author || 'Mangaka oficial',
    genre: 'Shonen',
    subgenre: 'Búsqueda externa',
    editorial: 'Panini',
    format: 'Tomo individual',
    pages: 192,
    cover: options.coverUrl || '',
    accentColor: '#7C3AED',
    badge: 'Catálogo vivo',
    popularity: 50,
    verifiedAt: new Date().toISOString().slice(0, 10),
    synopsis:
      options.synopsis ||
      `Consulta todos los tomos actualmente a la venta de ${cleanTitle}, compara precios en vivo y accede a enlaces directos de compra por tomo.`,
    offers: {
      ES: buildRegionOffersForTitle(cleanTitle, vol, 'ES'),
      MX: buildRegionOffersForTitle(cleanTitle, vol, 'MX'),
      LATAM: buildRegionOffersForTitle(cleanTitle, vol, 'LATAM'),
    },
  };

  return {
    seriesId,
    seriesTitle: cleanTitle,
    japaneseTitle: 'Consulta en vivo',
    author: item.author,
    genre: 'Shonen',
    subgenre: 'Serie externa',
    malId: 0,
    cover: options.coverUrl || '',
    popularity: 50,
    releaseYear: null,
    aliases: buildTitleVariants(cleanTitle),
    items: [item],
    editions: [
      {
        editionName: 'Edición Tankōbon',
        editorial: 'Librerías oficiales',
        format: 'Tomo individual',
        items: [item],
      },
    ],
    availableVolumes: [vol],
  };
}
