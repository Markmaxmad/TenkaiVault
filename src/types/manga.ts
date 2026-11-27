export type RegionCode = 'ES' | 'MX' | 'LATAM';
export type Genre = 'Deportes' | 'Shonen';
export type Editorial = 'Panini' | 'Ivrea' | 'Norma' | 'Planeta';

export interface StoreOffer {
  store: string;
  price: number;
  originalPrice?: number;
  shipping: string;
  inStock: boolean;
  url: string;
}

export interface MangaItem {
  id: string;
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
