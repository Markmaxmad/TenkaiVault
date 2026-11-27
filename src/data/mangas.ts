/**
 * ============================================================================
 * TENKAI VAULT - ARCHIVO CENTRAL DE DATOS (MANGAS, TIENDAS Y GUÍAS)
 * ============================================================================
 * Este archivo concentra todo el catálogo de mangas, precios por región,
 * enlaces de afiliado y guías de compra para que puedas editarlo fácilmente
 * directamente desde GitHub cuando agregues nuevos tomos o tiendas.
 *
 * CÓMO AGREGAR UN NUEVO MANGA:
 * 1. Guarda la portada en la carpeta `public/covers/nombre-manga.jpg`.
 * 2. Copia uno de los objetos del array `MANGAS` y cambia su `id`, `title`,
 *    `cover: "./covers/nombre-manga.jpg"` y sus precios por región (`ES`, `MX`, `LATAM`).
 * 3. Reemplaza el parámetro `tag=` o `afiliado=` en cada `url` por tu ID real.
 * ============================================================================
 */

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
  badge: 'Oferta' | 'Mejor Precio' | '-20%' | '-22%' | '-25%';
  popularity: number;
  synopsis: string;
  offers: Record<RegionCode, StoreOffer[]>;
}

export interface RegionConfig {
  code: RegionCode;
  label: string;
  shortLabel: string;
  flag: string;
  currency: string;
  locale: string;
  storesNote: string;
}

export const REGIONS: Record<RegionCode, RegionConfig> = {
  ES: {
    code: 'ES',
    label: 'España',
    shortLabel: 'España (€)',
    flag: '🇪🇸',
    currency: 'EUR',
    locale: 'es-ES',
    storesNote: 'Tiendas oficiales con envío nacional en España',
  },
  MX: {
    code: 'MX',
    label: 'México',
    shortLabel: 'México (MXN)',
    flag: '🇲🇽',
    currency: 'MXN',
    locale: 'es-MX',
    storesNote: 'Tiendas oficiales y distribuidores en México',
  },
  LATAM: {
    code: 'LATAM',
    label: 'Latinoamérica / USD',
    shortLabel: 'Latam (USD)',
    flag: '🌎',
    currency: 'USD',
    locale: 'en-US',
    storesNote: 'Envíos internacionales a toda Latinoamérica',
  },
};

export function formatPrice(amount: number, region: RegionCode): string {
  const cfg = REGIONS[region];
  if (region === 'ES') {
    return `${amount.toFixed(2).replace('.', ',')} €`;
  }
  if (region === 'MX') {
    return `$${Math.round(amount).toLocaleString('es-MX')} MXN`;
  }
  return `$${amount.toFixed(2)} USD`;
}

export function getBestOffer(manga: MangaItem, region: RegionCode): {
  bestOffer: StoreOffer;
  maxDiscountPct: number;
} {
  const list = manga.offers[region];
  const sorted = [...list].sort((a, b) => a.price - b.price);
  const bestOffer = sorted[0];

  let maxDiscountPct = 0;
  for (const offer of list) {
    if (offer.originalPrice && offer.originalPrice > offer.price) {
      const pct = Math.round(((offer.originalPrice - offer.price) / offer.originalPrice) * 100);
      if (pct > maxDiscountPct) maxDiscountPct = pct;
    }
  }

  return { bestOffer, maxDiscountPct };
}

export const MANGAS: MangaItem[] = [
  {
    id: 'blue-lock-1',
    malId: 114745,
    title: 'Blue Lock',
    japaneseTitle: 'ブルーロック',
    volumeLabel: 'Tomo #1',
    author: 'Muneyuki Kaneshiro & Yusuke Nomura',
    genre: 'Deportes',
    subgenre: 'Fútbol',
    editorial: 'Planeta',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 192,
    cover: './covers/blue-lock.jpg',
    accentColor: '#2563EB',
    badge: 'Oferta',
    popularity: 99,
    synopsis:
      'Tras la eliminación de Japón en el Mundial, 300 jóvenes delanteros son encerrados en unas instalaciones de alto rendimiento donde solo el egoísta definitivo sobrevivirá para liderar la selección.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 6.80,
          originalPrice: 8.50,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.es/s?k=Blue+Lock+1+Planeta+Comic&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 7.65,
          originalPrice: 8.50,
          shipping: 'Recogida gratis en tienda',
          inStock: true,
          url: 'https://www.casadellibro.com/?q=Blue+Lock+1',
        },
        {
          store: 'Norma Comics',
          price: 8.08,
          originalPrice: 8.50,
          shipping: 'Envío 24/48h',
          inStock: true,
          url: 'https://www.normacomics.com/catalogsearch/result/?q=Blue+Lock+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 119,
          originalPrice: 149,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.com.mx/s?k=Blue+Lock+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Mercado Libre',
          price: 128,
          originalPrice: 149,
          shipping: 'Envío Full en 24h',
          inStock: true,
          url: 'https://listado.mercadolibre.com.mx/blue-lock-tomo-1',
        },
        {
          store: 'Panini México',
          price: 149,
          shipping: 'Tienda oficial editorial',
          inStock: true,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Blue+Lock',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 8.90,
          originalPrice: 11.20,
          shipping: 'Envío internacional con seguimiento',
          inStock: true,
          url: 'https://www.buscalibre.com/libros/search?q=Blue+Lock+1',
        },
        {
          store: 'Amazon Global',
          price: 9.80,
          originalPrice: 11.50,
          shipping: 'Importación directa',
          inStock: true,
          url: 'https://www.amazon.com/s?k=Blue+Lock+1+Spanish&tag=tenkaivaultus-20',
        },
        {
          store: 'Mercado Libre',
          price: 10.50,
          shipping: 'Stock local según país',
          inStock: true,
          url: 'https://www.mercadolibre.com/',
        },
      ],
    },
  },
  {
    id: 'haikyu-1',
    malId: 35243,
    title: 'Haikyu!!',
    japaneseTitle: 'ハイキュー!!',
    volumeLabel: 'Tomo #1',
    author: 'Haruichi Furudate',
    genre: 'Deportes',
    subgenre: 'Voleibol',
    editorial: 'Planeta',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 192,
    cover: './covers/haikyu.jpg',
    accentColor: '#EA580C',
    badge: 'Mejor Precio',
    popularity: 97,
    synopsis:
      'Shoyo Hinata descubre su pasión por el voleibol pese a su estatura y jura vengar su primera derrota enfrentándose al prodigio Tobio Kageyama... hasta descubrir que ahora juegan en el mismo equipo.',
    offers: {
      ES: [
        {
          store: 'Casa del Libro',
          price: 6.75,
          originalPrice: 7.95,
          shipping: 'Envío gratis desde 19€',
          inStock: true,
          url: 'https://www.casadellibro.com/?q=Haikyu+1',
        },
        {
          store: 'Amazon ES',
          price: 7.15,
          originalPrice: 7.95,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.es/s?k=Haikyu+1+Planeta+Comic&tag=tenkaivault-21',
        },
        {
          store: 'Fnac ES',
          price: 7.55,
          originalPrice: 7.95,
          shipping: '5% dto. socios',
          inStock: true,
          url: 'https://www.fnac.es/SearchResult/ResultList.aspx?Search=Haikyu+1',
        },
      ],
      MX: [
        {
          store: 'Mercado Libre',
          price: 125,
          originalPrice: 149,
          shipping: 'Envío Full hoy',
          inStock: true,
          url: 'https://listado.mercadolibre.com.mx/haikyu-tomo-1',
        },
        {
          store: 'Amazon MX',
          price: 132,
          originalPrice: 149,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.com.mx/s?k=Haikyu+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Panini México',
          price: 149,
          shipping: 'Edición oficial MX',
          inStock: true,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Haikyu',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 9.20,
          originalPrice: 10.90,
          shipping: 'Despacho asegurado',
          inStock: true,
          url: 'https://www.buscalibre.com/libros/search?q=Haikyu+1',
        },
        {
          store: 'Amazon Global',
          price: 9.95,
          originalPrice: 11.20,
          shipping: 'Envío internacional',
          inStock: true,
          url: 'https://www.amazon.com/s?k=Haikyu+1+Spanish&tag=tenkaivaultus-20',
        },
        {
          store: 'Mercado Libre',
          price: 10.40,
          shipping: 'Disponible en tu región',
          inStock: true,
          url: 'https://www.mercadolibre.com/',
        },
      ],
    },
  },
  {
    id: 'slam-dunk-1',
    malId: 51,
    title: 'Slam Dunk Kanzenban',
    japaneseTitle: 'スラムダンク',
    volumeLabel: 'Ed. Kanzenban #1',
    author: 'Takehiko Inoue',
    genre: 'Deportes',
    subgenre: 'Baloncesto',
    editorial: 'Ivrea',
    format: 'Kanzenban · Gran formato + páginas a color',
    pages: 264,
    cover: './covers/slam-dunk.jpg',
    accentColor: '#DC2626',
    badge: 'Oferta',
    popularity: 98,
    synopsis:
      'Hanamichi Sakuragi, el temido delincuente pelirrojo con récord de rechazos amorosos, se apunta al club de baloncesto del instituto Shohoku para conquistar a Haruko sin saber que descubrirá su verdadero talento.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 12.30,
          originalPrice: 15.00,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.es/s?k=Slam+Dunk+Kanzenban+1+Ivrea&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 13.50,
          originalPrice: 15.00,
          shipping: 'Recogida en 24h',
          inStock: true,
          url: 'https://www.casadellibro.com/?q=Slam+Dunk+Kanzenban+1',
        },
        {
          store: 'Norma Comics',
          price: 14.25,
          originalPrice: 15.00,
          shipping: 'Embalaje reforzado',
          inStock: true,
          url: 'https://www.normacomics.com/catalogsearch/result/?q=Slam+Dunk',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 229,
          originalPrice: 279,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.com.mx/s?k=Slam+Dunk+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Buscalibre MX',
          price: 245,
          originalPrice: 279,
          shipping: 'Envío protegido',
          inStock: true,
          url: 'https://www.buscalibre.com.mx/libros/search?q=Slam+Dunk+1',
        },
        {
          store: 'Mercado Libre',
          price: 259,
          shipping: 'Envío Full 24h',
          inStock: true,
          url: 'https://listado.mercadolibre.com.mx/slam-dunk-manga-1',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 14.50,
          originalPrice: 17.90,
          shipping: 'Envío directo a domicilio',
          inStock: true,
          url: 'https://www.buscalibre.com/libros/search?q=Slam+Dunk+Kanzenban+1',
        },
        {
          store: 'Amazon Global',
          price: 15.90,
          originalPrice: 18.00,
          shipping: 'Edición de lujo importada',
          inStock: true,
          url: 'https://www.amazon.com/s?k=Slam+Dunk+Kanzenban+Spanish&tag=tenkaivaultus-20',
        },
        {
          store: 'Mercado Libre',
          price: 16.50,
          shipping: 'Stock en distribuidores',
          inStock: true,
          url: 'https://www.mercadolibre.com/',
        },
      ],
    },
  },
  {
    id: 'hajime-no-ippo-1',
    malId: 7,
    title: 'Hajime no Ippo',
    japaneseTitle: 'はじめの一歩',
    volumeLabel: 'Tomo #1',
    author: 'George Morikawa',
    genre: 'Deportes',
    subgenre: 'Boxeo',
    editorial: 'Planeta',
    format: 'Edición doble · 2 en 1',
    pages: 384,
    cover: './covers/hajime-no-ippo.jpg',
    accentColor: '#B91C1C',
    badge: 'Mejor Precio',
    popularity: 91,
    synopsis:
      'El tímido estudiante Ippo Makunouchi es rescatado del acoso escolar por el boxeador profesional Takamura. Fascinado por el ring, descubre que posee una pegada demoledora capaz de cambiar su vida.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 14.40,
          originalPrice: 16.95,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.es/s?k=Hajime+no+Ippo+1+Planeta&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 15.25,
          originalPrice: 16.95,
          shipping: 'Envío gratis',
          inStock: true,
          url: 'https://www.casadellibro.com/?q=Hajime+no+Ippo+1',
        },
        {
          store: 'Fnac ES',
          price: 16.10,
          originalPrice: 16.95,
          shipping: '5% dto. socios',
          inStock: true,
          url: 'https://www.fnac.es/SearchResult/ResultList.aspx?Search=Hajime+no+Ippo',
        },
      ],
      MX: [
        {
          store: 'Buscalibre MX',
          price: 299,
          originalPrice: 349,
          shipping: 'Importación Planeta Cómic',
          inStock: true,
          url: 'https://www.buscalibre.com.mx/libros/search?q=Hajime+no+Ippo+1',
        },
        {
          store: 'Amazon MX',
          price: 315,
          originalPrice: 349,
          shipping: 'Envío internacional gratis',
          inStock: true,
          url: 'https://www.amazon.com.mx/s?k=Hajime+no+Ippo+1+Planeta&tag=tenkaivaultmx-20',
        },
        {
          store: 'Mercado Libre',
          price: 339,
          shipping: 'Vendedor verificado',
          inStock: true,
          url: 'https://listado.mercadolibre.com.mx/hajime-no-ippo-manga',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 16.90,
          originalPrice: 19.50,
          shipping: 'Envío con seguimiento',
          inStock: true,
          url: 'https://www.buscalibre.com/libros/search?q=Hajime+no+Ippo+1',
        },
        {
          store: 'Amazon Global',
          price: 18.20,
          originalPrice: 19.90,
          shipping: 'Edición doble española',
          inStock: true,
          url: 'https://www.amazon.com/s?k=Hajime+no+Ippo+1+Planeta&tag=tenkaivaultus-20',
        },
        {
          store: 'Mercado Libre',
          price: 19.40,
          shipping: 'Consultar disponibilidad',
          inStock: true,
          url: 'https://www.mercadolibre.com/',
        },
      ],
    },
  },
  {
    id: 'ao-ashi-1',
    malId: 102256,
    title: 'Ao Ashi',
    japaneseTitle: 'アオアシ',
    volumeLabel: 'Tomo #1',
    author: 'Yugo Kobayashi',
    genre: 'Deportes',
    subgenre: 'Fútbol táctico',
    editorial: 'Norma',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 208,
    cover: './covers/ao-ashi.jpg',
    accentColor: '#0284C7',
    badge: '-22%',
    popularity: 89,
    synopsis:
      'Ashito Aoi es un joven futbolista impulsivo de provincias con una visión periférica prodigiosa del campo. Un ojeador de la cantera del Tokio City Esperion decide apostar todo por su talento en bruto.',
    offers: {
      ES: [
        {
          store: 'Norma Comics',
          price: 7.40,
          originalPrice: 9.50,
          shipping: 'Promo inicio de serie',
          inStock: true,
          url: 'https://www.normacomics.com/catalogsearch/result/?q=Ao+Ashi+1',
        },
        {
          store: 'Amazon ES',
          price: 7.95,
          originalPrice: 9.50,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.es/s?k=Ao+Ashi+1+Norma&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 8.55,
          originalPrice: 9.50,
          shipping: 'Envío 24/48h',
          inStock: true,
          url: 'https://www.casadellibro.com/?q=Ao+Ashi+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 165,
          originalPrice: 210,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.com.mx/s?k=Ao+Ashi+1+Norma&tag=tenkaivaultmx-20',
        },
        {
          store: 'Buscalibre MX',
          price: 179,
          originalPrice: 210,
          shipping: 'Importación España',
          inStock: true,
          url: 'https://www.buscalibre.com.mx/libros/search?q=Ao+Ashi+1',
        },
        {
          store: 'Mercado Libre',
          price: 195,
          shipping: 'Envío asegurado',
          inStock: true,
          url: 'https://listado.mercadolibre.com.mx/ao-ashi-manga',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 9.40,
          originalPrice: 12.00,
          shipping: 'Envío internacional',
          inStock: true,
          url: 'https://www.buscalibre.com/libros/search?q=Ao+Ashi+1',
        },
        {
          store: 'Amazon Global',
          price: 10.50,
          originalPrice: 12.00,
          shipping: 'Stock disponible',
          inStock: true,
          url: 'https://www.amazon.com/s?k=Ao+Ashi+1+Spanish&tag=tenkaivaultus-20',
        },
        {
          store: 'Mercado Libre',
          price: 11.20,
          shipping: 'Distribuidores oficiales',
          inStock: true,
          url: 'https://www.mercadolibre.com/',
        },
      ],
    },
  },
  {
    id: 'one-piece-1',
    malId: 13,
    title: 'One Piece (3 en 1)',
    japaneseTitle: 'ワンピース',
    volumeLabel: 'Pack Inicio Vol. 1-3',
    author: 'Eiichiro Oda',
    genre: 'Shonen',
    subgenre: 'Aventura pirata',
    editorial: 'Planeta',
    format: 'Ómnibus 3 en 1 · Tapa blanda',
    pages: 608,
    cover: './covers/one-piece.jpg',
    accentColor: '#0EA5E9',
    badge: '-25%',
    popularity: 100,
    synopsis:
      'Monkey D. Luffy zarpa hacia el Grand Line en busca del tesoro legendario One Piece para convertirse en el Rey de los Piratas. Esta edición reúne los tres primeros tomos en un único volumen económico.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 12.70,
          originalPrice: 16.95,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.es/s?k=One+Piece+3+en+1+Planeta&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 14.40,
          originalPrice: 16.95,
          shipping: 'Recogida en tienda',
          inStock: true,
          url: 'https://www.casadellibro.com/?q=One+Piece+3+en+1',
        },
        {
          store: 'Fnac ES',
          price: 15.25,
          originalPrice: 16.95,
          shipping: 'Envío 24h',
          inStock: true,
          url: 'https://www.fnac.es/SearchResult/ResultList.aspx?Search=One+Piece+3+en+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 215,
          originalPrice: 285,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.com.mx/s?k=One+Piece+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Mercado Libre',
          price: 235,
          originalPrice: 285,
          shipping: 'Envío Full gratis',
          inStock: true,
          url: 'https://listado.mercadolibre.com.mx/one-piece-3-en-1',
        },
        {
          store: 'Buscalibre MX',
          price: 249,
          originalPrice: 285,
          shipping: 'Stock garantizado',
          inStock: true,
          url: 'https://www.buscalibre.com.mx/libros/search?q=One+Piece+3+en+1',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 14.20,
          originalPrice: 18.90,
          shipping: 'Envío a toda Latinoamérica',
          inStock: true,
          url: 'https://www.buscalibre.com/libros/search?q=One+Piece+3+en+1',
        },
        {
          store: 'Amazon Global',
          price: 15.60,
          originalPrice: 18.90,
          shipping: 'Entrega internacional',
          inStock: true,
          url: 'https://www.amazon.com/s?k=One+Piece+3+en+1+Spanish&tag=tenkaivaultus-20',
        },
        {
          store: 'Mercado Libre',
          price: 16.80,
          shipping: 'Vendedor oficial',
          inStock: true,
          url: 'https://www.mercadolibre.com/',
        },
      ],
    },
  },
  {
    id: 'jujutsu-kaisen-1',
    malId: 113138,
    title: 'Jujutsu Kaisen',
    japaneseTitle: '呪術廻戦',
    volumeLabel: 'Tomo #1',
    author: 'Gege Akutami',
    genre: 'Shonen',
    subgenre: 'Fantasía oscura',
    editorial: 'Norma',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 192,
    cover: './covers/jujutsu-kaisen.jpg',
    accentColor: '#7C3AED',
    badge: 'Mejor Precio',
    popularity: 96,
    synopsis:
      'Para salvar a sus amigos de una maldición letal, Yuji Itadori ingiere el dedo de Sukuna, el Rey de las Maldiciones, convirtiéndose en el recipiente de un poder oscuro y entrando en la Escuela de Hechicería.',
    offers: {
      ES: [
        {
          store: 'Norma Comics',
          price: 7.20,
          originalPrice: 8.50,
          shipping: 'Envío rápido',
          inStock: true,
          url: 'https://www.normacomics.com/catalogsearch/result/?q=Jujutsu+Kaisen+1',
        },
        {
          store: 'Amazon ES',
          price: 7.65,
          originalPrice: 8.50,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.es/s?k=Jujutsu+Kaisen+1+Norma&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 8.07,
          originalPrice: 8.50,
          shipping: 'Stock inmediato',
          inStock: true,
          url: 'https://www.casadellibro.com/?q=Jujutsu+Kaisen+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 118,
          originalPrice: 139,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.com.mx/s?k=Jujutsu+Kaisen+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Panini México',
          price: 129,
          originalPrice: 139,
          shipping: 'Tienda oficial Panini',
          inStock: true,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Jujutsu+Kaisen',
        },
        {
          store: 'Mercado Libre',
          price: 134,
          shipping: 'Envío Full 24h',
          inStock: true,
          url: 'https://listado.mercadolibre.com.mx/jujutsu-kaisen-tomo-1',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 8.75,
          originalPrice: 10.50,
          shipping: 'Envío protegido',
          inStock: true,
          url: 'https://www.buscalibre.com/libros/search?q=Jujutsu+Kaisen+1',
        },
        {
          store: 'Amazon Global',
          price: 9.40,
          originalPrice: 10.50,
          shipping: 'Importación directa',
          inStock: true,
          url: 'https://www.amazon.com/s?k=Jujutsu+Kaisen+1+Spanish&tag=tenkaivaultus-20',
        },
        {
          store: 'Mercado Libre',
          price: 9.90,
          shipping: 'Disponible según país',
          inStock: true,
          url: 'https://www.mercadolibre.com/',
        },
      ],
    },
  },
  {
    id: 'dragon-ball-super-1',
    malId: 89734,
    title: 'Dragon Ball Super',
    japaneseTitle: 'ドラゴンボール超',
    volumeLabel: 'Tomo #1',
    author: 'Akira Toriyama & Toyotarou',
    genre: 'Shonen',
    subgenre: 'Artes marciales',
    editorial: 'Panini',
    format: 'Tankōbon · Edición Serie Roja / Tomo',
    pages: 192,
    cover: './covers/dragon-ball-super.jpg',
    accentColor: '#F59E0B',
    badge: 'Oferta',
    popularity: 94,
    synopsis:
      'Tras la derrota de Majin Boo, la paz en la Tierra dura poco: Bills, el Dios de la Destrucción, despierta de su letargo buscando al legendario Super Saiyan Dios en una nueva era de torneos multiversales.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 6.75,
          originalPrice: 8.50,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.es/s?k=Dragon+Ball+Super+1+Planeta&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 7.65,
          originalPrice: 8.50,
          shipping: 'Recogida en tienda',
          inStock: true,
          url: 'https://www.casadellibro.com/?q=Dragon+Ball+Super+1',
        },
        {
          store: 'Fnac ES',
          price: 7.95,
          originalPrice: 8.50,
          shipping: 'Envío 24/48h',
          inStock: true,
          url: 'https://www.fnac.es/SearchResult/ResultList.aspx?Search=Dragon+Ball+Super+1',
        },
      ],
      MX: [
        {
          store: 'Panini México',
          price: 112,
          originalPrice: 139,
          shipping: 'Oferta tienda oficial',
          inStock: true,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Dragon+Ball+Super',
        },
        {
          store: 'Amazon MX',
          price: 119,
          originalPrice: 139,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.com.mx/s?k=Dragon+Ball+Super+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Mercado Libre',
          price: 129,
          shipping: 'Envío Full',
          inStock: true,
          url: 'https://listado.mercadolibre.com.mx/dragon-ball-super-tomo-1',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 8.50,
          originalPrice: 10.60,
          shipping: 'Envío a toda la región',
          inStock: true,
          url: 'https://www.buscalibre.com/libros/search?q=Dragon+Ball+Super+1',
        },
        {
          store: 'Amazon Global',
          price: 9.25,
          originalPrice: 10.60,
          shipping: 'Stock inmediato',
          inStock: true,
          url: 'https://www.amazon.com/s?k=Dragon+Ball+Super+1+Spanish&tag=tenkaivaultus-20',
        },
        {
          store: 'Mercado Libre',
          price: 9.80,
          shipping: 'Distribuidores autorizados',
          inStock: true,
          url: 'https://www.mercadolibre.com/',
        },
      ],
    },
  },
  {
    id: 'chainsaw-man-1',
    malId: 116778,
    title: 'Chainsaw Man',
    japaneseTitle: 'チェンソーマン',
    volumeLabel: 'Tomo #1',
    author: 'Tatsuki Fujimoto',
    genre: 'Shonen',
    subgenre: 'Acción sobrenatural',
    editorial: 'Ivrea',
    format: 'Tankōbon · Edición con páginas a color',
    pages: 192,
    cover: './covers/chainsaw-man.jpg',
    accentColor: '#84CC16',
    badge: 'Mejor Precio',
    popularity: 95,
    synopsis:
      'Denji malvive cazando demonios junto a Pochita para saldar las deudas heredadas de su padre. Tras una traición mortal, ambos se fusionan en un ser híbrido con motosierras capaz de despedazar cualquier amenaza.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 7.35,
          originalPrice: 9.00,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.es/s?k=Chainsaw+Man+1+Norma&tag=tenkaivault-21',
        },
        {
          store: 'Norma Comics',
          price: 7.90,
          originalPrice: 9.00,
          shipping: 'Envío 24h',
          inStock: true,
          url: 'https://www.normacomics.com/catalogsearch/result/?q=Chainsaw+Man+1',
        },
        {
          store: 'Casa del Libro',
          price: 8.55,
          originalPrice: 9.00,
          shipping: 'Stock en librería',
          inStock: true,
          url: 'https://www.casadellibro.com/?q=Chainsaw+Man+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 122,
          originalPrice: 149,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.com.mx/s?k=Chainsaw+Man+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Mercado Libre',
          price: 129,
          originalPrice: 149,
          shipping: 'Envío Full hoy',
          inStock: true,
          url: 'https://listado.mercadolibre.com.mx/chainsaw-man-tomo-1',
        },
        {
          store: 'Panini México',
          price: 149,
          shipping: 'Edición oficial MX',
          inStock: true,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Chainsaw+Man',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 8.95,
          originalPrice: 11.00,
          shipping: 'Edición Ivrea / Panini',
          inStock: true,
          url: 'https://www.buscalibre.com/libros/search?q=Chainsaw+Man+1',
        },
        {
          store: 'Amazon Global',
          price: 9.75,
          originalPrice: 11.00,
          shipping: 'Envío rápido',
          inStock: true,
          url: 'https://www.amazon.com/s?k=Chainsaw+Man+1+Spanish&tag=tenkaivaultus-20',
        },
        {
          store: 'Mercado Libre',
          price: 10.20,
          shipping: 'Stock local',
          inStock: true,
          url: 'https://www.mercadolibre.com/',
        },
      ],
    },
  },
  {
    id: 'my-hero-academia-1',
    malId: 75989,
    title: 'My Hero Academia',
    japaneseTitle: '僕のヒーローアカデミア',
    volumeLabel: 'Tomo #1',
    author: 'Kohei Horikoshi',
    genre: 'Shonen',
    subgenre: 'Superhéroes',
    editorial: 'Panini',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 192,
    cover: './covers/my-hero-academia.jpg',
    accentColor: '#10B981',
    badge: '-20%',
    popularity: 93,
    synopsis:
      'En un mundo donde el 80% de la población nace con dones sobrehumanos, Izuku Midoriya sueña con ingresar en la Academia U.A. pese a no tener poderes... hasta heredar el legendario One For All.',
    offers: {
      ES: [
        {
          store: 'Casa del Libro',
          price: 6.40,
          originalPrice: 8.00,
          shipping: 'Envío gratis desde 19€',
          inStock: true,
          url: 'https://www.casadellibro.com/?q=My+Hero+Academia+1',
        },
        {
          store: 'Amazon ES',
          price: 6.80,
          originalPrice: 8.00,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.es/s?k=My+Hero+Academia+1+Planeta&tag=tenkaivault-21',
        },
        {
          store: 'Fnac ES',
          price: 7.60,
          originalPrice: 8.00,
          shipping: '5% dto. socios',
          inStock: true,
          url: 'https://www.fnac.es/SearchResult/ResultList.aspx?Search=My+Hero+Academia+1',
        },
      ],
      MX: [
        {
          store: 'Panini México',
          price: 111,
          originalPrice: 139,
          shipping: 'Descuento oficial -20%',
          inStock: true,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=My+Hero+Academia',
        },
        {
          store: 'Amazon MX',
          price: 119,
          originalPrice: 139,
          shipping: 'Envío gratis Prime',
          inStock: true,
          url: 'https://www.amazon.com.mx/s?k=My+Hero+Academia+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Mercado Libre',
          price: 129,
          shipping: 'Envío Full 24h',
          inStock: true,
          url: 'https://listado.mercadolibre.com.mx/my-hero-academia-1',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 8.40,
          originalPrice: 10.50,
          shipping: 'Envío internacional',
          inStock: true,
          url: 'https://www.buscalibre.com/libros/search?q=My+Hero+Academia+1',
        },
        {
          store: 'Amazon Global',
          price: 9.10,
          originalPrice: 10.50,
          shipping: 'Entrega estimada 5 días',
          inStock: true,
          url: 'https://www.amazon.com/s?k=My+Hero+Academia+1+Spanish&tag=tenkaivaultus-20',
        },
        {
          store: 'Mercado Libre',
          price: 9.70,
          shipping: 'Stock disponible',
          inStock: true,
          url: 'https://www.mercadolibre.com/',
        },
      ],
    },
  },
];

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

export const BUYING_GUIDES: BuyingGuide[] = [
  {
    id: 'empezar-spokon',
    number: '01',
    category: 'Guía Spokon',
    readTime: '4 min de lectura',
    title: 'Por dónde empezar en el manga de deportes',
    excerpt:
      'Del vértigo táctico de Blue Lock y Ao Ashi a la épica clásica de Slam Dunk y Haikyu!!: elige tu puerta de entrada ideal según el ritmo que buscas.',
    recommendedGenre: 'Deportes',
    sections: [
      {
        heading: '1. Si buscas adrenalina moderna y ritmo imparable',
        body: 'Las series actuales de deportes eliminan las introducciones lentas y apuestan por duelos psicológicos intensos desde el primer capítulo.',
        bullets: [
          'Blue Lock (Fútbol): perfecto si disfrutas de la tensión estilo battle royale, ego desbordante y un dibujo cinematográfico.',
          'Haikyu!! (Voleibol): el equilibrio definitivo entre táctica deportiva, humor en equipo y clímax que ponen la piel de gallina.',
        ],
      },
      {
        heading: '2. Si prefieres realismo táctico o clásicos atemporales',
        body: 'Para lectores que disfrutan entendiendo la estrategia real del deporte y la evolución física paso a paso.',
        bullets: [
          'Ao Ashi (Fútbol juvenil): profundiza en formación, posicionamiento y visión de juego profesional.',
          'Slam Dunk (Baloncesto): obra maestra absoluta en formato Kanzenban con páginas a color y uno de los mejores arcos finales del manga.',
          'Hajime no Ippo (Boxeo): ideal si buscas combates viscerales y superación clásica en edición doble 2 en 1.',
        ],
      },
    ],
    proTip:
      'Consejo Tenkai: Antes de comprar 10 tomos seguidos, adquiere el Tomo #1 o una edición 2 en 1 / Kanzenban comparando el envío gratuito para probar el tono de la obra.',
  },
  {
    id: 'tankobon-vs-kanzenban',
    number: '02',
    category: 'Ediciones y Formatos',
    readTime: '5 min de lectura',
    title: 'Diferencias entre ediciones (Tankōbon vs Kanzenban)',
    excerpt:
      'Tamaño, gramaje del papel, páginas a color y coste por capítulo: todo lo que debes saber antes de invertir en tu estantería.',
    recommendedGenre: 'Todos',
    sections: [
      {
        heading: 'Tankōbon: el estándar ágil y económico',
        body: 'Es el formato clásico japonés (aprox. 11,5 × 17,5 cm) de unas 192 páginas en blanco y negro con sobrecubierta.',
        bullets: [
          'Precio más accesible por tomo individual (7 € – 9 € o $119 – $149 MXN).',
          'Ligero para leer en transporte público y ocupa menos profundidad en la estantería.',
          'Ejemplos: Blue Lock, Jujutsu Kaisen, Chainsaw Man, My Hero Academia.',
        ],
      },
      {
        heading: 'Kanzenban y Ómnibus (3 en 1): lujo frente a ahorro',
        body: 'Cuando una serie termina o alcanza estatus de culto, las editoriales lanzan reediciones especiales con mejor conservación o packs de ahorro.',
        bullets: [
          'Kanzenban (ej. Slam Dunk): formato grande A5, papel blanco de alto gramaje, páginas a color originales restauradas y portadas exclusivas.',
          'Ómnibus 3 en 1 (ej. One Piece): reúne tres tomos estándar en uno solo, reduciendo hasta un 40% el precio por capítulo frente a comprarlos sueltos.',
        ],
      },
    ],
    proTip:
      'Consejo Tenkai: Si coleccionas series largas (+40 tomos como One Piece o Hajime no Ippo), las ediciones 2 en 1 o 3 en 1 ahorran cientos de euros o miles de pesos.',
  },
  {
    id: 'comprar-originales-mejor-precio',
    number: '03',
    category: 'Ahorro Inteligente',
    readTime: '3 min de lectura',
    title: 'Cómo comprar mangas originales al mejor precio en tu país',
    excerpt:
      'Cómo evitar ediciones piratas, aprovechar packs de lanzamiento y elegir la tienda correcta en España, México o Latinoamérica.',
    recommendedGenre: 'Shonen',
    sections: [
      {
        heading: 'Cómo detectar copias piratas al instante',
        body: 'En marketplaces abiertos circulan impresiones no autorizadas con papel gris fino, lomos descentrados y ausencia de licencia editorial.',
        bullets: [
          'Verifica siempre el sello editorial oficial en portada y lomo: Planeta Cómic, Norma Editorial, Ivrea o Panini Manga.',
          'Comprueba que el vendedor sea la propia tienda oficial (Amazon, Casa del Libro, Panini México, Buscalibre) y no terceros sin reseñas.',
        ],
      },
      {
        heading: 'Estrategias de compra según tu región',
        body: 'Los márgenes y costes de envío cambian drásticamente según dónde compres.',
        bullets: [
          'España: las librerías suelen respetar el 5% legal máximo de descuento, pero Amazon ES y packs promocionales aplican hasta un 20–25% en tomos seleccionados.',
          'México: combina preventas de Panini México con cupones bancarios en Amazon MX y envíos Full de Mercado Libre.',
          'Latinoamérica: Buscalibre y Amazon Global evitan sobrecostes aduaneros sorpresa al incluir envío consolidado.',
        ],
      },
    ],
    proTip:
      'Consejo Tenkai: Usa el selector de país en la barra superior de Tenkai Vault para comparar en segundos si te conviene comprar localmente o importar un pack.',
  },
];
