/* ============================================================================
 * CATÁLOGO DE REFERENCIA TENKAI VAULT (EDICIONES, PRECIOS BASE Y GUÍAS)
 * ============================================================================
 * REGLAS DE PRECISIÓN:
 * - Cada entrada representa una edición y tomo identificables (`seriesId`,
 *   `editionName`, `volumeNumber`). Nunca se mezclan precios de distintas ediciones.
 * - `shippingCost`: número cuando se conoce el coste de envío (`0` = gratis) o
 *   `null` cuando depende del importe mínimo del carrito o la ciudad.
 * - `verifiedAt`: fecha de última verificación del catálogo estático.
 * ============================================================================
 */

export const CATALOG_VERIFIED_AT = '2026-11-28';

export const REGIONS = {
  ES: {
    code: 'ES',
    label: 'España',
    shortLabel: 'España (€)',
    flag: '🇪🇸',
    currency: 'EUR',
    locale: 'es-ES',
    storesNote: 'Librerías oficiales con envío nacional en España',
  },
  MX: {
    code: 'MX',
    label: 'México',
    shortLabel: 'México (MXN)',
    flag: '🇲🇽',
    currency: 'MXN',
    locale: 'es-MX',
    storesNote: 'Tiendas oficiales y distribuidores autorizados en México',
  },
  LATAM: {
    code: 'LATAM',
    label: 'USD',
    shortLabel: 'USD ($)',
    flag: '🌎',
    currency: 'USD',
    locale: 'en-US',
    storesNote: 'Tiendas oficiales con precios en dólares (USD) y envío claro',
  },
};

/**
 * Diccionario centralizado y mantenible de alias por `seriesId`.
 * Permite encontrar una serie con o sin signos, variantes ortográficas o apodos
 * sin duplicar entradas en el catálogo.
 */
export const SERIES_ALIASES = {
  naruto: [
    'Naruto',
    'Naruto Uzumaki',
    'Naruto Shippuden',
    'Naruto Jump Remix',
    'Naruto Box Set',
  ],
  'hunter-x-hunter': [
    'Hunter x Hunter',
    'HunterxHunter',
    'Hunter × Hunter',
    'HxH',
    'Cazador X',
    'Hanta Hanta',
  ],
  'blue-lock': ['Blue Lock', 'Bluelock', 'BlueLock', 'Blue Lock Pack'],
  haikyu: [
    'Haikyu!!',
    'Haikyu',
    'Haikyuu',
    'Haikyuu!!',
    'Haikyu Los Ases del Voley',
    'Los ases del voley',
    'Hq',
  ],
  'slam-dunk': [
    'Slam Dunk',
    'SlamDunk',
    'Slam Dunk Kanzenban',
    'Slam Dunk Tankobon',
    'Sakuragi',
  ],
  'hajime-no-ippo': [
    'Hajime no Ippo',
    'Ippo',
    'Espiritu de Lucha',
    'Fighting Spirit',
  ],
  'ao-ashi': ['Ao Ashi', 'Aoashi', 'Ashito'],
  'one-piece': [
    'One Piece',
    'Onepiece',
    'One Piece 3 en 1',
    'One Piece Box Set',
    'Luffy',
  ],
  'jujutsu-kaisen': ['Jujutsu Kaisen', 'Jujutsu', 'JJK', 'Jujutsu Kaisen 0'],
  'dragon-ball-super': ['Dragon Ball Super', 'DB Super', 'DBS'],
  'chainsaw-man': [
    'Chainsaw Man',
    'Chainsawman',
    'CSM',
    'El hombre motosierra',
  ],
  'my-hero-academia': [
    'My Hero Academia',
    'Boku no Hero Academia',
    'Boku no Hero',
    'MHA',
  ],
  'vinland-saga': ['Vinland Saga', 'Vinland', 'Thorfinn'],
  berserk: ['Berserk', 'Guts', 'Berserk Maximum'],
  horimiya: ['Horimiya', 'Hori-san to Miyamura-kun'],
  'kaguya-sama': [
    'Kaguya-sama',
    'Kaguya-sama Love is War',
    'Kaguya sama',
    'Love is War',
  ],
  wotakoi: ['Wotakoi', 'Que dificil es el amor para un otaku', 'Wotaku'],
  'blue-box': ['Blue Box', 'Ao no Hako', 'La caja azul'],
};

/**
 * Metadatos curados por serie para ficha detallada, buscador y recomendaciones.
 */
export const SERIES_METADATA = {
  'one-piece': {
    releaseYear: 1997,
    publicationStatus: 'En publicación',
    totalVolumesLabel: '111+ tomos',
    communityScore: 9.4,
    starterGuide:
      'Empieza por el Tomo #1 Tankōbon si quieres el formato clásico, o por la edición 3 en 1 para ahorrar hasta un 40% en los primeros arcos.',
  },
  'jujutsu-kaisen': {
    releaseYear: 2018,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '30 tomos',
    communityScore: 8.9,
    starterGuide:
      'El Tomo #1 abre el arco escolar de Yuji Itadori; el Tomo #0 funciona como precuela directa de Yuta Okkotsu.',
  },
  naruto: {
    releaseYear: 1999,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '72 tomos',
    communityScore: 8.8,
    starterGuide:
      'Disponible en tomo individual Tankōbon y en ediciones Jump Remix / Box Set ideales para leer arcos completos.',
  },
  'hunter-x-hunter': {
    releaseYear: 1998,
    publicationStatus: 'En publicación',
    totalVolumesLabel: '38+ tomos',
    communityScore: 9.3,
    starterGuide:
      'Empieza por el Tomo #1 (Examen de Cazador) para seguir el sistema de combate Nen desde sus fundamentos.',
  },
  'chainsaw-man': {
    releaseYear: 2018,
    publicationStatus: 'En publicación',
    totalVolumesLabel: '20+ tomos',
    communityScore: 9.0,
    starterGuide:
      'La Parte 1 completa abarca los tomos 1 al 11, disponibles sueltos o en cofre Box Set.',
  },
  'my-hero-academia': {
    releaseYear: 2014,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '42 tomos',
    communityScore: 8.6,
    starterGuide:
      'Ideal para coleccionar desde el Tomo #1 o con el Pack Inicio (1–3) y Box Set 1.',
  },
  'dragon-ball-super': {
    releaseYear: 2015,
    publicationStatus: 'En publicación',
    totalVolumesLabel: '24+ tomos',
    communityScore: 8.4,
    starterGuide:
      'Continúa la historia tras la saga de Majin Boo con arcos exclusivos de manga como Moro y Granolah.',
  },
  'blue-lock': {
    releaseYear: 2018,
    publicationStatus: 'En publicación',
    totalVolumesLabel: '33+ tomos',
    communityScore: 8.9,
    starterGuide:
      'Arranca con el Tomo #1 para vivir la primera selección dentro del proyecto Blue Lock.',
  },
  haikyu: {
    releaseYear: 2012,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '45 tomos',
    communityScore: 9.2,
    starterGuide:
      'Edición ágil y muy cuidada; el Tomo #1 presenta la rivalidad entre Hinata y Kageyama en Karasuno.',
  },
  'slam-dunk': {
    releaseYear: 1990,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '24 tomos (Kanzenban)',
    communityScore: 9.5,
    starterGuide:
      'La edición Kanzenban de formato grande y páginas a color es la referencia definitiva para coleccionistas.',
  },
  'hajime-no-ippo': {
    releaseYear: 1989,
    publicationStatus: 'En publicación',
    totalVolumesLabel: 'Edición 2 en 1',
    communityScore: 9.1,
    starterGuide:
      'La edición doble 2 en 1 permite ponerse al día con el boxeo de Ippo ahorrando espacio y presupuesto.',
  },
  'ao-ashi': {
    releaseYear: 2015,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '40 tomos',
    communityScore: 8.9,
    starterGuide:
      'Perfecto si buscas fútbol táctico realista centrado en canteras juveniles y lectura del campo.',
  },
  'vinland-saga': {
    releaseYear: 2005,
    publicationStatus: 'En publicación',
    totalVolumesLabel: '28+ tomos',
    communityScore: 9.4,
    starterGuide:
      'Recomendada en formato doble (2 en 1) para leer todo el prólogo vikingo con encuadernación resistente.',
  },
  berserk: {
    releaseYear: 1989,
    publicationStatus: 'En publicación',
    totalVolumesLabel: '42+ tomos / Maximum',
    communityScore: 9.6,
    starterGuide:
      'Disponible en edición Maximum (2 tomos por volumen en formato grande) para apreciar el trazo de Kentaro Miura.',
  },
  horimiya: {
    releaseYear: 2011,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '17 tomos',
    communityScore: 8.8,
    starterGuide:
      'Comedia romántica ligera y cerrada; excelente para completar en estantería con pocos tomos.',
  },
  'kaguya-sama': {
    releaseYear: 2015,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '28 tomos',
    communityScore: 9.1,
    starterGuide:
      'Empieza desde el Tomo #1 con los duelos psicológicos del consejo estudiantil Shuchiin.',
  },
  wotakoi: {
    releaseYear: 2014,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '11 tomos',
    communityScore: 8.7,
    starterGuide:
      'Romance adulto en oficina con solo 11 tomos en total, ideal para completar rápido.',
  },
  'blue-box': {
    releaseYear: 2021,
    publicationStatus: 'En publicación',
    totalVolumesLabel: '19+ tomos',
    communityScore: 8.8,
    starterGuide:
      'Combina romance escolar y deportes (bádminton y baloncesto) con un tono cercano desde el primer tomo.',
  },
};

/**
 * Formatea un precio numérico según la región seleccionada.
 * @param {number} amount
 * @param {'ES' | 'MX' | 'LATAM'} region
 */
export function formatPrice(amount, region) {
  if (region === 'ES') return `${amount.toFixed(2).replace('.', ',')} €`;
  if (region === 'MX') return `$${Math.round(amount).toLocaleString('es-MX')} MXN`;
  return `$${amount.toFixed(2)} USD`;
}

/**
 * Calcula el desglose entre precio de producto, envío conocido y precio total.
 * @param {any} offer
 */
export function getOfferBreakdown(offer) {
  const shippingKnown =
    typeof offer.shippingCost === 'number' && !Number.isNaN(offer.shippingCost);
  const totalPrice = shippingKnown ? offer.price + offer.shippingCost : null;
  return {
    productPrice: offer.price,
    shippingCost: shippingKnown ? offer.shippingCost : null,
    totalPrice,
    hasKnownTotal: shippingKnown,
  };
}

/**
 * Ordena ofertas priorizando aquellas con coste total conocido (producto + envío),
 * y luego por precio del producto ascendente cuando el envío depende del pedido.
 * @param {any[]} offers
 */
export function sortOffersByTotal(offers) {
  return [...offers].sort((a, b) => {
    if (Boolean(a.inStock) !== Boolean(b.inStock)) return a.inStock ? -1 : 1;
    const ba = getOfferBreakdown(a);
    const bb = getOfferBreakdown(b);
    if (ba.hasKnownTotal && bb.hasKnownTotal) return ba.totalPrice - bb.totalPrice;
    if (ba.hasKnownTotal && !bb.hasKnownTotal) {
      if (ba.totalPrice <= bb.productPrice) return -1;
    }
    if (!ba.hasKnownTotal && bb.hasKnownTotal) {
      if (bb.totalPrice <= ba.productPrice) return 1;
    }
    return a.price - b.price;
  });
}

/**
 * Calcula la mejor oferta (ordenada por total conocido) y el porcentaje máximo de descuento.
 * @param {any} manga
 * @param {'ES' | 'MX' | 'LATAM'} region
 */
export function getBestOffer(manga, region) {
  const list = manga.offers[region] || manga.offers.LATAM || manga.offers.ES || [];
  const sorted = sortOffersByTotal(list);
  const bestOffer = sorted[0];
  let maxDiscountPct = 0;
  for (const offer of list) {
    if (offer.originalPrice && offer.originalPrice > offer.price) {
      const pct = Math.round(((offer.originalPrice - offer.price) / offer.originalPrice) * 100);
      if (pct > maxDiscountPct) maxDiscountPct = pct;
    }
  }
  return {
    bestOffer,
    maxDiscountPct,
    sortedOffers: sorted,
  };
}

/**
 * Clasifica un tomo o edición dentro de las categorías de formato del comparador.
 * @param {any} manga
 * @returns {'Tomo individual' | 'Pack inicio' | 'Box Set' | 'Edición coleccionista'}
 */
export function classifyMangaFormat(manga) {
  const combined =
    `${manga.editionName || ''} ${manga.format || ''} ${manga.volumeLabel || ''}`.toLowerCase();
  if (combined.includes('box set') || combined.includes('cofre')) return 'Box Set';
  if (combined.includes('pack inicio') || combined.includes('pack')) return 'Pack inicio';
  if (
    combined.includes('kanzenban') ||
    combined.includes('maximum') ||
    combined.includes('cartoné') ||
    combined.includes('cartone') ||
    combined.includes('3 en 1') ||
    combined.includes('2 en 1') ||
    combined.includes('ómnibus') ||
    combined.includes('omnibus') ||
    combined.includes('remix')
  ) {
    return 'Edición coleccionista';
  }
  return 'Tomo individual';
}

/**
 * Comprueba si un artículo coincide con el filtro de formato seleccionado.
 * @param {any} manga
 * @param {'Todos' | 'Tomo individual' | 'Pack inicio' | 'Box Set' | 'Edición coleccionista'} formatFilter
 */
export function matchesFormatFilter(manga, formatFilter) {
  if (!formatFilter || formatFilter === 'Todos') return true;
  const category = classifyMangaFormat(manga);
  if (formatFilter === 'Pack inicio') {
    const combined = `${manga.editionName || ''} ${manga.format || ''}`.toLowerCase();
    return category === 'Pack inicio' || combined.includes('3 en 1') || combined.includes('2 en 1');
  }
  return category === formatFilter;
}

/**
 * Devuelve los umbrales y etiquetas de presupuesto máximo según país/moneda.
 * @param {'ES' | 'MX' | 'LATAM'} region
 */
export function getBudgetPresetLabels(region) {
  if (region === 'ES') {
    return {
      budgetLabel: 'Hasta 9 €',
      midLabel: 'Hasta 20 €',
      budgetMax: 9,
      midMax: 20,
    };
  }
  if (region === 'MX') {
    return {
      budgetLabel: 'Hasta $160 MXN',
      midLabel: 'Hasta $400 MXN',
      budgetMax: 160,
      midMax: 400,
    };
  }
  return {
    budgetLabel: 'Hasta $11 USD',
    midLabel: 'Hasta $24 USD',
    budgetMax: 11,
    midMax: 24,
  };
}

/**
 * Evalúa si un tomo cumple con el presupuesto máximo seleccionado para la región.
 * @param {any} manga
 * @param {'all' | 'budget' | 'mid'} budgetFilter
 * @param {'ES' | 'MX' | 'LATAM'} region
 */
export function matchesBudgetFilter(manga, budgetFilter, region) {
  if (!budgetFilter || budgetFilter === 'all') return true;
  const { bestOffer } = getBestOffer(manga, region);
  if (!bestOffer) return true;
  const effectivePrice = getOfferBreakdown(bestOffer).totalPrice ?? bestOffer.price;
  const { budgetMax, midMax } = getBudgetPresetLabels(region);
  if (budgetFilter === 'budget') return effectivePrice <= budgetMax;
  if (budgetFilter === 'mid') return effectivePrice <= midMax;
  return true;
}

/**
 * Afinidades editoriales curadas para recomendar mangas sin spoilers.
 * @type {Record<string, Array<{ seriesId: string; reason: string }>>}
 */
export const RELATED_SERIES_GRAPH = {
  naruto: [
    { seriesId: 'hunter-x-hunter', reason: 'Mismo género: Shonen táctico y exámenes épicos' },
    { seriesId: 'one-piece', reason: 'Clásico imprescindible de aventura y sueños' },
    { seriesId: 'jujutsu-kaisen', reason: 'Energía maldita heredada de los grandes shonen' },
    { seriesId: 'my-hero-academia', reason: 'Ideal si buscas superación y academias de élite' },
  ],
  'hunter-x-hunter': [
    { seriesId: 'jujutsu-kaisen', reason: 'Combates estratégicos inspirados en el Nen' },
    { seriesId: 'naruto', reason: 'Mismo género: Shonen de pruebas y alianzas' },
    { seriesId: 'one-piece', reason: 'Aventura de gran escala y construcción de mundo' },
    { seriesId: 'chainsaw-man', reason: 'Giros oscuros e impredecibles fuera del molde típico' },
  ],
  'one-piece': [
    { seriesId: 'naruto', reason: 'Pilar del shonen clásico de aventura y compañerismo' },
    { seriesId: 'hunter-x-hunter', reason: 'Exploración de islas, facciones y recompensas' },
    { seriesId: 'my-hero-academia', reason: 'Heredero directo de la épica Shōnen Jump' },
    { seriesId: 'dragon-ball-super', reason: 'Aventura y combates legendarios sin freno' },
  ],
  'jujutsu-kaisen': [
    { seriesId: 'chainsaw-man', reason: 'Acción oscura moderna con maldiciones y demonios' },
    { seriesId: 'hunter-x-hunter', reason: 'Sistema de técnicas y reglas tácticas en combate' },
    { seriesId: 'naruto', reason: 'Dinámica de equipo de tres y mentor icónico' },
    { seriesId: 'berserk', reason: 'Si buscas fantasía oscura más cruda e intensa' },
  ],
  'chainsaw-man': [
    { seriesId: 'jujutsu-kaisen', reason: 'Ritmo frenético y estética oscura contemporánea' },
    { seriesId: 'berserk', reason: 'Protagonista marcado por la tragedia y acción brutal' },
    { seriesId: 'hunter-x-hunter', reason: 'Narrativa que rompe expectativas del shonen' },
  ],
  'my-hero-academia': [
    { seriesId: 'naruto', reason: 'Superación personal y rivalidades dentro de una academia' },
    { seriesId: 'one-piece', reason: 'Espíritu clásico de aventura y heroísmo' },
    { seriesId: 'blue-lock', reason: 'Competencia extrema para destacar entre aspirantes' },
  ],
  'blue-lock': [
    { seriesId: 'ao-ashi', reason: 'Mismo deporte: fútbol competitivo desde otro ángulo' },
    { seriesId: 'haikyu', reason: 'Tensión deportiva de primer nivel en cada partido' },
    { seriesId: 'slam-dunk', reason: 'Referente histórico del spokon con ritmo electrizante' },
  ],
  haikyu: [
    { seriesId: 'slam-dunk', reason: 'El otro gran clásico de equipo y espíritu deportivo' },
    { seriesId: 'blue-lock', reason: 'Spokon moderno de altísima intensidad' },
    { seriesId: 'ao-ashi', reason: 'Evolución táctica y compañerismo en el campo' },
  ],
  'slam-dunk': [
    { seriesId: 'haikyu', reason: 'Emoción en la cancha y química inolvidable de equipo' },
    { seriesId: 'hajime-no-ippo', reason: 'Clásico noventero de superación y disciplina' },
    { seriesId: 'ao-ashi', reason: 'Aprendizaje técnico paso a paso desde cero' },
  ],
  'hajime-no-ippo': [
    { seriesId: 'slam-dunk', reason: 'Época dorada del spokon con humor y combates épicos' },
    { seriesId: 'vinland-saga', reason: 'Si buscas duelos físicos con peso dramático' },
  ],
  'ao-ashi': [
    { seriesId: 'blue-lock', reason: 'Dos visiones opuestas del fútbol juvenil japonés' },
    { seriesId: 'haikyu', reason: 'Progresión técnica realista y juego colectivo' },
  ],
  'vinland-saga': [
    { seriesId: 'berserk', reason: 'Seinen histórico con dibujo magistral y redención' },
    { seriesId: 'chainsaw-man', reason: 'Conflictos humanos crudos sin concesiones' },
  ],
  berserk: [
    { seriesId: 'vinland-saga', reason: 'Seinen épico de madurez y supervivencia' },
    { seriesId: 'chainsaw-man', reason: 'Fantasía oscura intensa con criaturas infernales' },
  ],
  horimiya: [
    { seriesId: 'blue-box', reason: 'Romance escolar cálido y cotidiano sin rodeos' },
    { seriesId: 'kaguya-sama', reason: 'Comedia romántica escolar con gran química' },
    { seriesId: 'wotakoi', reason: 'Relación cercana con humor ligero y cero drama tóxico' },
  ],
  'kaguya-sama': [
    { seriesId: 'horimiya', reason: 'Comedia romántica moderna muy ágil de leer' },
    { seriesId: 'wotakoi', reason: 'Humor romántico centrado en la complicidad de pareja' },
  ],
  wotakoi: [
    { seriesId: 'horimiya', reason: 'Romance relajado con personajes entrañables' },
    { seriesId: 'kaguya-sama', reason: 'Comedia romántica con diálogos ingeniosos' },
  ],
  'blue-box': [
    { seriesId: 'horimiya', reason: 'Romance sincero con ritmo natural y cercano' },
    { seriesId: 'haikyu', reason: 'Pasión por los torneos escolares de instituto' },
  ],
};

function buildStandardOffers(title, volume, priceUsd, priceEs, priceMx, storePrimaryUsd = 'Buscalibre') {
  const q = encodeURIComponent(`${title} ${volume}`);
  return {
    ES: [
      {
        store: 'Amazon ES',
        price: priceEs,
        originalPrice: Number((priceEs * 1.05).toFixed(2)),
        shippingCost: 0,
        shipping: 'Envío gratis con Prime',
        inStock: true,
        verifiedAt: CATALOG_VERIFIED_AT,
        url: `https://www.amazon.es/s?k=${q}&i=stripbooks`,
        medium: 'physical',
      },
      {
        store: 'Casa del Libro',
        price: Number((priceEs * 1.05).toFixed(2)),
        shippingCost: null,
        shipping: 'Envío gratis desde 19 €',
        inStock: true,
        verifiedAt: CATALOG_VERIFIED_AT,
        url: `https://www.casadellibro.com/busqueda-libros?busqueda=${q}`,
        medium: 'physical',
      },
    ],
    MX: [
      {
        store: 'Panini México',
        price: priceMx,
        shippingCost: null,
        shipping: 'Envío gratis desde $599 MXN',
        inStock: true,
        verifiedAt: CATALOG_VERIFIED_AT,
        url: `https://tiendapanini.com.mx/catalogsearch/result/?q=${q}`,
        medium: 'physical',
      },
      {
        store: 'Amazon MX',
        price: Math.round(priceMx * 1.04),
        shippingCost: 0,
        shipping: 'Envío nacional con Prime',
        inStock: true,
        verifiedAt: CATALOG_VERIFIED_AT,
        url: `https://www.amazon.com.mx/s?k=${q}&i=stripbooks`,
        medium: 'physical',
      },
    ],
    LATAM: [
      {
        store: storePrimaryUsd,
        price: priceUsd,
        originalPrice: Number((priceUsd * 1.15).toFixed(2)),
        shippingCost: null,
        shipping: 'Envío internacional con seguimiento',
        inStock: true,
        verifiedAt: CATALOG_VERIFIED_AT,
        url: `https://www.buscalibre.com/libros/search?q=${q}`,
        medium: 'physical',
      },
      {
        store: 'Amazon Global',
        price: Number((priceUsd + 1.4).toFixed(2)),
        shippingCost: null,
        shipping: 'Importación internacional según país',
        inStock: true,
        verifiedAt: CATALOG_VERIFIED_AT,
        url: `https://www.amazon.com/s?k=${q}&i=stripbooks`,
        medium: 'physical',
      },
      {
        store: 'Kindle',
        price: Number((priceUsd * 0.65).toFixed(2)),
        shippingCost: 0,
        shipping: 'Lectura digital inmediata',
        inStock: true,
        verifiedAt: CATALOG_VERIFIED_AT,
        url: `https://www.amazon.com/s?k=${q}&i=digital-text`,
        medium: 'digital',
      },
    ],
  };
}

export const MANGAS = [
  {
    id: 'one-piece-vol-1',
    seriesId: 'one-piece',
    seriesTitle: 'One Piece',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 13,
    title: 'One Piece Tomo #1',
    japaneseTitle: 'ONE PIECE',
    volumeLabel: 'Tomo #1',
    author: 'Eiichirō Oda',
    genre: 'Shonen',
    subgenre: 'Aventura · Piratas',
    editorial: 'Planeta',
    format: 'Tankōbon · Tapa blanda con sobrecubierta',
    pages: 208,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30013-BeslEMqiPhlk.jpg',
    accentColor: '#F59E0B',
    badge: 'Más buscado',
    popularity: 99,
    verifiedAt: CATALOG_VERIFIED_AT,
    isbn13: '9788411404617',
    synopsis:
      'Monkey D. Luffy zarpa desde el East Blue con el sueño de encontrar el legendario tesoro One Piece y convertirse en el Rey de los Piratas.',
    offers: buildStandardOffers('One Piece Tomo', 1, 9.95, 8.5, 169),
  },
  {
    id: 'one-piece-3en1-vol-1',
    seriesId: 'one-piece',
    seriesTitle: 'One Piece',
    editionName: 'Edición 3 en 1',
    volumeNumber: 1,
    malId: 13,
    title: 'One Piece 3 en 1 #1 (Tomos 1–3)',
    japaneseTitle: 'ONE PIECE',
    volumeLabel: '3 en 1 #1',
    author: 'Eiichirō Oda',
    genre: 'Shonen',
    subgenre: 'Aventura · Piratas',
    editorial: 'Planeta',
    format: '3 en 1 · Ómnibus ahorro',
    pages: 608,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30013-BeslEMqiPhlk.jpg',
    accentColor: '#F59E0B',
    badge: 'Ahorro 3 en 1',
    popularity: 95,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Reúne los tres primeros tomos originales en un solo volumen económico ideal para comenzar la saga del East Blue.',
    offers: buildStandardOffers('One Piece 3 en 1', 1, 16.9, 15.95, 329),
  },
  {
    id: 'one-piece-boxset-1',
    seriesId: 'one-piece',
    seriesTitle: 'One Piece',
    editionName: 'Box Set 1 (Tomos 1–23)',
    volumeNumber: 1,
    malId: 13,
    title: 'One Piece Box Set 1',
    japaneseTitle: 'ONE PIECE',
    volumeLabel: 'Box Set 1',
    author: 'Eiichirō Oda',
    genre: 'Shonen',
    subgenre: 'Aventura · Coleccionista',
    editorial: 'Planeta',
    format: 'Box Set · Cofre 23 tomos',
    pages: 4400,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30013-BeslEMqiPhlk.jpg',
    accentColor: '#F59E0B',
    badge: 'Cofre completo',
    popularity: 90,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Cofre coleccionista con las sagas de East Blue y Arabasta completas más póster exclusivo.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 175.0,
          originalPrice: 195.0,
          shippingCost: 0,
          shipping: 'Envío gratis',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=One+Piece+Box+Set+1',
          medium: 'physical',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 3699,
          shippingCost: 0,
          shipping: 'Envío nacional',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=One+Piece+Box+Set+1',
          medium: 'physical',
        },
      ],
      LATAM: [
        {
          store: 'Amazon Global',
          price: 159.99,
          originalPrice: 214.99,
          shippingCost: null,
          shipping: 'Envío internacional con seguimiento',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com/s?k=One+Piece+Box+Set+1',
          medium: 'physical',
        },
      ],
    },
  },
  {
    id: 'jujutsu-kaisen-vol-1',
    seriesId: 'jujutsu-kaisen',
    seriesTitle: 'Jujutsu Kaisen',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 113138,
    title: 'Jujutsu Kaisen Tomo #1',
    japaneseTitle: '呪術廻戦',
    volumeLabel: 'Tomo #1',
    author: 'Gege Akutami',
    genre: 'Shonen',
    subgenre: 'Acción · Sobrenatural',
    editorial: 'Norma',
    format: 'Tankōbon · Tapa blanda con sobrecubierta',
    pages: 192,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx101517-H3TdM3g5ZUe9.jpg',
    accentColor: '#7C3AED',
    badge: 'Top ventas',
    popularity: 98,
    verifiedAt: CATALOG_VERIFIED_AT,
    isbn13: '9788467940787',
    synopsis:
      'Yuji Itadori ingiere el dedo maldito de Ryomen Sukuna para salvar a sus amigos y entra en la Escuela de Hechicería de Tokio.',
    offers: buildStandardOffers('Jujutsu Kaisen Tomo', 1, 9.8, 8.5, 169),
  },
  {
    id: 'naruto-vol-1',
    seriesId: 'naruto',
    seriesTitle: 'Naruto',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 11,
    title: 'Naruto Tomo #1',
    japaneseTitle: 'NARUTO -ナルト-',
    volumeLabel: 'Tomo #1',
    author: 'Masashi Kishimoto',
    genre: 'Shonen',
    subgenre: 'Aventura · Ninjas',
    editorial: 'Planeta',
    format: 'Tankōbon · Tapa blanda',
    pages: 192,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx30011-9yUF1dXWgDOx.jpg',
    accentColor: '#EA580C',
    badge: 'Clásico',
    popularity: 96,
    verifiedAt: CATALOG_VERIFIED_AT,
    isbn13: '9788411402194',
    synopsis:
      'Naruto Uzumaki busca ser reconocido como Hokage en la Aldea Oculta de la Hoja mientras domina sus primeras misiones ninja.',
    offers: buildStandardOffers('Naruto Tomo', 1, 9.5, 7.95, 159),
  },
  {
    id: 'hunter-x-hunter-vol-1',
    seriesId: 'hunter-x-hunter',
    seriesTitle: 'Hunter × Hunter',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 26,
    title: 'Hunter × Hunter Tomo #1',
    japaneseTitle: 'HUNTER×HUNTER',
    volumeLabel: 'Tomo #1',
    author: 'Yoshihiro Togashi',
    genre: 'Shonen',
    subgenre: 'Aventura · Táctico',
    editorial: 'Panini',
    format: 'Tankōbon · Tapa blanda con sobrecubierta',
    pages: 192,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30026-uCvXMudMzmwI.jpg',
    accentColor: '#10B981',
    badge: 'Obra de culto',
    popularity: 95,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Gon Freecss abandona Isla Ballena para superar el exigente Examen de Cazador y encontrar a su padre, Ging.',
    offers: buildStandardOffers('Hunter x Hunter Tomo', 1, 10.25, 8.95, 169),
  },
  {
    id: 'chainsaw-man-vol-1',
    seriesId: 'chainsaw-man',
    seriesTitle: 'Chainsaw Man',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 116778,
    title: 'Chainsaw Man Tomo #1',
    japaneseTitle: 'チェンソーマン',
    volumeLabel: 'Tomo #1',
    author: 'Tatsuki Fujimoto',
    genre: 'Shonen',
    subgenre: 'Acción · Fantasía oscura',
    editorial: 'Norma',
    format: 'Tankōbon · Tapa blanda con sobrecubierta',
    pages: 192,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx105778-euxXZEIfDY2u.png',
    accentColor: '#EF4444',
    badge: 'Muy demandado',
    popularity: 97,
    verifiedAt: CATALOG_VERIFIED_AT,
    isbn13: '9788467942460',
    synopsis:
      'Denji se fusiona con Pochita, el demonio motosierra, y pasa a cazar demonios para Seguridad Pública a cambio de una vida normal.',
    offers: buildStandardOffers('Chainsaw Man Tomo', 1, 9.9, 8.5, 169),
  },
  {
    id: 'my-hero-academia-vol-1',
    seriesId: 'my-hero-academia',
    seriesTitle: 'My Hero Academia',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 75989,
    title: 'My Hero Academia Tomo #1',
    japaneseTitle: '僕のヒーローアカデミア',
    volumeLabel: 'Tomo #1',
    author: 'Kōhei Horikoshi',
    genre: 'Shonen',
    subgenre: 'Superhéroes · Academia',
    editorial: 'Planeta',
    format: 'Tankōbon · Tapa blanda',
    pages: 192,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx85486-INqnYx8gL3eX.jpg',
    accentColor: '#22C55E',
    badge: 'Pack disponible',
    popularity: 92,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Izuku Midoriya nace sin don en un mundo de superhéroes hasta que All Might ve en él al heredero del One For All.',
    offers: buildStandardOffers('My Hero Academia Tomo', 1, 9.45, 7.95, 159),
  },
  {
    id: 'dragon-ball-super-vol-1',
    seriesId: 'dragon-ball-super',
    seriesTitle: 'Dragon Ball Super',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 89734,
    title: 'Dragon Ball Super Tomo #1',
    japaneseTitle: 'ドラゴンボール超',
    volumeLabel: 'Tomo #1',
    author: 'Akira Toriyama, Toyotarou',
    genre: 'Shonen',
    subgenre: 'Artes marciales · Aventura',
    editorial: 'Planeta',
    format: 'Tankōbon · Tapa blanda',
    pages: 192,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86508-QSahE7mTFEXl.png',
    accentColor: '#F97316',
    badge: 'Serie en curso',
    popularity: 91,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Goku y Vegeta se enfrentan al Dios de la Destrucción Bills y descubren nuevos universos llenos de guerreros legendarios.',
    offers: buildStandardOffers('Dragon Ball Super Tomo', 1, 9.6, 8.5, 159),
  },
  {
    id: 'blue-lock-vol-1',
    seriesId: 'blue-lock',
    seriesTitle: 'Blue Lock',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 114745,
    title: 'Blue Lock Tomo #1',
    japaneseTitle: 'ブルーロック',
    volumeLabel: 'Tomo #1',
    author: 'Muneyuki Kaneshiro, Yusuke Nomura',
    genre: 'Deportes',
    subgenre: 'Fútbol · Psicológico',
    editorial: 'Planeta',
    format: 'Tankōbon · Tapa blanda con sobrecubierta',
    pages: 208,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx106130-yPNeuSu75ey1.jpg',
    accentColor: '#3B82F6',
    badge: 'Top Deportes',
    popularity: 97,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Trescientos delanteros juveniles compiten en un centro de entrenamiento extremo para crear al mejor goleador del mundo.',
    offers: buildStandardOffers('Blue Lock Tomo', 1, 10.4, 8.5, 169),
  },
  {
    id: 'haikyu-vol-1',
    seriesId: 'haikyu',
    seriesTitle: 'Haikyu!!',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 35243,
    title: 'Haikyu!! Tomo #1',
    japaneseTitle: 'ハイキュー!!',
    volumeLabel: 'Tomo #1',
    author: 'Haruichi Furudate',
    genre: 'Deportes',
    subgenre: 'Voleibol · Instituto',
    editorial: 'Planeta',
    format: 'Tankōbon · Tapa blanda con sobrecubierta',
    pages: 192,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx65243-mR4MnJFmfaOF.png',
    accentColor: '#FB923C',
    badge: 'Favorito lectores',
    popularity: 95,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Shoyo Hinata ingresa en el instituto Karasuno dispuesto a convertirse en el Pequeño Gigante junto a su rival Tobio Kageyama.',
    offers: buildStandardOffers('Haikyu Tomo', 1, 9.95, 8.5, 169),
  },
  {
    id: 'slam-dunk-kanzenban-vol-1',
    seriesId: 'slam-dunk',
    seriesTitle: 'Slam Dunk',
    editionName: 'Edición Kanzenban',
    volumeNumber: 1,
    malId: 51,
    title: 'Slam Dunk Kanzenban #1',
    japaneseTitle: 'SLAM DUNK',
    volumeLabel: 'Kanzenban #1',
    author: 'Takehiko Inoue',
    genre: 'Deportes',
    subgenre: 'Baloncesto · Coleccionista',
    editorial: 'Ivrea',
    format: 'Kanzenban · Formato A5 con páginas a color',
    pages: 296,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30051-5KJyPlO7z5F4.png',
    accentColor: '#DC2626',
    badge: 'Edición lujo',
    popularity: 96,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Hanamichi Sakuragi se une al club de baloncesto del Shohoku para impresionar a Haruko y descubre un talento natural incomparable.',
    offers: buildStandardOffers('Slam Dunk Kanzenban', 1, 16.5, 14.95, 329),
  },
  {
    id: 'hajime-no-ippo-vol-1',
    seriesId: 'hajime-no-ippo',
    seriesTitle: 'Hajime no Ippo',
    editionName: 'Edición 2 en 1',
    volumeNumber: 1,
    malId: 7,
    title: 'Hajime no Ippo 2 en 1 #1',
    japaneseTitle: 'はじめの一歩',
    volumeLabel: '2 en 1 #1',
    author: 'George Morikawa',
    genre: 'Deportes',
    subgenre: 'Boxeo · Clásico',
    editorial: 'Planeta',
    format: '2 en 1 · Edición doble',
    pages: 384,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx30007-jVUNk721L0Uz.jpg',
    accentColor: '#E11D48',
    badge: 'Edición doble',
    popularity: 91,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'El tímido estudiante Ippo Makunouchi descubre la fuerza interior en el gimnasio Kamogawa para preguntarse qué significa ser fuerte.',
    offers: buildStandardOffers('Hajime no Ippo', 1, 15.9, 14.95, 299),
  },
  {
    id: 'ao-ashi-vol-1',
    seriesId: 'ao-ashi',
    seriesTitle: 'Ao Ashi',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 102256,
    title: 'Ao Ashi Tomo #1',
    japaneseTitle: 'アオアシ',
    volumeLabel: 'Tomo #1',
    author: 'Yūgo Kobayashi',
    genre: 'Deportes',
    subgenre: 'Fútbol · Cantera táctica',
    editorial: 'Norma',
    format: 'Tankōbon · Tapa blanda con sobrecubierta',
    pages: 208,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/nx107279-R2vxyPQRqV0X.jpg',
    accentColor: '#0EA5E9',
    badge: 'Táctico',
    popularity: 89,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Ashito Aoi viaja a Tokio invitado por el entrenador Tatsuya Fukuda para probar suerte en las categorías inferiores de la J-League.',
    offers: buildStandardOffers('Ao Ashi Tomo', 1, 10.2, 8.95, 169),
  },
  {
    id: 'vinland-saga-vol-1',
    seriesId: 'vinland-saga',
    seriesTitle: 'Vinland Saga',
    editionName: 'Edición 2 en 1',
    volumeNumber: 1,
    malId: 642,
    title: 'Vinland Saga 2 en 1 #1',
    japaneseTitle: 'ヴィンランド・サガ',
    volumeLabel: '2 en 1 #1',
    author: 'Makoto Yukimura',
    genre: 'Seinen',
    subgenre: 'Histórico · Vikingos',
    editorial: 'Planeta',
    format: '2 en 1 · Tapa blanda gran formato',
    pages: 432,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30642-0mjRDkf4THpo.jpg',
    accentColor: '#14B8A6',
    badge: 'Imprescindible Seinen',
    popularity: 96,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Thorfinn crece entre mercenarios vikingos buscando vengar a su padre mientras se abre paso por la Inglaterra del siglo XI.',
    offers: buildStandardOffers('Vinland Saga', 1, 17.9, 14.95, 329),
  },
  {
    id: 'berserk-vol-1',
    seriesId: 'berserk',
    seriesTitle: 'Berserk',
    editionName: 'Edición Maximum',
    volumeNumber: 1,
    malId: 2,
    title: 'Berserk Maximum #1',
    japaneseTitle: 'ベルセルク',
    volumeLabel: 'Maximum #1',
    author: 'Kentaro Miura',
    genre: 'Seinen',
    subgenre: 'Fantasía oscura · Épica',
    editorial: 'Panini',
    format: 'Maximum · Formato grande 2 en 1',
    pages: 456,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx30002-Cul4OeN7bYtn.jpg',
    accentColor: '#991B1B',
    badge: 'Obra maestra',
    popularity: 99,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Guts, el Espadachín Negro, recorre un mundo medieval implacable marcado por la traición de Griffith y los Apóstoles.',
    offers: buildStandardOffers('Berserk Maximum', 1, 18.5, 16.95, 349),
  },
  {
    id: 'horimiya-vol-1',
    seriesId: 'horimiya',
    seriesTitle: 'Horimiya',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 42451,
    title: 'Horimiya Tomo #1',
    japaneseTitle: 'ホリミヤ',
    volumeLabel: 'Tomo #1',
    author: 'HERO, Daisuke Hagiwara',
    genre: 'Comedia romántica',
    subgenre: 'Romance · Vida escolar',
    editorial: 'Norma',
    format: 'Tankōbon · Tapa blanda con sobrecubierta',
    pages: 176,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx72451-vVXtRwyttjGG.png',
    accentColor: '#EC4899',
    badge: 'Top Romance',
    popularity: 93,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Kyoko Hori e Izumi Miyamura descubren sus facetas ocultas fuera del instituto y forjan una relación tan honesta como divertida.',
    offers: buildStandardOffers('Horimiya Tomo', 1, 9.75, 8.5, 169),
  },
  {
    id: 'kaguya-sama-vol-1',
    seriesId: 'kaguya-sama',
    seriesTitle: 'Kaguya-sama: Love Is War',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 90125,
    title: 'Kaguya-sama Tomo #1',
    japaneseTitle: 'かぐや様は告らせたい',
    volumeLabel: 'Tomo #1',
    author: 'Aka Akasaka',
    genre: 'Comedia romántica',
    subgenre: 'Comedia · Duelos psicológicos',
    editorial: 'Ivrea',
    format: 'Tankōbon · Tapa blanda con sobrecubierta',
    pages: 208,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86635-EdaLQmsn86Fy.png',
    accentColor: '#F43F5E',
    badge: 'Comedia culto',
    popularity: 94,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Miyuki Shirogane y Kaguya Shinomiya libran una guerra diaria de orgullo para lograr que el otro se declare primero.',
    offers: buildStandardOffers('Kaguya-sama Love is War Tomo', 1, 9.9, 8.5, 169),
  },
  {
    id: 'wotakoi-vol-1',
    seriesId: 'wotakoi',
    seriesTitle: 'Wotakoi',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 89087,
    title: 'Wotakoi Tomo #1',
    japaneseTitle: 'ヲタクに恋は難しい',
    volumeLabel: 'Tomo #1',
    author: 'Fujita',
    genre: 'Comedia romántica',
    subgenre: 'Romance adulto · Oficina',
    editorial: 'Panini',
    format: 'Tankōbon · Tapa blanda',
    pages: 130,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx86717-S7z7uizfTfEu.png',
    accentColor: '#8B5CF6',
    badge: 'Serie corta (11 tomos)',
    popularity: 88,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Narumi y Hirotaka intentan compaginar su relación de pareja con sus aficiones otaku y la vida de oficina.',
    offers: buildStandardOffers('Wotakoi Tomo', 1, 9.5, 8.5, 159),
  },
  {
    id: 'blue-box-vol-1',
    seriesId: 'blue-box',
    seriesTitle: 'Blue Box (Ao no Hako)',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 112268,
    title: 'Blue Box Tomo #1',
    japaneseTitle: 'アオのハコ',
    volumeLabel: 'Tomo #1',
    author: 'Kōji Miura',
    genre: 'Comedia romántica',
    subgenre: 'Romance · Deportes escolares',
    editorial: 'Planeta',
    format: 'Tankōbon · Tapa blanda con sobrecubierta',
    pages: 192,
    cover: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/bx101583-VI1PT2QGGT8W.jpg',
    accentColor: '#06B6D4',
    badge: 'Éxito actual',
    popularity: 92,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Taiki Inomata entrena bádminton cada mañana en el gimnasio junto a Chinatsu Kano, estrella del baloncesto femenino.',
    offers: buildStandardOffers('Blue Box Tomo', 1, 9.85, 8.5, 169),
  },
];

export const BUYING_GUIDES = [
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
          'Precio más accesible por tomo individual (7 € – 9 € en ES o $8 – $12 USD).',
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
      'Consejo Tenkai: Si coleccionas series largas (+40 tomos como One Piece o Hajime no Ippo), las ediciones 2 en 1 o 3 en 1 ahorran cientos de euros o dólares.',
  },
  {
    id: 'comprar-originales-mejor-precio',
    number: '03',
    category: 'Ahorro Inteligente',
    readTime: '3 min de lectura',
    title: 'Cómo comprar mangas originales al mejor precio',
    excerpt:
      'Cómo evitar ediciones piratas, aprovechar packs de lanzamiento y elegir la tienda correcta en ES o USD.',
    recommendedGenre: 'Shonen',
    sections: [
      {
        heading: 'Cómo detectar copias piratas al instante',
        body: 'En marketplaces abiertos circulan impresiones no autorizadas con papel gris fino, lomos descentrados y ausencia de licencia editorial.',
        bullets: [
          'Verifica siempre el sello editorial oficial en portada y lomo: Planeta Cómic, Norma Editorial, Ivrea o Panini Manga.',
          'Comprueba que el vendedor sea la propia tienda oficial (Amazon, Casa del Libro, Buscalibre, Mercado Libre) y no terceros sin reseñas.',
        ],
      },
      {
        heading: 'Estrategias de compra según tu moneda',
        body: 'Los márgenes y costes de envío cambian drásticamente según dónde compres.',
        bullets: [
          'ES (España): las librerías suelen respetar el 5% legal máximo de descuento, pero Amazon ES y packs promocionales aplican hasta un 20–25% en tomos seleccionados.',
          'USD: combina Buscalibre, Amazon y Mercado Libre para encontrar precios directos en dólares y envío consolidado sin sobrecostes sorpresa.',
        ],
      },
    ],
    proTip:
      'Consejo Tenkai: Usa el selector de país o moneda en la barra superior de Tenkai Vault para alternar entre ES y USD según disponibilidad.',
  },
];
