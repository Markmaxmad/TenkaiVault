import { StoreKey } from '../types/catalogManga';
import { RegionCode } from '../types/manga';

/**
 * ============================================================================
 * CONFIGURACIÓN CENTRAL DE AFILIADOS (`AFFILIATE_SETTINGS`)
 * ============================================================================
 * Edita aquí tus códigos o parámetros de afiliado cuando los tengas listos.
 * - `amazonTag`: tu tag de afiliado de Amazon (ej. "mi-tag-20" o "tag=mi-tag-20")
 * - `buscalibreParam`: parámetro de afiliado de Buscalibre (ej. "a_aid=tu_id")
 * - `mercadoLibreParam`: parámetro de afiliado de Mercado Libre (ej. "matt_tool=...&matt_word=...")
 */
export const AFFILIATE_SETTINGS = {
  /** Amazon Global / Kindle USD (Amazon Associates): ej. "mi-tag-20" */
  amazonTag: '',
  /** Buscalibre USD (Post Affiliate Pro): ej. "a_aid=tu_id" o solo "tu_id" */
  buscalibreParam: '',
  /** Mercado Libre: ej. "matt_tool=...&matt_word=..." */
  mercadoLibreParam: '',
  /** Apple Books USD (Apple Services Performance Partners / Partnerize): tu token `at` */
  appleBooksToken: '',
  /** Campaña opcional `ct` para Apple Books (ej. "tenkaivault") */
  appleBooksCampaign: '',
  /** Google Play Libros USD (Partnerize): tu `camref` para enlace directo o parámetro personalizado */
  googlePlayCamref: '',
  googlePlayParam: '',
  /** MangaMart USD (acuerdo directo con creador): parámetro opcional `ref=...` o código */
  mangaMartParam: '',
};

/**
 * URLs base de búsqueda por tienda para el modo respaldo ("Consultar precio en la página").
 * Actualiza estas rutas con los dominios exactos de tu país cuando estés listo.
 */
export interface FallbackStoreConfig {
  key: StoreKey;
  nombre: string;
  searchBaseUrl: string;
  buildSearchUrl: (query: string, region?: RegionCode) => string;
}

export const STORE_FALLBACK_SEARCH: Record<StoreKey, FallbackStoreConfig> = {
  buscalibre: {
    key: 'buscalibre',
    nombre: 'Buscalibre',
    searchBaseUrl: 'https://www.buscalibre.com/libros/search?q=',
    buildSearchUrl: (query: string, region?: RegionCode) => {
      const domain = region === 'MX' ? 'www.buscalibre.com.mx' : 'www.buscalibre.com';
      return `https://${domain}/libros/search?q=${encodeURIComponent(query.trim())}`;
    },
  },
  amazon: {
    key: 'amazon',
    nombre: 'Amazon',
    searchBaseUrl: 'https://www.amazon.com/s?k=',
    buildSearchUrl: (query: string, region?: RegionCode) => {
      const domain =
        region === 'ES'
          ? 'www.amazon.es'
          : region === 'MX'
            ? 'www.amazon.com.mx'
            : 'www.amazon.com';
      return `https://${domain}/s?k=${encodeURIComponent(query.trim())}&i=stripbooks`;
    },
  },
  mercadolibre: {
    key: 'mercadolibre',
    nombre: 'Mercado Libre',
    searchBaseUrl: 'https://listado.mercadolibre.com.mx/',
    buildSearchUrl: (query: string, region?: RegionCode) => {
      const domain =
        region === 'LATAM'
          ? 'listado.mercadolibre.com.ar'
          : 'listado.mercadolibre.com.mx';
      const slug = query
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[^\w\u00C0-\u024F-]+/g, '');
      return `https://${domain}/${encodeURIComponent(slug || query.trim())}`;
    },
  },
};

function readCleanEnvTag(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/^['"]+|['"]+$/g, '').trim();
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  if (
    lower === 'undefined' ||
    lower === 'null' ||
    lower.startsWith('your_') ||
    lower.startsWith('my_') ||
    lower.includes('placeholder')
  ) {
    return '';
  }
  return cleaned;
}

function getEnvSafe(): Record<string, unknown> {
  try {
    return (import.meta as unknown as { env?: Record<string, unknown> })?.env || {};
  } catch {
    return {};
  }
}

function inferStoreIdFromUrl(parsed: URL): string {
  const host = parsed.hostname.toLowerCase();
  if (host.includes('amazon.es')) return 'amazon-es';
  if (host.includes('amazon.com.mx')) return 'amazon-mx';
  if (host.includes('amazon.')) return 'amazon-global';
  if (host.includes('mercadolibre.') || host.includes('mercadolivre.')) return 'mercado-libre';
  if (host.includes('buscalibre.com.mx')) return 'buscalibre-mx';
  if (host.includes('buscalibre.')) return 'buscalibre';
  if (host.includes('casadellibro.')) return 'casa-del-libro';
  if (host.includes('books.apple.com')) return 'apple-books';
  if (host.includes('play.google.com')) return 'google-play-books';
  if (host.includes('mangamart.')) return 'mangamart';
  return '';
}

interface StoreAffiliateDirective {
  rawParam: string;
  linkTemplate: string;
}

function resolveDirectiveForStore(storeOrId: string): StoreAffiliateDirective {
  const cleanStore = (storeOrId || '').trim().toLowerCase();
  const env = getEnvSafe();

  if (
    cleanStore === 'amazon' ||
    cleanStore === 'amazon-es' ||
    cleanStore === 'amazon-mx' ||
    cleanStore === 'amazon-global' ||
    cleanStore === 'kindle' ||
    cleanStore.includes('amazon')
  ) {
    const centralTag = AFFILIATE_SETTINGS.amazonTag.trim().replace(/^[?&]+/, '');
    if (centralTag) {
      return {
        rawParam: centralTag.includes('=') ? centralTag : `tag=${centralTag}`,
        linkTemplate: '',
      };
    }

    const envTag =
      (cleanStore === 'amazon-es' && readCleanEnvTag(env.VITE_AMAZON_ES_TAG)) ||
      (cleanStore === 'amazon-mx' && readCleanEnvTag(env.VITE_AMAZON_MX_TAG)) ||
      ((cleanStore === 'amazon-global' || cleanStore === 'kindle') &&
        readCleanEnvTag(env.VITE_AMAZON_GLOBAL_TAG)) ||
      readCleanEnvTag(env.VITE_AMAZON_TAG) ||
      '';
    return { rawParam: envTag ? `tag=${envTag}` : '', linkTemplate: '' };
  }

  if (
    cleanStore === 'buscalibre' ||
    cleanStore === 'buscalibre-mx' ||
    cleanStore.includes('buscalibre')
  ) {
    const centralParam = AFFILIATE_SETTINGS.buscalibreParam.trim().replace(/^[?&]+/, '');
    if (centralParam) {
      return {
        rawParam: centralParam.includes('=') ? centralParam : `a_aid=${centralParam}`,
        linkTemplate: '',
      };
    }
    const envTag = readCleanEnvTag(env.VITE_BUSCALIBRE_TAG);
    return {
      rawParam: envTag ? (envTag.includes('=') ? envTag : `a_aid=${envTag}`) : '',
      linkTemplate: '',
    };
  }

  if (
    cleanStore === 'mercadolibre' ||
    cleanStore === 'mercado-libre' ||
    cleanStore.includes('mercado')
  ) {
    const centralParam = AFFILIATE_SETTINGS.mercadoLibreParam.trim().replace(/^[?&]+/, '');
    if (centralParam) {
      return {
        rawParam: centralParam.includes('=') ? centralParam : `ref=${centralParam}`,
        linkTemplate: '',
      };
    }
    const envTag = readCleanEnvTag(env.VITE_MERCADOLIBRE_TAG);
    return {
      rawParam: envTag ? (envTag.includes('=') ? envTag : `ref=${envTag}`) : '',
      linkTemplate: '',
    };
  }

  if (cleanStore === 'apple-books' || cleanStore.includes('apple books') || cleanStore === 'ibooks') {
    const token =
      AFFILIATE_SETTINGS.appleBooksToken.trim() || readCleanEnvTag(env.VITE_APPLE_BOOKS_TOKEN);
    const campaign =
      AFFILIATE_SETTINGS.appleBooksCampaign.trim() || readCleanEnvTag(env.VITE_APPLE_BOOKS_CT);
    if (!token) return { rawParam: '', linkTemplate: '' };
    const cleanToken = token.replace(/^[?&]+/, '').replace(/^at=/i, '');
    const params = new URLSearchParams();
    params.set('at', cleanToken);
    if (campaign) {
      params.set('ct', campaign.replace(/^[?&]+/, '').replace(/^ct=/i, '').slice(0, 40));
    }
    return { rawParam: params.toString(), linkTemplate: '' };
  }

  if (
    cleanStore === 'google-play-books' ||
    cleanStore.includes('google play')
  ) {
    const camref =
      AFFILIATE_SETTINGS.googlePlayCamref.trim() || readCleanEnvTag(env.VITE_GOOGLE_PLAY_CAMREF);
    const customParam =
      AFFILIATE_SETTINGS.googlePlayParam.trim().replace(/^[?&]+/, '') ||
      readCleanEnvTag(env.VITE_GOOGLE_PLAY_TAG);
    const linkTemplate = camref
      ? `https://prf.hn/click/camref:${encodeURIComponent(camref)}/destination:{url}`
      : '';
    return {
      rawParam: customParam
        ? customParam.includes('=')
          ? customParam
          : `clickref=${customParam}`
        : '',
      linkTemplate,
    };
  }

  if (cleanStore === 'mangamart') {
    const param =
      AFFILIATE_SETTINGS.mangaMartParam.trim().replace(/^[?&]+/, '') ||
      readCleanEnvTag(env.VITE_MANGAMART_TAG);
    return {
      rawParam: param ? (param.includes('=') ? param : `ref=${param}`) : '',
      linkTemplate: '',
    };
  }

  if (cleanStore === 'casa-del-libro') {
    const envTag = readCleanEnvTag(env.VITE_CASA_DEL_LIBRO_TAG);
    return { rawParam: envTag ? `utm_source=${envTag}` : '', linkTemplate: '' };
  }

  return { rawParam: '', linkTemplate: '' };
}

function appendAffiliateDirective(
  baseUrl: string,
  directive: StoreAffiliateDirective
): { url: string; applied: boolean } {
  const trimmedUrl = (baseUrl || '').trim();
  if (!trimmedUrl) return { url: '', applied: false };

  let parsed: URL | null = null;
  try {
    parsed = new URL(trimmedUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { url: '', applied: false };
    }
  } catch {
    parsed = null;
  }

  // Limpia tags heredados si aún no hay tag real configurado
  if (parsed && parsed.hostname.toLowerCase().includes('amazon.') && parsed.searchParams.has('tag')) {
    const existingTag = parsed.searchParams.get('tag') || '';
    if (existingTag.startsWith('tenkaivault')) {
      parsed.searchParams.delete('tag');
    }
  }

  let workingUrl = parsed ? parsed.toString() : trimmedUrl;
  let applied = false;

  if (directive.rawParam) {
    if (parsed) {
      const extraParams = new URLSearchParams(directive.rawParam);
      extraParams.forEach((value, key) => {
        const cleanKey = key.trim();
        if (cleanKey) {
          parsed!.searchParams.set(cleanKey, value);
          applied = true;
        }
      });
      workingUrl = parsed.toString();
    } else {
      const [beforeHash, hashPart] = workingUrl.split('#');
      const separator = beforeHash.includes('?') ? '&' : '?';
      const joined = `${beforeHash}${separator}${directive.rawParam}`;
      workingUrl = hashPart !== undefined ? `${joined}#${hashPart}` : joined;
      applied = true;
    }
  }

  if (directive.linkTemplate && directive.linkTemplate.includes('{url}')) {
    workingUrl = directive.linkTemplate.replace('{url}', encodeURIComponent(workingUrl));
    applied = true;
  }

  return { url: workingUrl, applied };
}

/**
 * Función auxiliar principal para construir enlaces de afiliado limpios.
 * Toma cualquier URL (directa o de búsqueda), detecta la tienda y añade
 * automáticamente el parámetro o wrapper de afiliado configurado.
 */
export function buildAffiliateUrl(baseUrl: string, store: StoreKey | string): string {
  return applyAffiliateParams(baseUrl, store).url;
}

/**
 * Construye el enlace de búsqueda de respaldo para una tienda y lo pasa por `buildAffiliateUrl`.
 */
export function buildFallbackAffiliateSearchUrl(
  store: StoreKey,
  query: string,
  region?: RegionCode
): string {
  const baseSearchUrl = STORE_FALLBACK_SEARCH[store].buildSearchUrl(query, region);
  return buildAffiliateUrl(baseSearchUrl, store);
}

export interface AffiliateLinkResult {
  url: string;
  isAffiliate: boolean;
}

/**
 * Helper de compatibilidad para Tenkai Vault: delega en `AFFILIATE_SETTINGS` + variables de entorno.
 */
export function applyAffiliateParams(
  rawUrl: string,
  storeId?: string
): AffiliateLinkResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { url: '', isAffiliate: false };
  }

  let effectiveStore = (storeId || '').trim().toLowerCase();
  if (!effectiveStore) {
    try {
      const parsed = new URL(rawUrl.trim());
      effectiveStore = inferStoreIdFromUrl(parsed);
    } catch {
      effectiveStore = '';
    }
  }

  const directive = effectiveStore
    ? resolveDirectiveForStore(effectiveStore)
    : { rawParam: '', linkTemplate: '' };
  const { url, applied } = appendAffiliateDirective(rawUrl, directive);
  return {
    url,
    isAffiliate: applied,
  };
}
