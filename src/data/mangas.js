/**
 * ============================================================================
 * TENKAI VAULT - CATÁLOGO CENTRAL DE MANGAS, TIENDAS Y AFILIADOS (mangas.js)
 * ============================================================================
 * Archivo separado en JavaScript para que puedas editar precios, añadir nuevos
 * tomos/ediciones o cambiar tus etiquetas de afiliado directamente desde GitHub.
 *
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
    label: 'Latinoamérica / USD',
    shortLabel: 'Latam (USD)',
    flag: '🌎',
    currency: 'USD',
    locale: 'en-US',
    storesNote: 'Envíos internacionales sin aduanas sorpresa a Latinoamérica',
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
  'dragon-ball-super': ['Dragon Ball Super', 'Dragon Ball', 'DB Super', 'DBS', 'Goku'],
  'chainsaw-man': ['Chainsaw Man', 'Chainsawman', 'CSM', 'El hombre motosierra'],
  'my-hero-academia': [
    'My Hero Academia',
    'Boku no Hero Academia',
    'Boku no Hero',
    'MHA',
    'BNHA',
    'My Hero',
  ],
  'kaguya-sama': [
    'Kaguya-sama',
    'Kaguya-sama: Love is War',
    'Kaguya sama',
    'Love is War',
    'El amor es una guerra',
  ],
  horimiya: ['Horimiya', 'Hori-san to Miyamura-kun', 'Hori y Miyamura'],
  'komi-san': [
    'Komi-san',
    'Komi-san no puede comunicarse',
    'Komi Can\'t Communicate',
    'Komi san',
    'Komi no puede comunicarse',
  ],
  'sono-bisque-doll': [
    'Sono Bisque Doll',
    'My Dress-Up Darling',
    'Dress-Up Darling',
    'Bisque Doll',
  ],
  berserk: ['Berserk', 'Berserk Maximum', 'Guts', 'La espada negra'],
  'vinland-saga': ['Vinland Saga', 'Vinland', 'Thorfinn'],
};

/**
 * Metadatos editoriales verificados por serie (año de estreno del manga, estado,
 * total de tomos publicados, valoración y guía de inicio para coleccionar).
 */
export const SERIES_METADATA = {
  naruto: {
    releaseYear: 1999,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '72 tomos (completa)',
    communityScore: 9.4,
    starterGuide:
      'Empieza por el Tankōbon Tomo #1 si buscas una lectura manejable, o elige la edición Jump Remix (3 en 1) para ahorrar por capítulo al coleccionar la serie completa.',
  },
  'hunter-x-hunter': {
    releaseYear: 1998,
    publicationStatus: 'En pausa',
    totalVolumesLabel: '38 tomos publicados',
    communityScore: 9.7,
    starterGuide:
      'Ideal empezar con el Tankōbon Tomo #1 (Examen del Cazador) en la edición de Panini; si ya conoces el inicio, el Tomo #11 abre el arco de Ciudad Yorknew.',
  },
  'blue-lock': {
    releaseYear: 2018,
    publicationStatus: 'En emisión',
    totalVolumesLabel: '30+ tomos en publicación',
    communityScore: 9.3,
    starterGuide:
      'Arranca con el Tankōbon Tomo #1 y aprovecha los packs de inicio o envío gratis por carrito en tu librería local para encadenar los tres primeros volúmenes.',
  },
  haikyu: {
    releaseYear: 2012,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '45 tomos (completa)',
    communityScore: 9.6,
    starterGuide:
      'Comienza con el Tomo #1 en formato Tankōbon; al ser una serie cerrada de 45 volúmenes, conviene comparar packs promocionales antes de comprar tomos sueltos.',
  },
  'slam-dunk': {
    releaseYear: 1990,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '20 tomos (Ed. Kanzenban) / 31 Tankōbon',
    communityScore: 9.8,
    starterGuide:
      'Para coleccionistas recomendamos directamente la Edición Kanzenban Tomo #1 por su formato grande, papel de alto gramaje y páginas a color originales.',
  },
  'hajime-no-ippo': {
    releaseYear: 1989,
    publicationStatus: 'En emisión',
    totalVolumesLabel: '140+ tomos (edición doble en español)',
    communityScore: 9.5,
    starterGuide:
      'La edición doble (2 en 1) reúne dos volúmenes japoneses por entrega, siendo la puerta de entrada más rentable para seguir una serie tan longeva.',
  },
  'ao-ashi': {
    releaseYear: 2015,
    publicationStatus: 'En emisión',
    totalVolumesLabel: '37+ tomos publicados',
    communityScore: 9.1,
    starterGuide:
      'Empieza por el Tankōbon Tomo #1 en edición oficial de Norma/Panini para descubrir desde el inicio las pruebas de ingreso de Ashito Aoi.',
  },
  'one-piece': {
    releaseYear: 1997,
    publicationStatus: 'En emisión',
    totalVolumesLabel: '110+ tomos publicados',
    communityScore: 9.7,
    starterGuide:
      'Si empiezas desde cero, la edición 3 en 1 reduce drásticamente el precio por tomo frente al Tankōbon individual en la saga del East Blue.',
  },
  'jujutsu-kaisen': {
    releaseYear: 2018,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '30 tomos (completa)',
    communityScore: 9.2,
    starterGuide:
      'Puedes iniciar tanto por el Tomo #1 como por el Tomo #0 (precuela directa de Yuta Okkotsu) en edición Tankōbon.',
  },
  'dragon-ball-super': {
    releaseYear: 2015,
    publicationStatus: 'En emisión',
    totalVolumesLabel: '23+ tomos publicados',
    communityScore: 8.9,
    starterGuide:
      'Comienza por el Tankōbon Tomo #1 si quieres seguir la trama dibujada por Toyotaro supervisada por Akira Toriyama tras la saga de Majin Buu.',
  },
  'chainsaw-man': {
    releaseYear: 2018,
    publicationStatus: 'En emisión',
    totalVolumesLabel: '18+ tomos (Parte 1: tomos 1–11)',
    communityScore: 9.3,
    starterGuide:
      'Ideal empezar con el Tomo #1; los primeros 11 tomos forman una primera parte autoconclusiva perfecta para coleccionar de principio a fin.',
  },
  'my-hero-academia': {
    releaseYear: 2014,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '42 tomos (completa)',
    communityScore: 9.0,
    starterGuide:
      'Empieza con el Tankōbon Tomo #1 comparando ofertas con envío incluido para conseguir el mejor precio desde el primer volumen de la U.A.',
  },
  'kaguya-sama': {
    releaseYear: 2015,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '28 tomos (completa)',
    communityScore: 9.4,
    starterGuide:
      'Comienza con el Tomo #1 en edición Tankōbon con sobrecubierta; al estar terminada en 28 tomos, es una comedia romántica muy agradecida de completar.',
  },
  horimiya: {
    releaseYear: 2011,
    publicationStatus: 'Finalizado',
    totalVolumesLabel: '16 tomos (completa)',
    communityScore: 9.1,
    starterGuide:
      'Con solo 16 tomos en formato Tankōbon, empezar por el Tomo #1 te permite reunir toda la colección sin ocupar demasiado espacio ni presupuesto.',
  },
  'komi-san': {
    releaseYear: 2016,
    publicationStatus: 'En emisión',
    totalVolumesLabel: '35+ tomos publicados',
    communityScore: 8.9,
    starterGuide:
      'Empieza con el Tomo #1 de Ivrea/Panini para conocer los primeros capítulos cortos y la dinámica de Komi y Tadano.',
  },
  'sono-bisque-doll': {
    releaseYear: 2018,
    publicationStatus: 'En emisión',
    totalVolumesLabel: '14+ tomos publicados',
    communityScore: 9.2,
    starterGuide:
      'Arranca por el Tankōbon Tomo #1; su ritmo ligero y pocos tomos publicados la convierten en una compra sencilla para empezar hoy mismo.',
  },
  berserk: {
    releaseYear: 1989,
    publicationStatus: 'En emisión',
    totalVolumesLabel: '42 tomos estándar / 21 Maximum',
    communityScore: 9.9,
    starterGuide:
      'La Edición Maximum (2 en 1) en gran formato ofrece la mejor relación calidad-precio para apreciar el trazo detallado de Kentaro Miura.',
  },
  'vinland-saga': {
    releaseYear: 2005,
    publicationStatus: 'En emisión',
    totalVolumesLabel: '28 tomos estándar / 14 dobles',
    communityScore: 9.6,
    starterGuide:
      'Recomendamos empezar por el Tomo #1 en edición Cartoné doble (2 en 1) para leer todo el prólogo vikingo con encuadernación resistente.',
  },
};

/**
 * Formatea un precio numérico según la región seleccionada.
 * @param {number} amount
 * @param {'ES' | 'MX' | 'LATAM'} region
 */
export function formatPrice(amount, region) {
  if (region === 'ES') {
    return `${amount.toFixed(2).replace('.', ',')} €`;
  }
  if (region === 'MX') {
    return `$${Math.round(amount).toLocaleString('es-MX')} MXN`;
  }
  return `$${amount.toFixed(2)} USD`;
}

/**
 * Formatea una fecha ISO YYYY-MM-DD en formato legible en español.
 * @param {string} isoDate
 */
export function formatVerifiedDate(isoDate) {
  if (!isoDate) return 'Sin fecha verificada';
  const parsed = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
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
    if (Boolean(a.inStock) !== Boolean(b.inStock)) {
      return a.inStock ? -1 : 1;
    }

    const ba = getOfferBreakdown(a);
    const bb = getOfferBreakdown(b);

    if (ba.hasKnownTotal && bb.hasKnownTotal) {
      return ba.totalPrice - bb.totalPrice;
    }
    if (ba.hasKnownTotal && !bb.hasKnownTotal) {
      // Si el precio del otro producto ya es mayor que el total conocido de `a`, `a` gana claro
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
  const list = manga.offers[region] || manga.offers.ES;
  const sorted = sortOffersByTotal(list);
  const bestOffer = sorted[0];

  let maxDiscountPct = 0;
  for (const offer of list) {
    if (offer.originalPrice && offer.originalPrice > offer.price) {
      const pct = Math.round(((offer.originalPrice - offer.price) / offer.originalPrice) * 100);
      if (pct > maxDiscountPct) maxDiscountPct = pct;
    }
  }

  return { bestOffer, maxDiscountPct, sortedOffers: sorted };
}

/**
 * Clasifica un tomo o edición dentro de las categorías de formato del comparador.
 * @param {any} manga
 * @returns {'Tomo individual' | 'Pack inicio' | 'Box Set' | 'Edición coleccionista'}
 */
export function classifyMangaFormat(manga) {
  const combined = `${manga.editionName || ''} ${manga.format || ''} ${manga.volumeLabel || ''}`.toLowerCase();
  if (combined.includes('box set') || combined.includes('cofre')) {
    return 'Box Set';
  }
  if (combined.includes('pack inicio') || combined.includes('pack')) {
    return 'Pack inicio';
  }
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
  const breakdown = getOfferBreakdown(bestOffer);
  const effectivePrice = breakdown.totalPrice ?? bestOffer.price;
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
    { seriesId: 'chainsaw-man', reason: 'Shonen oscuro de ritmo impredecible' },
    { seriesId: 'berserk', reason: 'Para coleccionistas de fantasía oscura exigente' },
  ],
  'blue-lock': [
    { seriesId: 'ao-ashi', reason: 'Mismo deporte: Fútbol juvenil y táctica pura' },
    { seriesId: 'haikyu', reason: 'Ideal si buscas rivalidades intensas en equipo' },
    { seriesId: 'slam-dunk', reason: 'Clásico imprescindible del manga deportivo' },
    { seriesId: 'hajime-no-ippo', reason: 'Duelos individuales y presión competitiva' },
  ],
  haikyu: [
    { seriesId: 'slam-dunk', reason: 'Clásico imprescindible del spokon de instituto' },
    { seriesId: 'blue-lock', reason: 'Mismo género: Adrenalina deportiva moderna' },
    { seriesId: 'ao-ashi', reason: 'Crecimiento colectivo y estrategia deportiva' },
    { seriesId: 'hajime-no-ippo', reason: 'Superación diaria y espíritu de vestuario' },
  ],
  'slam-dunk': [
    { seriesId: 'haikyu', reason: 'El sucesor espiritual más querido del spokon' },
    { seriesId: 'hajime-no-ippo', reason: 'Clásico imprescindible de esfuerzo y humor' },
    { seriesId: 'blue-lock', reason: 'Rivalidades intensas y jugadas decisivas' },
    { seriesId: 'ao-ashi', reason: 'Realismo deportivo y evolución técnica' },
  ],
  'hajime-no-ippo': [
    { seriesId: 'slam-dunk', reason: 'Clásico imprescindible de los años 90' },
    { seriesId: 'haikyu', reason: 'Entrenamiento constante y superación pura' },
    { seriesId: 'blue-lock', reason: 'Duelos mano a mano cargados de tensión' },
    { seriesId: 'ao-ashi', reason: 'Progreso desde cero hacia la élite' },
  ],
  'ao-ashi': [
    { seriesId: 'blue-lock', reason: 'Mismo deporte: Fútbol japonés en ebullición' },
    { seriesId: 'haikyu', reason: 'Táctica de equipo y lectura del campo' },
    { seriesId: 'slam-dunk', reason: 'Clásico imprescindible del deporte escolar' },
    { seriesId: 'hajime-no-ippo', reason: 'Disciplina y aprendizaje paso a paso' },
  ],
  'one-piece': [
    { seriesId: 'naruto', reason: 'Mismo género: Pilares históricos del Shonen' },
    { seriesId: 'hunter-x-hunter', reason: 'Aventura, mundos vastos y recompensas' },
    { seriesId: 'dragon-ball-super', reason: 'Espíritu clásico de aventura y acción' },
    { seriesId: 'my-hero-academia', reason: 'Ideal para continuar tu colección Shonen' },
  ],
  'jujutsu-kaisen': [
    { seriesId: 'chainsaw-man', reason: 'Mismo estilo: Shonen moderno de acción oscura' },
    { seriesId: 'hunter-x-hunter', reason: 'Sistemas de poder profundos y estratégicos' },
    { seriesId: 'naruto', reason: 'Dinámica de tríos y maestros carismáticos' },
    { seriesId: 'my-hero-academia', reason: 'Batallas de alta intensidad en tomo físico' },
  ],
  'dragon-ball-super': [
    { seriesId: 'one-piece', reason: 'Mismo género: Aventura Shonen atemporal' },
    { seriesId: 'naruto', reason: 'Combates icónicos y evolución constante' },
    { seriesId: 'my-hero-academia', reason: 'Acción luminosa y torneos épicos' },
    { seriesId: 'jujutsu-kaisen', reason: 'Enfrentamientos dinámicos de alto impacto' },
  ],
  'chainsaw-man': [
    { seriesId: 'jujutsu-kaisen', reason: 'Mismo género: Shonen contemporáneo oscuro' },
    { seriesId: 'berserk', reason: 'Ideal si buscas acción cruda y estética oscura' },
    { seriesId: 'hunter-x-hunter', reason: 'Giros narrativos y tensión constante' },
    { seriesId: 'vinland-saga', reason: 'Obras con fuerte carga dramática y trazo único' },
  ],
  'my-hero-academia': [
    { seriesId: 'naruto', reason: 'Mismo género: Shonen de aprendizaje y rivales' },
    { seriesId: 'jujutsu-kaisen', reason: 'Acción escolar con gran ritmo visual' },
    { seriesId: 'one-piece', reason: 'Colección esencial de la Weekly Shonen Jump' },
    { seriesId: 'haikyu', reason: 'Trabajo en equipo y superación constante' },
  ],
  'kaguya-sama': [
    { seriesId: 'horimiya', reason: 'Mismo género: Comedia romántica escolar cerrada' },
    { seriesId: 'komi-san', reason: 'Humor estudiantil y personajes entrañables' },
    { seriesId: 'sono-bisque-doll', reason: 'Química protagonista y gran expresividad' },
    { seriesId: 'haikyu', reason: 'Ritmo ágil de comedia y rivalidad amistosa' },
  ],
  horimiya: [
    { seriesId: 'kaguya-sama', reason: 'Mismo género: Romance y comedia estudiantil' },
    { seriesId: 'sono-bisque-doll', reason: 'Relación cercana y desarrollo sin rodeos' },
    { seriesId: 'komi-san', reason: 'Lectura ligera y cotidiana en Tomo Tankōbon' },
    { seriesId: 'haikyu', reason: 'Amistad juvenil y tono optimista' },
  ],
  'komi-san': [
    { seriesId: 'horimiya', reason: 'Mismo género: Slice of life y amistad escolar' },
    { seriesId: 'kaguya-sama', reason: 'Comedia coral de instituto muy coleccionable' },
    { seriesId: 'sono-bisque-doll', reason: 'Empatía, aficiones y ternura en cada tomo' },
    { seriesId: 'haikyu', reason: 'Superación personal en entorno estudiantil' },
  ],
  'sono-bisque-doll': [
    { seriesId: 'horimiya', reason: 'Mismo género: Comedia romántica moderna' },
    { seriesId: 'kaguya-sama', reason: 'Dibujo expresivo y química protagonista' },
    { seriesId: 'komi-san', reason: 'Historias cálidas centradas en la confianza' },
    { seriesId: 'chainsaw-man', reason: 'Dibujo contemporáneo de alto impacto visual' },
  ],
  berserk: [
    { seriesId: 'vinland-saga', reason: 'Mismo género: Seinen histórico en gran formato' },
    { seriesId: 'chainsaw-man', reason: 'Acción intensa y temática oscura sin concesiones' },
    { seriesId: 'hunter-x-hunter', reason: 'Oscuridad narrativa y construcción de mundo' },
    { seriesId: 'slam-dunk', reason: 'Edición de lujo imprescindible para estantería' },
  ],
  'vinland-saga': [
    { seriesId: 'berserk', reason: 'Mismo género: Seinen épico y ediciones de lujo' },
    { seriesId: 'slam-dunk', reason: 'Maestría visual y evolución personal profunda' },
    { seriesId: 'hunter-x-hunter', reason: 'Viajes complejos y conflictos morales' },
    { seriesId: 'ao-ashi', reason: 'Realismo detallado y crecimiento del protagonista' },
  ],
};

export const MANGAS = [
  {
    id: 'naruto-1',
    seriesId: 'naruto',
    seriesTitle: 'Naruto',
    editionName: 'Edición Estándar (Tankōbon)',
    volumeNumber: 1,
    malId: 11,
    title: 'Naruto',
    japaneseTitle: 'NARUTO -ナルト-',
    volumeLabel: 'Tomo #1',
    author: 'Masashi Kishimoto',
    genre: 'Shonen',
    subgenre: 'Aventura ninja',
    editorial: 'Planeta',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 192,
    cover: '',
    accentColor: '#F97316',
    badge: 'Clásico',
    popularity: 99,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Naruto Uzumaki, un joven ninja marginado de Konoha que alberga al Zorro de Nueve Colas, sueña con superar todas las pruebas de la academia para convertirse algún día en Hokage.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 8.50,
          originalPrice: 8.95,
          shippingCost: 0,
          shipping: 'Envío gratis con Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Naruto+1+Planeta+Comic&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 8.50,
          originalPrice: 8.95,
          shippingCost: null,
          shipping: 'Gratis desde 19 € o recogida en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Naruto+1+manga',
        },
        {
          store: 'Norma Comics',
          price: 8.50,
          originalPrice: 8.95,
          shippingCost: 3.95,
          shipping: 'Envío 24/48h (+3,95 €)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.normacomics.com/catalogsearch/result/?q=Naruto+1',
        },
      ],
      MX: [
        {
          store: 'Panini México',
          price: 149,
          shippingCost: null,
          shipping: 'Envío gratis desde $599 MXN',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Naruto+1',
        },
        {
          store: 'Amazon MX',
          price: 139,
          originalPrice: 149,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Naruto+1+Panini+manga&tag=tenkaivaultmx-20',
        },
        {
          store: 'Mercado Libre',
          price: 149,
          shippingCost: null,
          shipping: 'Envío según código postal',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://listado.mercadolibre.com.mx/naruto-manga-tomo-1',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 10.50,
          originalPrice: 11.90,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Naruto+1+manga',
        },
        {
          store: 'Amazon Global',
          price: 10.90,
          shippingCost: null,
          shipping: 'Importación según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com/s?k=Naruto+Vol+1+Spanish&tag=tenkaivaultus-20',
        },
      ],
    },
  },
  {
    id: 'naruto-5',
    seriesId: 'naruto',
    seriesTitle: 'Naruto',
    editionName: 'Edición Estándar (Tankōbon)',
    volumeNumber: 5,
    malId: 11,
    title: 'Naruto',
    japaneseTitle: 'NARUTO -ナルト-',
    volumeLabel: 'Tomo #5',
    author: 'Masashi Kishimoto',
    genre: 'Shonen',
    subgenre: 'Aventura ninja',
    editorial: 'Planeta',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 192,
    cover: '',
    accentColor: '#F97316',
    badge: 'Vol. 5',
    popularity: 95,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      '¡Comienzan los exámenes de ascenso a Chūnin! Naruto, Sasuke y Sakura se enfrentan a la primera prueba escrita de Ibiki Morino antes de adentrarse en el peligroso Bosque de la Muerte.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 8.50,
          originalPrice: 8.95,
          shippingCost: 0,
          shipping: 'Envío gratis con Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Naruto+5+Planeta+Comic&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 8.50,
          originalPrice: 8.95,
          shippingCost: null,
          shipping: 'Gratis desde 19 € o recogida en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Naruto+5+manga',
        },
        {
          store: 'Fnac ES',
          price: 8.50,
          originalPrice: 8.95,
          shippingCost: 2.99,
          shipping: 'Envío estándar (+2,99 €)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.fnac.es/SearchResult/ResultList.aspx?Search=Naruto+5+manga',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 142,
          originalPrice: 149,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Naruto+5+Panini+manga&tag=tenkaivaultmx-20',
        },
        {
          store: 'Panini México',
          price: 149,
          shippingCost: null,
          shipping: 'Envío gratis desde $599 MXN',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Naruto+5',
        },
        {
          store: 'Buscalibre MX',
          price: 159,
          shippingCost: null,
          shipping: 'Envío según código postal',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com.mx/libros/search?q=Naruto+5+manga',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 10.60,
          originalPrice: 11.90,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Naruto+5+manga',
        },
        {
          store: 'Amazon Global',
          price: 11.20,
          shippingCost: null,
          shipping: 'Importación según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com/s?k=Naruto+Vol+5+Spanish&tag=tenkaivaultus-20',
        },
      ],
    },
  },
  {
    id: 'naruto-remix-1',
    seriesId: 'naruto',
    seriesTitle: 'Naruto',
    editionName: 'Edición Jump Remix (3 en 1)',
    volumeNumber: 1,
    malId: 11,
    title: 'Naruto (Jump Remix)',
    japaneseTitle: 'NARUTO -ナルト-',
    volumeLabel: 'Remix #1 (3 en 1)',
    author: 'Masashi Kishimoto',
    genre: 'Shonen',
    subgenre: 'Aventura ninja',
    editorial: 'Planeta',
    format: 'Edición Ómnibus 3 en 1 · ~600 págs.',
    pages: 592,
    cover: '',
    accentColor: '#EA580C',
    badge: '3 en 1',
    popularity: 92,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Edición recopilatoria de gran volumen que agrupa los tres primeros tomos de Naruto en un solo tomo económico con lomo ilustrado.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 17.05,
          originalPrice: 17.95,
          shippingCost: 0,
          shipping: 'Envío gratis con Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Naruto+Jump+Remix+1+Planeta&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 17.05,
          originalPrice: 17.95,
          shippingCost: 0,
          shipping: 'Recogida gratis en librería',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Naruto+Jump+Remix+1',
        },
      ],
      MX: [
        {
          store: 'Buscalibre MX',
          price: 389,
          originalPrice: 439,
          shippingCost: null,
          shipping: 'Importación Planeta Cómic · envío según zona',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com.mx/libros/search?q=Naruto+Jump+Remix+1',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 19.90,
          originalPrice: 22.50,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Naruto+Jump+Remix+1',
        },
      ],
    },
  },
  {
    id: 'blue-lock-1',
    seriesId: 'blue-lock',
    seriesTitle: 'Blue Lock',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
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
    badge: '-20%',
    popularity: 99,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Tras la eliminación de Japón en el Mundial, 300 jóvenes delanteros son encerrados en unas instalaciones de alto rendimiento donde solo el egoísta definitivo sobrevivirá para liderar la selección.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 6.80,
          originalPrice: 8.50,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Blue+Lock+1+Planeta+Comic&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 7.65,
          originalPrice: 8.50,
          shippingCost: 0,
          shipping: 'Recogida gratis en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Blue+Lock+1',
        },
        {
          store: 'Norma Comics',
          price: 8.08,
          originalPrice: 8.50,
          shippingCost: 3.95,
          shipping: 'Envío 24/48h (+3,95 €)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.normacomics.com/catalogsearch/result/?q=Blue+Lock+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 119,
          originalPrice: 149,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Blue+Lock+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Mercado Libre',
          price: 128,
          originalPrice: 149,
          shippingCost: null,
          shipping: 'Envío Full según código postal',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://listado.mercadolibre.com.mx/blue-lock-tomo-1',
        },
        {
          store: 'Panini México',
          price: 149,
          shippingCost: null,
          shipping: 'Tienda oficial · envío gratis desde $599 MXN',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Blue+Lock',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 8.90,
          originalPrice: 11.20,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Blue+Lock+1',
        },
        {
          store: 'Amazon Global',
          price: 9.80,
          originalPrice: 11.50,
          shippingCost: null,
          shipping: 'Importación según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com/s?k=Blue+Lock+1+Spanish&tag=tenkaivaultus-20',
        },
        {
          store: 'Mercado Libre',
          price: 10.50,
          shippingCost: null,
          shipping: 'Stock local según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.mercadolibre.com/',
        },
      ],
    },
  },
  {
    id: 'blue-lock-12',
    seriesId: 'blue-lock',
    seriesTitle: 'Blue Lock',
    editionName: 'Edición Tankōbon',
    volumeNumber: 12,
    malId: 114745,
    title: 'Blue Lock',
    japaneseTitle: 'ブルーロック',
    volumeLabel: 'Tomo #12',
    author: 'Muneyuki Kaneshiro & Yusuke Nomura',
    genre: 'Deportes',
    subgenre: 'Fútbol',
    editorial: 'Planeta',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 192,
    cover: './covers/blue-lock.jpg',
    accentColor: '#2563EB',
    badge: 'Tomo #12',
    popularity: 94,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'La tercera selección alcanza su punto crítico mientras Yoichi Isagi intenta sincronizarse con Rin Itoshi y demostrar su valía frente al equipo sub-20 de Japón.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 8.07,
          originalPrice: 8.50,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Blue+Lock+12+Planeta+Comic&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 8.07,
          originalPrice: 8.50,
          shippingCost: 0,
          shipping: 'Recogida gratis en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Blue+Lock+12',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 139,
          originalPrice: 159,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Blue+Lock+12+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Panini México',
          price: 159,
          shippingCost: null,
          shipping: 'Tienda oficial editorial',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Blue+Lock+12',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 9.80,
          originalPrice: 11.50,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Blue+Lock+12',
        },
      ],
    },
  },
  {
    id: 'haikyu-1',
    seriesId: 'haikyu',
    seriesTitle: 'Haikyu!!',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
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
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Shoyo Hinata descubre su pasión por el voleibol pese a su estatura y jura vengar su primera derrota enfrentándose al prodigio Tobio Kageyama... hasta descubrir que ahora juegan en el mismo equipo.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 7.15,
          originalPrice: 7.95,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Haikyu+1+Planeta+Comic&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 6.75,
          originalPrice: 7.95,
          shippingCost: null,
          shipping: 'Gratis desde 19 € o recogida en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Haikyu+1',
        },
        {
          store: 'Fnac ES',
          price: 7.55,
          originalPrice: 7.95,
          shippingCost: 2.99,
          shipping: '5% dto. socios (+2,99 € envío)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.fnac.es/SearchResult/ResultList.aspx?Search=Haikyu+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 132,
          originalPrice: 149,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Haikyu+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Mercado Libre',
          price: 125,
          originalPrice: 149,
          shippingCost: null,
          shipping: 'Envío Full según código postal',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://listado.mercadolibre.com.mx/haikyu-tomo-1',
        },
        {
          store: 'Panini México',
          price: 149,
          shippingCost: null,
          shipping: 'Edición oficial MX',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Haikyu',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 9.20,
          originalPrice: 10.90,
          shippingCost: null,
          shipping: 'Despacho internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Haikyu+1',
        },
        {
          store: 'Amazon Global',
          price: 9.95,
          originalPrice: 11.20,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com/s?k=Haikyu+1+Spanish&tag=tenkaivaultus-20',
        },
      ],
    },
  },
  {
    id: 'haikyu-5',
    seriesId: 'haikyu',
    seriesTitle: 'Haikyu!!',
    editionName: 'Edición Tankōbon',
    volumeNumber: 5,
    malId: 35243,
    title: 'Haikyu!!',
    japaneseTitle: 'ハイキュー!!',
    volumeLabel: 'Tomo #5',
    author: 'Haruichi Furudate',
    genre: 'Deportes',
    subgenre: 'Voleibol',
    editorial: 'Planeta',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 192,
    cover: './covers/haikyu.jpg',
    accentColor: '#EA580C',
    badge: 'Tomo #5',
    popularity: 92,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'El partido amistoso contra el instituto Nekoma pone a prueba el ataque rápido de Hinata y Kageyama frente a la defensa implacable de Kenma Kozume.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 7.55,
          originalPrice: 7.95,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Haikyu+5+Planeta+Comic&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 7.55,
          originalPrice: 7.95,
          shippingCost: 0,
          shipping: 'Recogida gratis en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Haikyu+5',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 139,
          originalPrice: 149,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Haikyu+5+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Panini México',
          price: 149,
          shippingCost: null,
          shipping: 'Tienda oficial MX',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Haikyu+5',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 9.60,
          originalPrice: 11.20,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Haikyu+5',
        },
      ],
    },
  },
  {
    id: 'slam-dunk-1',
    seriesId: 'slam-dunk',
    seriesTitle: 'Slam Dunk',
    editionName: 'Edición Kanzenban',
    volumeNumber: 1,
    malId: 51,
    title: 'Slam Dunk Kanzenban',
    japaneseTitle: 'スラムダンク',
    volumeLabel: 'Kanzenban #1',
    author: 'Takehiko Inoue',
    genre: 'Deportes',
    subgenre: 'Baloncesto',
    editorial: 'Ivrea',
    format: 'Kanzenban · Gran formato + páginas a color',
    pages: 264,
    cover: './covers/slam-dunk.jpg',
    accentColor: '#DC2626',
    badge: 'Kanzenban',
    popularity: 98,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Hanamichi Sakuragi, el temido delincuente pelirrojo con récord de rechazos amorosos, se apunta al club de baloncesto del instituto Shohoku para conquistar a Haruko sin saber que descubrirá su verdadero talento.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 12.30,
          originalPrice: 15.00,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Slam+Dunk+Kanzenban+1+Ivrea&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 13.50,
          originalPrice: 15.00,
          shippingCost: 0,
          shipping: 'Recogida gratis en 24h',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Slam+Dunk+Kanzenban+1',
        },
        {
          store: 'Norma Comics',
          price: 14.25,
          originalPrice: 15.00,
          shippingCost: 3.95,
          shipping: 'Embalaje reforzado (+3,95 €)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.normacomics.com/catalogsearch/result/?q=Slam+Dunk+Kanzenban+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 229,
          originalPrice: 279,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Slam+Dunk+Kanzenban+1&tag=tenkaivaultmx-20',
        },
        {
          store: 'Buscalibre MX',
          price: 245,
          originalPrice: 279,
          shippingCost: null,
          shipping: 'Importación protegida · envío según zona',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com.mx/libros/search?q=Slam+Dunk+Kanzenban+1',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 14.50,
          originalPrice: 17.90,
          shippingCost: null,
          shipping: 'Envío directo según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Slam+Dunk+Kanzenban+1',
        },
        {
          store: 'Amazon Global',
          price: 15.90,
          originalPrice: 18.00,
          shippingCost: null,
          shipping: 'Edición de lujo importada',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com/s?k=Slam+Dunk+Kanzenban+Spanish&tag=tenkaivaultus-20',
        },
      ],
    },
  },
  {
    id: 'slam-dunk-tankobon-1',
    seriesId: 'slam-dunk',
    seriesTitle: 'Slam Dunk',
    editionName: 'Edición Tankōbon (31 tomos)',
    volumeNumber: 1,
    malId: 51,
    title: 'Slam Dunk',
    japaneseTitle: 'スラムダンク',
    volumeLabel: 'Tankōbon #1',
    author: 'Takehiko Inoue',
    genre: 'Deportes',
    subgenre: 'Baloncesto',
    editorial: 'Panini',
    format: 'Tankōbon · Formato estándar',
    pages: 192,
    cover: './covers/slam-dunk.jpg',
    accentColor: '#DC2626',
    badge: 'Tankōbon',
    popularity: 93,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Edición clásica estándar de 31 volúmenes más compacta y ligera para coleccionar la historia completa de Sakuragi y el Shohoku.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 7.60,
          originalPrice: 8.00,
          shippingCost: 0,
          shipping: 'Envío gratis Prime · Reimpresión pendiente',
          inStock: false,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Slam+Dunk+1+Ivrea&tag=tenkaivault-21',
        },
      ],
      MX: [
        {
          store: 'Panini México',
          price: 139,
          shippingCost: null,
          shipping: 'Edición oficial Panini México · Agotado',
          inStock: false,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Slam+Dunk+1',
        },
        {
          store: 'Amazon MX',
          price: 129,
          originalPrice: 139,
          shippingCost: 0,
          shipping: 'Agotado temporalmente',
          inStock: false,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Slam+Dunk+1+Panini&tag=tenkaivaultmx-20',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 9.80,
          originalPrice: 11.50,
          shippingCost: null,
          shipping: 'Sin stock temporal',
          inStock: false,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Slam+Dunk+1+manga',
        },
      ],
    },
  },
  {
    id: 'hajime-no-ippo-1',
    seriesId: 'hajime-no-ippo',
    seriesTitle: 'Hajime no Ippo',
    editionName: 'Edición Doble (2 en 1)',
    volumeNumber: 1,
    malId: 7,
    title: 'Hajime no Ippo',
    japaneseTitle: 'はじめの一歩',
    volumeLabel: 'Tomo #1 (2 en 1)',
    author: 'George Morikawa',
    genre: 'Deportes',
    subgenre: 'Boxeo',
    editorial: 'Planeta',
    format: 'Edición doble · 2 en 1 (384 págs.)',
    pages: 384,
    cover: './covers/hajime-no-ippo.jpg',
    accentColor: '#B91C1C',
    badge: 'Mejor Precio',
    popularity: 91,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'El tímido estudiante Ippo Makunouchi es rescatado del acoso escolar por el boxeador profesional Takamura. Fascinado por el ring, descubre que posee una pegada demoledora capaz de cambiar su vida.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 14.40,
          originalPrice: 16.95,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Hajime+no+Ippo+1+Planeta&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 15.25,
          originalPrice: 16.95,
          shippingCost: 0,
          shipping: 'Recogida gratis en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Hajime+no+Ippo+1',
        },
        {
          store: 'Fnac ES',
          price: 16.10,
          originalPrice: 16.95,
          shippingCost: 2.99,
          shipping: '5% dto. socios (+2,99 € envío)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.fnac.es/SearchResult/ResultList.aspx?Search=Hajime+no+Ippo',
        },
      ],
      MX: [
        {
          store: 'Buscalibre MX',
          price: 299,
          originalPrice: 349,
          shippingCost: null,
          shipping: 'Importación Planeta Cómic',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com.mx/libros/search?q=Hajime+no+Ippo+1',
        },
        {
          store: 'Amazon MX',
          price: 315,
          originalPrice: 349,
          shippingCost: 0,
          shipping: 'Envío internacional gratis',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Hajime+no+Ippo+1+Planeta&tag=tenkaivaultmx-20',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 16.90,
          originalPrice: 19.50,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Hajime+no+Ippo+1',
        },
      ],
    },
  },
  {
    id: 'ao-ashi-1',
    seriesId: 'ao-ashi',
    seriesTitle: 'Ao Ashi',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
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
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Ashito Aoi es un joven futbolista impulsivo de provincias con una visión periférica prodigiosa del campo. Un ojeador de la cantera del Tokio City Esperion decide apostar todo por su talento en bruto.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 7.95,
          originalPrice: 9.50,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Ao+Ashi+1+Norma&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 8.55,
          originalPrice: 9.50,
          shippingCost: 0,
          shipping: 'Recogida gratis en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Ao+Ashi+1',
        },
        {
          store: 'Norma Comics',
          price: 7.40,
          originalPrice: 9.50,
          shippingCost: 3.95,
          shipping: 'Promo inicio (+3,95 € envío)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.normacomics.com/catalogsearch/result/?q=Ao+Ashi+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 165,
          originalPrice: 210,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Ao+Ashi+1+Norma&tag=tenkaivaultmx-20',
        },
        {
          store: 'Buscalibre MX',
          price: 179,
          originalPrice: 210,
          shippingCost: null,
          shipping: 'Importación España · envío según zona',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com.mx/libros/search?q=Ao+Ashi+1',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 9.40,
          originalPrice: 12.00,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Ao+Ashi+1',
        },
      ],
    },
  },
  {
    id: 'one-piece-1',
    seriesId: 'one-piece',
    seriesTitle: 'One Piece',
    editionName: 'Edición Ómnibus 3 en 1',
    volumeNumber: 1,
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
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Monkey D. Luffy zarpa hacia el Grand Line en busca del tesoro legendario One Piece para convertirse en el Rey de los Piratas. Esta edición reúne los tres primeros tomos en un único volumen económico.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 12.70,
          originalPrice: 16.95,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=One+Piece+3+en+1+Planeta&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 14.40,
          originalPrice: 16.95,
          shippingCost: 0,
          shipping: 'Recogida gratis en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=One+Piece+3+en+1',
        },
        {
          store: 'Fnac ES',
          price: 15.25,
          originalPrice: 16.95,
          shippingCost: 2.99,
          shipping: 'Envío 24h (+2,99 €)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.fnac.es/SearchResult/ResultList.aspx?Search=One+Piece+3+en+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 215,
          originalPrice: 285,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=One+Piece+3+en+1&tag=tenkaivaultmx-20',
        },
        {
          store: 'Buscalibre MX',
          price: 249,
          originalPrice: 285,
          shippingCost: null,
          shipping: 'Stock importado · envío según zona',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com.mx/libros/search?q=One+Piece+3+en+1',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 14.20,
          originalPrice: 18.90,
          shippingCost: null,
          shipping: 'Envío a Latinoamérica según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=One+Piece+3+en+1',
        },
      ],
    },
  },
  {
    id: 'one-piece-tankobon-1',
    seriesId: 'one-piece',
    seriesTitle: 'One Piece',
    editionName: 'Edición Tankōbon Individual',
    volumeNumber: 1,
    malId: 13,
    title: 'One Piece',
    japaneseTitle: 'ワンピース',
    volumeLabel: 'Tomo #1',
    author: 'Eiichiro Oda',
    genre: 'Shonen',
    subgenre: 'Aventura pirata',
    editorial: 'Planeta',
    format: 'Tankōbon · Tomo individual clásico',
    pages: 208,
    cover: './covers/one-piece.jpg',
    accentColor: '#0EA5E9',
    badge: 'Tomo #1',
    popularity: 96,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'El primer volumen individual de One Piece: Romance Dawn. Ideal si prefieres coleccionar los tomos sueltos clásicos.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 7.55,
          originalPrice: 7.95,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=One+Piece+1+Planeta+Comic&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 7.55,
          originalPrice: 7.95,
          shippingCost: 0,
          shipping: 'Recogida gratis en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=One+Piece+1+manga',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 139,
          originalPrice: 149,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=One+Piece+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Panini México',
          price: 149,
          shippingCost: null,
          shipping: 'Edición oficial MX',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=One+Piece+1',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 9.90,
          originalPrice: 11.50,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=One+Piece+1+manga',
        },
      ],
    },
  },
  {
    id: 'jujutsu-kaisen-1',
    seriesId: 'jujutsu-kaisen',
    seriesTitle: 'Jujutsu Kaisen',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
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
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Para salvar a sus amigos de una maldición letal, Yuji Itadori ingiere el dedo de Sukuna, el Rey de las Maldiciones, convirtiéndose en el recipiente de un poder oscuro y entrando en la Escuela de Hechicería.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 7.65,
          originalPrice: 8.50,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Jujutsu+Kaisen+1+Norma&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 8.07,
          originalPrice: 8.50,
          shippingCost: 0,
          shipping: 'Recogida gratis en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Jujutsu+Kaisen+1',
        },
        {
          store: 'Norma Comics',
          price: 7.20,
          originalPrice: 8.50,
          shippingCost: 3.95,
          shipping: 'Envío rápido (+3,95 €)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.normacomics.com/catalogsearch/result/?q=Jujutsu+Kaisen+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 118,
          originalPrice: 139,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Jujutsu+Kaisen+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Panini México',
          price: 129,
          originalPrice: 139,
          shippingCost: null,
          shipping: 'Tienda oficial Panini · envío según monto',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Jujutsu+Kaisen',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 8.75,
          originalPrice: 10.50,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Jujutsu+Kaisen+1',
        },
      ],
    },
  },
  {
    id: 'dragon-ball-super-1',
    seriesId: 'dragon-ball-super',
    seriesTitle: 'Dragon Ball Super',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 89734,
    title: 'Dragon Ball Super',
    japaneseTitle: 'ドラゴンボール超',
    volumeLabel: 'Tomo #1',
    author: 'Akira Toriyama & Toyotarou',
    genre: 'Shonen',
    subgenre: 'Artes marciales',
    editorial: 'Panini',
    format: 'Tankōbon · Edición Tomo',
    pages: 192,
    cover: './covers/dragon-ball-super.jpg',
    accentColor: '#F59E0B',
    badge: 'Oferta',
    popularity: 94,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Tras la derrota de Majin Boo, la paz en la Tierra dura poco: Bills, el Dios de la Destrucción, despierta de su letargo buscando al legendario Super Saiyan Dios en una nueva era de torneos multiversales.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 6.75,
          originalPrice: 8.50,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Dragon+Ball+Super+1+Planeta&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 7.65,
          originalPrice: 8.50,
          shippingCost: 0,
          shipping: 'Recogida gratis en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Dragon+Ball+Super+1',
        },
        {
          store: 'Fnac ES',
          price: 7.95,
          originalPrice: 8.50,
          shippingCost: 2.99,
          shipping: 'Envío 24/48h (+2,99 €)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.fnac.es/SearchResult/ResultList.aspx?Search=Dragon+Ball+Super+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 119,
          originalPrice: 139,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Dragon+Ball+Super+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Panini México',
          price: 112,
          originalPrice: 139,
          shippingCost: null,
          shipping: 'Oferta tienda oficial · envío según monto',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Dragon+Ball+Super',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 8.50,
          originalPrice: 10.60,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Dragon+Ball+Super+1',
        },
      ],
    },
  },
  {
    id: 'chainsaw-man-1',
    seriesId: 'chainsaw-man',
    seriesTitle: 'Chainsaw Man',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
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
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Denji malvive cazando demonios junto a Pochita para saldar las deudas heredadas de su padre. Tras una traición mortal, ambos se fusionan en un ser híbrido con motosierras capaz de despedazar cualquier amenaza.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 7.35,
          originalPrice: 9.00,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Chainsaw+Man+1+Norma&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 8.55,
          originalPrice: 9.00,
          shippingCost: 0,
          shipping: 'Recogida gratis en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Chainsaw+Man+1',
        },
        {
          store: 'Norma Comics',
          price: 7.90,
          originalPrice: 9.00,
          shippingCost: 3.95,
          shipping: 'Envío 24h (+3,95 €)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.normacomics.com/catalogsearch/result/?q=Chainsaw+Man+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 122,
          originalPrice: 149,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Chainsaw+Man+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Panini México',
          price: 149,
          shippingCost: null,
          shipping: 'Edición oficial MX',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Chainsaw+Man',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 8.95,
          originalPrice: 11.00,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Chainsaw+Man+1',
        },
      ],
    },
  },
  {
    id: 'my-hero-academia-1',
    seriesId: 'my-hero-academia',
    seriesTitle: 'My Hero Academia',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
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
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'En un mundo donde el 80% de la población nace con dones sobrehumanos, Izuku Midoriya sueña con ingresar en la Academia U.A. pese a no tener poderes... hasta heredar el legendario One For All.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 6.80,
          originalPrice: 8.00,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=My+Hero+Academia+1+Planeta&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 6.40,
          originalPrice: 8.00,
          shippingCost: null,
          shipping: 'Envío gratis desde 19 €',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=My+Hero+Academia+1',
        },
        {
          store: 'Fnac ES',
          price: 7.60,
          originalPrice: 8.00,
          shippingCost: 2.99,
          shipping: '5% dto. socios (+2,99 € envío)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.fnac.es/SearchResult/ResultList.aspx?Search=My+Hero+Academia+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 119,
          originalPrice: 139,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=My+Hero+Academia+1+Panini&tag=tenkaivaultmx-20',
        },
        {
          store: 'Panini México',
          price: 111,
          originalPrice: 139,
          shippingCost: null,
          shipping: 'Descuento oficial -20%',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=My+Hero+Academia',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 8.40,
          originalPrice: 10.50,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=My+Hero+Academia+1',
        },
      ],
    },
  },
  {
    id: 'hunter-x-hunter-1',
    seriesId: 'hunter-x-hunter',
    seriesTitle: 'Hunter x Hunter',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 26,
    title: 'Hunter x Hunter',
    japaneseTitle: 'HUNTER×HUNTER',
    volumeLabel: 'Tomo #1',
    author: 'Yoshihiro Togashi',
    genre: 'Shonen',
    subgenre: 'Aventura y estrategia',
    editorial: 'Panini',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 192,
    cover: '',
    accentColor: '#16A34A',
    badge: 'Clásico',
    popularity: 98,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Gon Freecss descubre que su padre está vivo y es uno de los mejores Cazadores del mundo. Decidido a seguir sus pasos, parte hacia el peligroso Examen de Cazador.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 8.50,
          originalPrice: 9.00,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Hunter+x+Hunter+1+Panini&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 8.55,
          originalPrice: 9.00,
          shippingCost: 0,
          shipping: 'Recogida gratis en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Hunter+x+Hunter+1',
        },
        {
          store: 'Fnac ES',
          price: 8.55,
          originalPrice: 9.00,
          shippingCost: 2.99,
          shipping: '5% dto. socios (+2,99 € envío)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.fnac.es/SearchResult/ResultList.aspx?Search=Hunter+x+Hunter+1',
        },
      ],
      MX: [
        {
          store: 'Panini México',
          price: 139,
          originalPrice: 159,
          shippingCost: null,
          shipping: 'Edición oficial Panini México',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Hunter+x+Hunter+1',
        },
        {
          store: 'Amazon MX',
          price: 145,
          originalPrice: 159,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Hunter+x+Hunter+1+Panini&tag=tenkaivaultmx-20',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 9.90,
          originalPrice: 11.50,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Hunter+x+Hunter+1',
        },
      ],
    },
  },
  {
    id: 'hunter-x-hunter-11',
    seriesId: 'hunter-x-hunter',
    seriesTitle: 'Hunter x Hunter',
    editionName: 'Edición Tankōbon',
    volumeNumber: 11,
    malId: 26,
    title: 'Hunter x Hunter',
    japaneseTitle: 'HUNTER×HUNTER',
    volumeLabel: 'Tomo #11 (Arco Yorknew)',
    author: 'Yoshihiro Togashi',
    genre: 'Shonen',
    subgenre: 'Aventura y estrategia',
    editorial: 'Panini',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 192,
    cover: '',
    accentColor: '#16A34A',
    badge: 'Destacado',
    popularity: 95,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'El choque contra la Brigada Fantasma en Ciudad Yorknew llega a su clímax mientras Kurapika pone a prueba el juramento de sus cadenas Nen.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 8.55,
          originalPrice: 9.00,
          shippingCost: 0,
          shipping: 'Reimpresión en curso · Sin stock',
          inStock: false,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Hunter+x+Hunter+11+Panini&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 8.55,
          originalPrice: 9.00,
          shippingCost: null,
          shipping: 'Agotado temporalmente',
          inStock: false,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Hunter+x+Hunter+11',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 149,
          originalPrice: 159,
          shippingCost: 0,
          shipping: 'Sin existencias por ahora',
          inStock: false,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Hunter+x+Hunter+11+Panini&tag=tenkaivaultmx-20',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 10.20,
          originalPrice: 11.90,
          shippingCost: null,
          shipping: 'Sin stock temporal',
          inStock: false,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Hunter+x+Hunter+11',
        },
      ],
    },
  },
  {
    id: 'kaguya-sama-1',
    seriesId: 'kaguya-sama',
    seriesTitle: 'Kaguya-sama: Love is War',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 90125,
    title: 'Kaguya-sama: Love is War',
    japaneseTitle: 'かぐや様は告らせたい',
    volumeLabel: 'Tomo #1',
    author: 'Aka Akasaka',
    genre: 'Comedia romántica',
    subgenre: 'Comedia escolar y duelo mental',
    editorial: 'Ivrea',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 200,
    cover: '',
    accentColor: '#EC4899',
    badge: 'Top Romcom',
    popularity: 95,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'En la élite de la Academia Shuchiin, Miyuki Shirogane y Kaguya Shinomiya libran una guerra psicológica diaria para obligar al otro a confesarse primero.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 8.55,
          originalPrice: 9.00,
          shippingCost: 0,
          shipping: 'Envío gratis con Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Kaguya+sama+1+Ivrea&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 8.55,
          originalPrice: 9.00,
          shippingCost: null,
          shipping: 'Gratis desde 19 € o recogida en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Kaguya+sama+1+manga',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 139,
          originalPrice: 159,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Kaguya+sama+1+Panini&tag=tenkaivaultmx-20',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 10.40,
          originalPrice: 12.00,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Kaguya+sama+1',
        },
      ],
    },
  },
  {
    id: 'horimiya-1',
    seriesId: 'horimiya',
    seriesTitle: 'Horimiya',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 42451,
    title: 'Horimiya',
    japaneseTitle: 'ホリミヤ',
    volumeLabel: 'Tomo #1',
    author: 'HERO · Daisuke Hagiwara',
    genre: 'Comedia romántica',
    subgenre: 'Recuentos de la vida y romance',
    editorial: 'Norma',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 178,
    cover: '',
    accentColor: '#F43F5E',
    badge: 'Favorito',
    popularity: 93,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Kyoko Hori, popular en clase pero hogareña en casa, descubre el lado relajado y tatuado de su reservado compañero Izumi Miyamura, iniciando una amistad inolvidable.',
    offers: {
      ES: [
        {
          store: 'Norma Comics',
          price: 8.55,
          originalPrice: 9.00,
          shippingCost: 3.95,
          shipping: 'Envío 24/48h (+3,95 €)',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.normacomics.com/catalogsearch/result/?q=Horimiya+1',
        },
        {
          store: 'Amazon ES',
          price: 8.55,
          originalPrice: 9.00,
          shippingCost: 0,
          shipping: 'Envío gratis con Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Horimiya+1+Norma&tag=tenkaivault-21',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 145,
          originalPrice: 159,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Horimiya+1+Panini&tag=tenkaivaultmx-20',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 10.10,
          originalPrice: 11.80,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Horimiya+1',
        },
      ],
    },
  },
  {
    id: 'komi-san-1',
    seriesId: 'komi-san',
    seriesTitle: 'Komi-san no puede comunicarse',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 99007,
    title: 'Komi-san no puede comunicarse',
    japaneseTitle: '古見さんは、コミュ症です。',
    volumeLabel: 'Tomo #1',
    author: 'Tomohito Oda',
    genre: 'Comedia romántica',
    subgenre: 'Comedia escolar',
    editorial: 'Ivrea',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 192,
    cover: '',
    accentColor: '#A855F7',
    badge: 'Éxito',
    popularity: 91,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Shoko Komi es admirada por todo su instituto pero sufre ansiedad social extrema. Con la ayuda de Hitohito Tadano, se propone conseguir cien amigos.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 8.55,
          originalPrice: 9.00,
          shippingCost: 0,
          shipping: 'Envío gratis con Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Komi+san+1+Ivrea&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 8.55,
          originalPrice: 9.00,
          shippingCost: null,
          shipping: 'Gratis desde 19 € o recogida en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Komi+san+1+manga',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 139,
          originalPrice: 159,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Komi+san+1+Panini&tag=tenkaivaultmx-20',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 9.95,
          originalPrice: 11.50,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Komi+san+no+puede+comunicarse+1',
        },
      ],
    },
  },
  {
    id: 'sono-bisque-doll-1',
    seriesId: 'sono-bisque-doll',
    seriesTitle: 'My Dress-Up Darling',
    editionName: 'Edición Tankōbon',
    volumeNumber: 1,
    malId: 112268,
    title: 'My Dress-Up Darling',
    japaneseTitle: 'その着せ替え人形は恋をする',
    volumeLabel: 'Tomo #1',
    author: 'Shinichi Fukuda',
    genre: 'Comedia romántica',
    subgenre: 'Cosplay y romance',
    editorial: 'Panini',
    format: 'Tankōbon · Rústica con sobrecubierta',
    pages: 196,
    cover: '',
    accentColor: '#FB7185',
    badge: 'Popular',
    popularity: 92,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Wakana Gojo, apasionado por confeccionar muñecas Hina, une su talento de costura con la extrovertida Marin Kitagawa para diseñar los cosplays de sus personajes favoritos.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 8.50,
          originalPrice: 8.95,
          shippingCost: 0,
          shipping: 'Envío gratis con Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=My+Dress+Up+Darling+1+Panini&tag=tenkaivault-21',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 139,
          originalPrice: 159,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=My+Dress+Up+Darling+1+Panini&tag=tenkaivaultmx-20',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 10.15,
          originalPrice: 11.75,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=My+Dress+Up+Darling+1',
        },
      ],
    },
  },
  {
    id: 'berserk-maximum-1',
    seriesId: 'berserk',
    seriesTitle: 'Berserk',
    editionName: 'Edición Maximum (2 en 1)',
    volumeNumber: 1,
    malId: 2,
    title: 'Berserk',
    japaneseTitle: 'ベルセルク',
    volumeLabel: 'Tomo #1 (Maximum)',
    author: 'Kentaro Miura',
    genre: 'Seinen',
    subgenre: 'Fantasía oscura',
    editorial: 'Panini',
    format: 'Maximum 2 en 1 · Gran formato',
    pages: 448,
    cover: '',
    accentColor: '#EF4444',
    badge: 'Obra maestra',
    popularity: 98,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Guts, el Espadachín Negro marcado por el sacrificio, recorre un mundo medieval implacable enfrentándose a apóstoles demoníacos con su colosal espada Matadragones.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 16.10,
          originalPrice: 16.95,
          shippingCost: 0,
          shipping: 'Envío gratis con Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Berserk+Maximum+1+Panini&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 16.10,
          originalPrice: 16.95,
          shippingCost: null,
          shipping: 'Reposición pendiente en tienda',
          inStock: false,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/?q=Berserk+Maximum+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 299,
          originalPrice: 349,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Berserk+1+Panini&tag=tenkaivaultmx-20',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 18.90,
          originalPrice: 21.50,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Berserk+Maximum+1',
        },
      ],
    },
  },
  {
    id: 'vinland-saga-1',
    seriesId: 'vinland-saga',
    seriesTitle: 'Vinland Saga',
    editionName: 'Edición Cartoné (2 en 1)',
    volumeNumber: 1,
    malId: 642,
    title: 'Vinland Saga',
    japaneseTitle: 'ヴィンランド・サガ',
    volumeLabel: 'Tomo #1 (Doble)',
    author: 'Makoto Yukimura',
    genre: 'Seinen',
    subgenre: 'Histórico y aventura vikinga',
    editorial: 'Planeta',
    format: 'Cartoné · Edición doble',
    pages: 432,
    cover: '',
    accentColor: '#38BDF8',
    badge: 'Seinen top',
    popularity: 94,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Thorfinn crece entre mercenarios vikingos buscando venganza por la muerte de su padre, mientras descubre el verdadero significado de un guerrero y la tierra prometida de Vinland.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 14.20,
          originalPrice: 14.95,
          shippingCost: 0,
          shipping: 'Envío gratis con Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Vinland+Saga+1+Planeta&tag=tenkaivault-21',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 249,
          originalPrice: 279,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Vinland+Saga+1+Panini&tag=tenkaivaultmx-20',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 16.50,
          originalPrice: 18.90,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Vinland+Saga+1',
        },
      ],
    },
  },
  {
    id: 'haikyu-pack-inicio',
    seriesId: 'haikyu',
    seriesTitle: 'Haikyu!!',
    editionName: 'Pack Inicio (Tomos 1–3)',
    volumeNumber: 1,
    malId: 35243,
    title: 'Haikyu!! (Pack Inicio)',
    japaneseTitle: 'ハイキュー!!',
    volumeLabel: 'Pack Tomos #1–3',
    author: 'Haruichi Furudate',
    genre: 'Deportes',
    subgenre: 'Voleibol',
    editorial: 'Planeta',
    format: 'Pack inicio · Lote 3 primeros tomos',
    pages: 576,
    cover: './covers/haikyu.jpg',
    accentColor: '#EA580C',
    badge: 'Pack Inicio',
    popularity: 94,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Lote de iniciación con los tres primeros volúmenes de Haikyu!! para seguir el ingreso de Hinata y Kageyama al club de voleibol del instituto Karasuno.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 21.50,
          originalPrice: 25.50,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Haikyu+Pack+1+2+3+Planeta&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 22.90,
          originalPrice: 25.50,
          shippingCost: 0,
          shipping: 'Recogida gratis en tienda',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/busqueda-libros?busqueda=Haikyu+Pack+Planeta',
        },
      ],
      MX: [
        {
          store: 'Panini México',
          price: 399,
          originalPrice: 447,
          shippingCost: 0,
          shipping: 'Envío gratis incluido',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Haikyu+pack',
        },
        {
          store: 'Amazon MX',
          price: 419,
          originalPrice: 447,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Haikyu+Pack+1+3+Panini&tag=tenkaivaultmx-20',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 24.90,
          originalPrice: 29.90,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Haikyu+Pack+1+3',
        },
      ],
    },
  },
  {
    id: 'blue-lock-pack-inicio',
    seriesId: 'blue-lock',
    seriesTitle: 'Blue Lock',
    editionName: 'Pack Inicio (Tomos 1–3)',
    volumeNumber: 1,
    malId: 114745,
    title: 'Blue Lock (Pack Inicio)',
    japaneseTitle: 'ブルーロック',
    volumeLabel: 'Pack Tomos #1–3',
    author: 'Muneyuki Kaneshiro & Yusuke Nomura',
    genre: 'Deportes',
    subgenre: 'Fútbol',
    editorial: 'Planeta',
    format: 'Pack inicio · Lote 3 primeros tomos',
    pages: 576,
    cover: './covers/blue-lock.jpg',
    accentColor: '#2563EB',
    badge: 'Pack Inicio',
    popularity: 95,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Set de arranque con los tomos #1, #2 y #3 de Blue Lock para completar de una sola compra la primera fase de selección del proyecto.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 20.95,
          originalPrice: 25.50,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Blue+Lock+Pack+1+2+3&tag=tenkaivault-21',
        },
        {
          store: 'Norma Comics',
          price: 23.95,
          originalPrice: 25.50,
          shippingCost: 0,
          shipping: 'Envío gratis desde 20 €',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.normacomics.com/catalogsearch/result/?q=Blue+Lock+Pack',
        },
      ],
      MX: [
        {
          store: 'Panini México',
          price: 389,
          originalPrice: 447,
          shippingCost: 0,
          shipping: 'Envío gratis promocional',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://tiendapanini.com.mx/catalogsearch/result/?q=Blue+Lock+pack',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 25.40,
          originalPrice: 29.90,
          shippingCost: null,
          shipping: 'Envío internacional según país',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Blue+Lock+Pack+1+3',
        },
      ],
    },
  },
  {
    id: 'naruto-box-set-1',
    seriesId: 'naruto',
    seriesTitle: 'Naruto',
    editionName: 'Box Set 1 (Tomos 1–27)',
    volumeNumber: 1,
    malId: 11,
    title: 'Naruto Box Set 1',
    japaneseTitle: 'NARUTO -ナルト-',
    volumeLabel: 'Box Set Tomos #1–27',
    author: 'Masashi Kishimoto',
    genre: 'Shonen',
    subgenre: 'Aventura ninja',
    editorial: 'Planeta',
    format: 'Box Set · Cofre coleccionista con póster',
    pages: 5184,
    cover: '',
    accentColor: '#EA580C',
    badge: 'Box Set',
    popularity: 93,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Cofre recopilatorio completo de la primera etapa de Naruto (tomos 1 al 27) con caja ilustrada rígida y extras editoriales para coleccionistas.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 169.00,
          originalPrice: 215.00,
          shippingCost: 0,
          shipping: 'Envío gratis 24/48h',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=Naruto+Box+Set+1+manga&tag=tenkaivault-21',
        },
        {
          store: 'Casa del Libro',
          price: 184.50,
          originalPrice: 215.00,
          shippingCost: 0,
          shipping: 'Envío gratis asegurado',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.casadellibro.com/busqueda-libros?busqueda=Naruto+Box+Set+1',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 3190,
          originalPrice: 3990,
          shippingCost: 0,
          shipping: 'Envío gratis incluido',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=Naruto+Box+Set+1&tag=tenkaivaultmx-20',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 179.00,
          originalPrice: 220.00,
          shippingCost: 0,
          shipping: 'Envío internacional incluido',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=Naruto+Box+Set+1',
        },
      ],
    },
  },
  {
    id: 'one-piece-box-set-1',
    seriesId: 'one-piece',
    seriesTitle: 'One Piece',
    editionName: 'Box Set East Blue (Tomos 1–23)',
    volumeNumber: 1,
    malId: 13,
    title: 'One Piece Box Set 1',
    japaneseTitle: 'ONE PIECE',
    volumeLabel: 'Box Set Tomos #1–23',
    author: 'Eiichiro Oda',
    genre: 'Shonen',
    subgenre: 'Aventura épica',
    editorial: 'Planeta',
    format: 'Box Set · Cofre East Blue & Alabasta',
    pages: 4416,
    cover: './covers/one-piece.jpg',
    accentColor: '#DC2626',
    badge: 'Box Set',
    popularity: 95,
    verifiedAt: CATALOG_VERIFIED_AT,
    synopsis:
      'Cofre de colección que reúne las primeras sagas desde East Blue hasta Alabasta en estuche ilustrado de tapa dura con libreto especial.',
    offers: {
      ES: [
        {
          store: 'Amazon ES',
          price: 154.00,
          originalPrice: 189.00,
          shippingCost: 0,
          shipping: 'Envío gratis Prime',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.es/s?k=One+Piece+Box+Set+1+manga&tag=tenkaivault-21',
        },
      ],
      MX: [
        {
          store: 'Amazon MX',
          price: 2890,
          originalPrice: 3450,
          shippingCost: 0,
          shipping: 'Envío gratis incluido',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.amazon.com.mx/s?k=One+Piece+Box+Set+1&tag=tenkaivaultmx-20',
        },
      ],
      LATAM: [
        {
          store: 'Buscalibre',
          price: 162.00,
          originalPrice: 199.00,
          shippingCost: 0,
          shipping: 'Envío internacional incluido',
          inStock: true,
          verifiedAt: CATALOG_VERIFIED_AT,
          url: 'https://www.buscalibre.com/libros/search?q=One+Piece+Box+Set+1',
        },
      ],
    },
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
