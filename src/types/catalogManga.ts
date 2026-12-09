export type StoreKey = 'buscalibre' | 'amazon' | 'mercadolibre';

export interface StoreFixedOffer {
  precio: number;
  url: string;
}

export interface CatalogMangaEntry {
  id: number | string;
  titulo: string;
  tomo: number | string;
  editorial: string;
  portada: string;
  isbn13?: string;
  tiendas: {
    buscalibre: StoreFixedOffer;
    amazon: StoreFixedOffer;
    mercadolibre: StoreFixedOffer;
  };
}
