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
  amazonTag: '',
  buscalibreParam: '',
  mercadoLibreParam: '',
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
  if (host.includes('kobo.')) return 'kobo';
  return '';
}

function resolveRawParamForStore(storeOrId: string): string {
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
      return centralTag.includes('=') ? centralTag : `tag=${centralTag}`;
    }

    const envTag =
      (cleanStore === 'amazon-es' && readCleanEnvTag(env.VITE_AMAZON_ES_TAG)) ||
      (cleanStore === 'amazon-mx' && readCleanEnvTag(env.VITE_AMAZON_MX_TAG)) ||
      ((cleanStore === 'amazon-global' || cleanStore === 'kindle') &&
        readCleanEnvTag(env.VITE_AMAZON_GLOBAL_TAG)) ||
      readCleanEnvTag(env.VITE_AMAZON_TAG) ||
      '';
    return envTag ? `tag=${envTag}` : '';
  }

  if (
    cleanStore === 'buscalibre' ||
    cleanStore === 'buscalibre-mx' ||
    cleanStore.includes('buscalibre')
  ) {
    const centralParam = AFFILIATE_SETTINGS.buscalibreParam.trim().replace(/^[?&]+/, '');
    if (centralParam) {
      return centralParam.includes('=') ? centralParam : `a_aid=${centralParam}`;
    }
    const envTag = readCleanEnvTag(env.VITE_BUSCALIBRE_TAG);
    return envTag ? `a_aid=${envTag}` : '';
  }

  if (
    cleanStore === 'mercadolibre' ||
    cleanStore === 'mercado-libre' ||
    cleanStore.includes('mercado')
  ) {
    const centralParam = AFFILIATE_SETTINGS.mercadoLibreParam.trim().replace(/^[?&]+/, '');
    if (centralParam) {
      return centralParam.includes('=') ? centralParam : `ref=${centralParam}`;
    }
    const envTag = readCleanEnvTag(env.VITE_MERCADOLIBRE_TAG);
    return envTag ? `ref=${envTag}` : '';
  }

  if (cleanStore === 'casa-del-libro') {
    const envTag = readCleanEnvTag(env.VITE_CASA_DEL_LIBRO_TAG);
    return envTag ? `utm_source=${envTag}` : '';
  }

  if (cleanStore === 'kobo') {
    const envTag = readCleanEnvTag(env.VITE_KOBO_TAG);
    return envTag ? `affiliate=${envTag}` : '';
  }

  return '';
}

function appendAffiliateRawParam(baseUrl: string, rawParam: string): { url: string; applied: boolean } {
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

  if (!rawParam) {
    return {
      url: parsed ? parsed.toString() : trimmedUrl,
      applied: false,
    };
  }

  if (parsed) {
    const extraParams = new URLSearchParams(rawParam);
    let applied = false;
    extraParams.forEach((value, key) => {
      const cleanKey = key.trim();
      if (cleanKey) {
        parsed!.searchParams.set(cleanKey, value);
        applied = true;
      }
    });
    if (applied) {
      return { url: parsed.toString(), applied: true };
    }
  }

  const [beforeHash, hashPart] = trimmedUrl.split('#');
  const separator = beforeHash.includes('?') ? '&' : '?';
  const joined = `${beforeHash}${separator}${rawParam}`;
  return {
    url: hashPart !== undefined ? `${joined}#${hashPart}` : joined,
    applied: true,
  };
}

/**
 * Función auxiliar principal para construir enlaces de afiliado limpios.
 * Toma cualquier URL (directa o de búsqueda), detecta si ya tiene `?` o no,
 * y añade automáticamente el parámetro de afiliado de `AFFILIATE_SETTINGS`.
 */
export function buildAffiliateUrl(baseUrl: string, store: StoreKey | string): string {
  const trimmedUrl = (baseUrl || '').trim();
  if (!trimmedUrl) return '';

  let effectiveStore = (store || '').trim().toLowerCase();
  if (!effectiveStore) {
    try {
      effectiveStore = inferStoreIdFromUrl(new URL(trimmedUrl));
    } catch {
      effectiveStore = '';
    }
  }

  const rawParam = resolveRawParamForStore(effectiveStore);
  return appendAffiliateRawParam(trimmedUrl, rawParam).url;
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

  const rawParam = effectiveStore ? resolveRawParamForStore(effectiveStore) : '';
  const { url, applied } = appendAffiliateRawParam(rawUrl, rawParam);
  return {
    url,
    isAffiliate: applied,
  };
}
