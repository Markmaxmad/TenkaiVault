/**
 * Utilidad transparente y opcional de enlaces de afiliado.
 * Solo añade parámetros de afiliado si existen variables de entorno reales (ej. VITE_AMAZON_TAG).
 * Si no existen, limpia etiquetas de marcador previas o deja intacta la URL original.
 */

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

function getAffiliateConfigForStore(
  storeId: string
): { paramName: string; tagValue: string } | null {
  const env = import.meta.env as Record<string, unknown>;

  if (storeId === 'amazon-es') {
    const tag =
      readCleanEnvTag(env.VITE_AMAZON_ES_TAG) || readCleanEnvTag(env.VITE_AMAZON_TAG);
    return tag ? { paramName: 'tag', tagValue: tag } : null;
  }

  if (storeId === 'amazon-mx') {
    const tag =
      readCleanEnvTag(env.VITE_AMAZON_MX_TAG) || readCleanEnvTag(env.VITE_AMAZON_TAG);
    return tag ? { paramName: 'tag', tagValue: tag } : null;
  }

  if (storeId === 'amazon-global' || storeId === 'kindle') {
    const tag =
      readCleanEnvTag(env.VITE_AMAZON_GLOBAL_TAG) || readCleanEnvTag(env.VITE_AMAZON_TAG);
    return tag ? { paramName: 'tag', tagValue: tag } : null;
  }

  if (storeId === 'buscalibre' || storeId === 'buscalibre-mx') {
    const tag = readCleanEnvTag(env.VITE_BUSCALIBRE_TAG);
    return tag ? { paramName: 'a_aid', tagValue: tag } : null;
  }

  if (storeId === 'casa-del-libro') {
    const tag = readCleanEnvTag(env.VITE_CASA_DEL_LIBRO_TAG);
    return tag ? { paramName: 'utm_source', tagValue: tag } : null;
  }

  if (storeId === 'kobo') {
    const tag = readCleanEnvTag(env.VITE_KOBO_TAG);
    return tag ? { paramName: 'affiliate', tagValue: tag } : null;
  }

  return null;
}

function inferStoreIdFromUrl(parsed: URL): string {
  const host = parsed.hostname.toLowerCase();
  if (host.includes('amazon.es')) return 'amazon-es';
  if (host.includes('amazon.com.mx')) return 'amazon-mx';
  if (host.includes('amazon.')) return 'amazon-global';
  if (host.includes('buscalibre.com.mx')) return 'buscalibre-mx';
  if (host.includes('buscalibre.')) return 'buscalibre';
  if (host.includes('casadellibro.')) return 'casa-del-libro';
  if (host.includes('kobo.')) return 'kobo';
  return '';
}

export interface AffiliateLinkResult {
  url: string;
  isAffiliate: boolean;
}

/**
 * Añade parámetros de afiliado únicamente cuando existe variable de entorno configurada.
 * También valida el esquema HTTP/HTTPS para bloquear URLs no seguras.
 */
export function applyAffiliateParams(
  rawUrl: string,
  storeId?: string
): AffiliateLinkResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { url: '', isAffiliate: false };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { url: '', isAffiliate: false };
    }
  } catch {
    return { url: rawUrl, isAffiliate: false };
  }

  const effectiveStoreId = (storeId || inferStoreIdFromUrl(parsed)).toLowerCase();
  const isAmazonHost = parsed.hostname.toLowerCase().includes('amazon.');

  // Si un catálogo antiguo incluía un tag estático pero NO hay variable de entorno configurada,
  // lo eliminamos para no emitir tags falsos ni afirmar que hay enlaces de afiliado.
  if (isAmazonHost && parsed.searchParams.has('tag')) {
    const existingTag = parsed.searchParams.get('tag') || '';
    if (existingTag.startsWith('tenkaivault')) {
      parsed.searchParams.delete('tag');
    }
  }

  const cfg = effectiveStoreId ? getAffiliateConfigForStore(effectiveStoreId) : null;
  if (!cfg) {
    return {
      url: parsed.toString(),
      isAffiliate: false,
    };
  }

  parsed.searchParams.set(cfg.paramName, cfg.tagValue);
  return {
    url: parsed.toString(),
    isAffiliate: true,
  };
}
