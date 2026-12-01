import { CatalogMangaItem, MANGA_CATALOG } from '../data/mangaCatalog';
import { SERIES_ALIASES } from '../data/mangas.js';
import { getCachedCatalogBookCover } from '../services/coverService';
import { buildVolumePurchaseLinks } from '../services/priceService';
import { Genre, MangaItem, RegionCode, StoreOffer } from '../types/manga';
import { normalizeText, SeriesGroup } from './mangaSearch';

function mapCategoryToGenre(category: CatalogMangaItem['category']): Genre {
  if (category === 'Deportes') return 'Deportes';
  if (category === 'Comedia Romántica') return 'Comedia romántica';
  return 'Shonen';
}

function buildTitleVariants(rawTitle: string): string[] {
  const withoutParens = rawTitle.replace(/\s*\([^)]*\)/g, '').trim();
  const parenMatch = rawTitle.match(/\(([^)]+)\)/);
  const parenPart = parenMatch?.[1]?.trim() || '';
  const variants = [
    rawTitle,
    withoutParens,
    withoutParens.replace(/×/g, 'x'),
    parenPart,
  ].filter((t) => t.length >= 2);
  return Array.from(new Set(variants));
}

function buildRegionOffersForTitle(
  seriesTitle: string,
  volumeNumber: number,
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
  const variants = buildTitleVariants(catalogItem.title).map(normalizeText);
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
 * Convierte un elemento de MANGA_CATALOG (50 mangas) en un SeriesGroup completo
 * para abrir su ficha dedicada con selector de tomos en vivo y enlaces por tienda.
 */
export function buildSeriesGroupFromCatalogItem(
  item: CatalogMangaItem
): SeriesGroup {
  const cleanTitle = item.title.replace(/\s*\([^)]*\)/g, '').trim();
  const variants = buildTitleVariants(item.title);
  const cachedCover = getCachedCatalogBookCover(item.id) || '';
  const genre = mapCategoryToGenre(item.category);
  const seriesId = `catalog-${item.id}`;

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
    editorial: 'Panini',
    format: 'Tomo individual',
    pages: 192,
    cover: cachedCover,
    accentColor: '#7C3AED',
    badge: item.salesBadge,
    popularity: 100 - item.id,
    verifiedAt: new Date().toISOString().slice(0, 10),
    synopsis: `Explora los tomos a la venta de ${item.title} (${item.creator}). Selecciona el volumen exacto que buscas para ver su portada oficial, comprobar precios en vivo y abrir enlaces directos de compra.`,
    offers: {
      ES: buildRegionOffersForTitle(cleanTitle, 1, 'ES'),
      MX: buildRegionOffersForTitle(cleanTitle, 1, 'MX'),
      LATAM: buildRegionOffersForTitle(cleanTitle, 1, 'LATAM'),
    },
  };

  return {
    seriesId,
    seriesTitle: item.title,
    japaneseTitle: item.salesBadge,
    author: item.creator,
    genre,
    subgenre: item.category,
    malId: 0,
    cover: cachedCover,
    popularity: 100 - item.id,
    releaseYear: null,
    aliases: variants,
    items: [baseItem],
    editions: [
      {
        editionName: 'Edición Tankōbon',
        editorial: 'Editorial oficial',
        format: 'Tomo individual',
        items: [baseItem],
      },
    ],
    availableVolumes: [1],
  };
}

/**
 * Devuelve la lista unificada de series verificadas (18 series curadas + el resto de los 50 de MANGA_CATALOG)
 * para que todas se puedan buscar, abrir en MangaDetailView y seleccionar cualquier tomo.
 */
export function mergeCatalogWithSeriesGroups(
  curatedGroups: SeriesGroup[],
  catalog50: CatalogMangaItem[] = MANGA_CATALOG
): SeriesGroup[] {
  const merged = [...curatedGroups];
  for (const catItem of catalog50) {
    const existing = findMatchingSeriesGroup(catItem, curatedGroups);
    if (!existing) {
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
