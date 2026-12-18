export type RegionCode = 'ES' | 'MX' | 'LATAM';
export type Genre =
  | 'Deportes'
  | 'Shonen'
  | 'Comedia romántica'
  | 'Seinen'
  | 'Shōjo'
  | 'Acción / Fantasía';
export type Editorial =
  | 'Norma'
  | 'Planeta'
  | 'Ivrea'
  | 'Panini'
  | 'Milky Way'
  | 'Distrito Manga'
  | 'Devir'
  | 'Importación';
export type FormatFilter =
  | 'Todos'
  | 'Tomo individual'
  | 'Pack inicio'
  | 'Box Set'
  | 'Edición coleccionista';
export type BudgetFilter = 'all' | 'budget' | 'mid';

export interface BannerSlide {
  id: string;
  imageUrl: string;
  fallbackUrl: string;
  caption: string;
  sourceLabel: string;
  badgeLabel: string;
}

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
  medium?: 'physical' | 'digital';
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
  isbn13?: string;
  offers: Record<RegionCode, StoreOffer[]>;
}

export interface SeriesMetadata {
  releaseYear: number;
  publicationStatus: 'En emisión' | 'En publicación' | 'Finalizado' | 'En pausa';
  totalVolumesLabel: string;
  communityScore: number;
  starterGuide: string;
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

export interface VaultSyncIssue {
  code:
    | 'table_missing'
    | 'schema_mismatch'
    | 'rls_denied'
    | 'session_expired'
    | 'network_error'
    | 'cloud_error'
    | string;
  message: string;
  tableName?: string;
  rawMessage?: string;
}

export interface SavedMangaRecord {
  id: string;
  user_id: string;
  manga_id: string;
  manga_title: string;
  cover_url: string;
  region: RegionCode;
  created_at: string;
  expires_at?: string | null;
  _localFallback?: boolean;
  _syncIssue?: VaultSyncIssue | null;
}

export interface StockAlertRecord {
  id: string;
  manga_id: string;
  manga_title: string;
  edition_name: string;
  volume_label: string;
  region: RegionCode;
  email: string;
  created_at: string;
  _localFallback?: boolean;
  _syncIssue?: VaultSyncIssue | null;
}

export interface GroundedStoreOffer {
  store: string;
  priceText: string;
  priceVerified: boolean;
  shipping: string;
  inStock: boolean | null;
  buyUrl: string;
  isDirectGrounded: boolean;
  medium?: 'physical' | 'digital';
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
  fallbackCoverUrls?: string[];
  isSeriesCoverFallback?: boolean;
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
