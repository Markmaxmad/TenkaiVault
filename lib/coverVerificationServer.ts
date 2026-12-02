import { GoogleGenAI, Type } from '@google/genai';

export type CoverAiVerdict = 'exact_volume' | 'series_cover' | 'random_or_invalid';

export interface CoverVerificationResponse {
  analyzedByAi: boolean;
  isGenuineMangaCover: boolean;
  matchesSeries: boolean;
  matchesRequestedVolume: boolean;
  detectedVolumeNumber: number | null;
  verdict: CoverAiVerdict;
  confidence: number;
  reason: string;
  error?: string;
}

interface CachedVerification {
  result: CoverVerificationResponse;
  expiresAt: number;
}

const VERIFICATION_CACHE = new Map<string, CachedVerification>();
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MIN_IMAGE_BYTES = 1200;

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(lower)) {
    return true;
  }
  return false;
}

export function sanitizeCoverImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (isPrivateOrLocalHostname(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

const VERIFICATION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    isGenuineMangaCover: {
      type: Type.BOOLEAN,
      description:
        'true solo si la imagen es una portada real y oficial de un tomo o serie de manga (no una foto aleatoria, icono genérico, página en blanco, meme, captura sin texto editorial o libro sin relación).',
    },
    matchesSeries: {
      type: Type.BOOLEAN,
      description:
        'true si la ilustración, el título o los personajes corresponden claramente a la serie de manga solicitada.',
    },
    detectedVolumeNumber: {
      type: Type.INTEGER,
      nullable: true,
      description:
        'Número de tomo impreso/visible en la portada (ej. 1, 0, 15), o null si no es legible o es una imagen general de serie.',
    },
    matchesRequestedVolume: {
      type: Type.BOOLEAN,
      description:
        'true si se pidió un tomo específico y la portada corresponde a ese tomo (o no muestra un número contradictorio distinto). false si claramente muestra otro número de tomo distinto al pedido.',
    },
    verdict: {
      type: Type.STRING,
      description:
        'exact_volume si es portada real de la serie y corresponde al tomo pedido; series_cover si es portada real de la serie (p. ej. tomo 1 o arte general) pero de un tomo distinto al solicitado; random_or_invalid si es una imagen ajena, aleatoria, rota o placeholder.',
    },
    confidence: {
      type: Type.NUMBER,
      description: 'Confianza entre 0 y 1.',
    },
    reason: {
      type: Type.STRING,
      description: 'Breve explicación en español de 1 frase.',
    },
  },
  required: [
    'isGenuineMangaCover',
    'matchesSeries',
    'matchesRequestedVolume',
    'verdict',
    'confidence',
    'reason',
  ],
};

function writeCache(key: string, result: CoverVerificationResponse): void {
  if (VERIFICATION_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = VERIFICATION_CACHE.keys().next().value;
    if (oldestKey) VERIFICATION_CACHE.delete(oldestKey);
  }
  VERIFICATION_CACHE.set(key, {
    result,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

async function fetchImageAsBase64(
  imageUrl: string
): Promise<{ ok: true; mimeType: string; data: string } | { ok: false; reason: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);

  try {
    const res = await fetch(imageUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
      },
    });
    if (!res.ok) {
      return { ok: false, reason: `HTTP ${res.status} al descargar la portada.` };
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const mimeType = contentType.split(';')[0].trim();
    if (!mimeType.startsWith('image/') || mimeType.includes('svg')) {
      return { ok: false, reason: 'El recurso devuelto no es una imagen raster válida.' };
    }

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength < MIN_IMAGE_BYTES) {
      return { ok: false, reason: 'Imagen demasiado pequeña o vacía (placeholder).' };
    }
    if (arrayBuf.byteLength > MAX_IMAGE_BYTES) {
      return { ok: false, reason: 'La imagen excede el tamaño máximo permitido.' };
    }

    return {
      ok: true,
      mimeType,
      data: Buffer.from(arrayBuf).toString('base64'),
    };
  } catch {
    return { ok: false, reason: 'No se pudo descargar la imagen para analizarla.' };
  } finally {
    clearTimeout(timer);
  }
}

export async function verifyMangaCoverWithAi(params: {
  imageUrl: string;
  seriesTitle: string;
  requestedVolume: number | null;
  alternateTitles?: string[];
}): Promise<{ status: number; body: CoverVerificationResponse }> {
  const safeUrl = sanitizeCoverImageUrl(params.imageUrl);
  const seriesTitle = (params.seriesTitle || '').trim().slice(0, 160);
  const requestedVolume =
    typeof params.requestedVolume === 'number' &&
    Number.isFinite(params.requestedVolume) &&
    params.requestedVolume >= 0
      ? Math.floor(params.requestedVolume)
      : null;
  const alternateTitles = Array.isArray(params.alternateTitles)
    ? params.alternateTitles
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim().slice(0, 120))
        .slice(0, 5)
    : [];

  if (!safeUrl || !seriesTitle) {
    return {
      status: 400,
      body: {
        analyzedByAi: false,
        isGenuineMangaCover: false,
        matchesSeries: false,
        matchesRequestedVolume: false,
        detectedVolumeNumber: null,
        verdict: 'random_or_invalid',
        confidence: 0,
        reason: 'URL de imagen o título de manga no válido.',
        error: 'Parámetros inválidos para verificar portada.',
      },
    };
  }

  const cacheKey = `${safeUrl}::${seriesTitle.toLowerCase()}::${
    requestedVolume !== null ? requestedVolume : 'serie'
  }`;
  const cached = VERIFICATION_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { status: 200, body: cached.result };
  }

  const imageResult = await fetchImageAsBase64(safeUrl);
  if (imageResult.ok === false) {
    const invalidResult: CoverVerificationResponse = {
      analyzedByAi: true,
      isGenuineMangaCover: false,
      matchesSeries: false,
      matchesRequestedVolume: false,
      detectedVolumeNumber: null,
      verdict: 'random_or_invalid',
      confidence: 0.95,
      reason: imageResult.reason,
    };
    writeCache(cacheKey, invalidResult);
    return { status: 200, body: invalidResult };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return {
      status: 200,
      body: {
        analyzedByAi: false,
        isGenuineMangaCover: true,
        matchesSeries: true,
        matchesRequestedVolume: true,
        detectedVolumeNumber: null,
        verdict: 'exact_volume',
        confidence: 0.5,
        reason: 'Verificación visual de IA omitida porque falta GEMINI_API_KEY en el servidor.',
      },
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const aliasText =
      alternateTitles.length > 0 ? ` (títulos alternativos: ${alternateTitles.join(', ')})` : '';
    const volExpectation =
      requestedVolume !== null
        ? `Tomo solicitado: #${requestedVolume}`
        : 'Tomo solicitado: portada principal o volumen 1 de la serie';

    const promptText = `Analiza esta imagen candidata a portada de manga.
Serie esperada: "${seriesTitle}"${aliasText}
${volExpectation}

Criterios estrictos:
1. Marca isGenuineMangaCover=false y verdict="random_or_invalid" si es una imagen aleatoria, un aviso "Image Not Available", un código de barras, un libro de texto o novela ajena, una foto cualquiera o arte que no pertenece a esta obra.
2. Verifica si la obra pertenece realmente a "${seriesTitle}" (matchesSeries).
3. Si en la portada se lee claramente un número de volumen (ej. "1", "0", "15") distinto de ${
      requestedVolume !== null ? requestedVolume : 1
    }, marca matchesRequestedVolume=false y verdict="series_cover" (si sigue siendo portada genuina de la misma serie).
4. Si pertenece claramente a la serie y coincide con el tomo solicitado (o no contradice el tomo pedido en ediciones sin número frontal), marca verdict="exact_volume".`;

    let response;
    try {
      response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: imageResult.mimeType,
                data: imageResult.data,
              },
            },
            { text: promptText },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: VERIFICATION_SCHEMA,
        },
      });
    } catch {
      response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: imageResult.mimeType,
                data: imageResult.data,
              },
            },
            { text: promptText },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: VERIFICATION_SCHEMA,
        },
      });
    }

    const rawText = (response.text || '').trim();
    const parsed = JSON.parse(rawText) as {
      isGenuineMangaCover?: boolean;
      matchesSeries?: boolean;
      detectedVolumeNumber?: number | null;
      matchesRequestedVolume?: boolean;
      verdict?: string;
      confidence?: number;
      reason?: string;
    };

    const isGenuine = Boolean(parsed.isGenuineMangaCover);
    const matchesSeries = Boolean(parsed.matchesSeries);
    const detectedVol =
      typeof parsed.detectedVolumeNumber === 'number' &&
      Number.isFinite(parsed.detectedVolumeNumber)
        ? Math.floor(parsed.detectedVolumeNumber)
        : null;

    let matchesVol = Boolean(parsed.matchesRequestedVolume);
    if (
      requestedVolume !== null &&
      detectedVol !== null &&
      detectedVol !== requestedVolume
    ) {
      matchesVol = false;
    }

    let verdict: CoverAiVerdict = 'random_or_invalid';
    if (isGenuine && matchesSeries) {
      if (parsed.verdict === 'series_cover' || (requestedVolume !== null && !matchesVol)) {
        verdict = 'series_cover';
      } else {
        verdict = 'exact_volume';
      }
    }

    const result: CoverVerificationResponse = {
      analyzedByAi: true,
      isGenuineMangaCover: isGenuine,
      matchesSeries,
      matchesRequestedVolume: verdict === 'exact_volume',
      detectedVolumeNumber: detectedVol,
      verdict,
      confidence:
        typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
          ? Math.max(0, Math.min(1, parsed.confidence))
          : 0.85,
      reason:
        typeof parsed.reason === 'string' && parsed.reason.trim()
          ? parsed.reason.trim()
          : verdict === 'exact_volume'
            ? 'Portada original verificada por el sistema.'
            : verdict === 'series_cover'
              ? 'Corresponde a la serie solicitada, aunque no al tomo específico.'
              : 'La imagen no corresponde a una portada válida de este manga.',
    };

    writeCache(cacheKey, result);
    return { status: 200, body: result };
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : '';
    const isQuota = rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED');
    return {
      status: 200,
      body: {
        analyzedByAi: false,
        isGenuineMangaCover: true,
        matchesSeries: true,
        matchesRequestedVolume: true,
        detectedVolumeNumber: null,
        verdict: 'exact_volume',
        confidence: 0.4,
        reason: isQuota
          ? 'Cuota de verificación visual temporalmente saturada.'
          : 'Verificación visual no disponible temporalmente.',
        error: isQuota ? 'Quota exceeded' : 'AI cover verification failed',
      },
    };
  }
}
