export type RegionCode = 'ES' | 'MX' | 'LATAM';
export type Genre = 'Deportes' | 'Shonen';
export type Editorial = 'Panini' | 'Ivrea' | 'Norma' | 'Planeta';

export interface StoreOffer {
  store: string;
  price: number;
  originalPrice?: number;
  /** Coste de envío numérico si se conoce (0 = envío gratis); null si depende del pedido o zona */
  shippingCost: number | null;
  shipping: string;
  inStock: boolean;
  verifiedAt: string;
  url: string;
}

export interface MangaItem {
  id: string;
  seriesId: string;
  seriesTitle: string;
  editionName: string;
  volumeNumber: number;
  malId: number;
  title: string;
  japaneseTitle: string;
  volumeLabel: string;
  author: string;
  genre: Genre;
  subgenre: string;
  editorial: Editorial;
  format: string;
  pages: number;
  cover: string;
  accentColor: string;
  badge: string;
  popularity: number;
  verifiedAt: string;
  synopsis: string;
  offers: Record<RegionCode, StoreOffer[]>;
}

export interface BuyingGuide {
  id: string;
  number: string;
  category: string;
  readTime: string;
  title: string;
  excerpt: string;
  recommendedGenre: Genre | 'Todos';
  sections: {
    heading: string;
    body: string;
    bullets?: string[];
  }[];
  proTip: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  isDemo?: boolean;
}

export interface SavedMangaRecord {
  id: string;
  user_id: string;
  manga_id: string;
  manga_title: string;
  cover_url: string;
  region: RegionCode;
  created_at: string;
}

export interface GroundedStoreOffer {
  store: string;
  priceText: string;
  priceVerified: boolean;
  shipping: string;
  inStock: boolean | null;
  buyUrl: string;
  isDirectGrounded: boolean;
}

export interface GroundedMangaResult {
  id: string;
  seriesTitle: string;
  volumeNumber: number | null;
  volumeLabel: string;
  author: string;
  genre: string;
  editorialEs: string;
  totalVolumes: string;
  editionType: string;
  synopsis: string;
  updatedPriceSummary: string;
  bestPriceText: string;
  coverUrl: string | null;
  fallbackCoverUrl: string | null;
  stores: GroundedStoreOffer[];
}

export interface GroundedSource {
  title: string;
  url: string;
}

export interface MangaSearchResult {
  query: string;
  summary: string;
  results: GroundedMangaResult[];
  relatedQueries: string[];
  sources: GroundedSource[];
  region: RegionCode;
  updatedAt: string;
  isDemoMode: boolean;
  demoReason?: string;
}
