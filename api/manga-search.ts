import { GoogleGenAI } from '@google/genai';

const REGION_CONTEXT: Record<string, { label: string; currency: string; stores: string }> = {
  ES: {
    label: 'España',
    currency: 'EUR (€)',
    stores: 'Amazon ES, Casa del Libro, Norma Comics, Fnac España',
  },
  MX: {
    label: 'México',
    currency: 'MXN ($ pesos mexicanos)',
    stores: 'Amazon México, Panini México, Mercado Libre MX, Buscalibre MX',
  },
  LATAM: {
    label: 'Latinoamérica',
    currency: 'USD ($ dólares estadounidenses)',
    stores: 'Buscalibre, Amazon Global, Mercado Libre, Ivrea / Panini',
  },
};

function sanitizeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
  const rawRegion = typeof req.body?.region === 'string' ? req.body.region.toUpperCase() : 'ES';

  if (!rawQuery || rawQuery.length < 2 || rawQuery.length > 240) {
    return res.status(400).json({
      error: 'Escribe una búsqueda válida de entre 2 y 240 caracteres.',
    });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return res.status(503).json({
      demoFallback: true,
      error: 'GEMINI_API_KEY no configurada en Vercel.',
    });
  }

  const regionInfo = REGION_CONTEXT[rawRegion] ?? REGION_CONTEXT.ES;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Consulta del usuario: "${rawQuery}"
Región del usuario: ${regionInfo.label} (Moneda: ${regionInfo.currency}).
Tiendas principales de referencia: ${regionInfo.stores}.
Usa Google Search para verificar editoriales en español, cantidad de tomos actualizados y precios reales estimados en ${regionInfo.currency}.`,
      config: {
        systemInstruction:
          'Eres el asistente experto de Tenkai Vault en manga de Deportes (Spokon) y Shonen para hispanohablantes. Responde en español con: 1) Título, autor y sinopsis breve; 2) Editoriales en español y cantidad de tomos; 3) Precios estimados actualizados para la región y tiendas confiables.',
        tools: [{ googleSearch: {} }],
      },
    });

    const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const sources: { title: string; url: string }[] = [];
    const seen = new Set<string>();

    for (const chunk of rawChunks) {
      const uri = sanitizeUrl(chunk?.web?.uri);
      if (!uri || seen.has(uri)) continue;
      seen.add(uri);
      sources.push({
        title:
          typeof chunk?.web?.title === 'string' && chunk.web.title.trim()
            ? chunk.web.title.trim()
            : new URL(uri).hostname,
        url: uri,
      });
    }

    return res.status(200).json({
      answer: response.text ?? 'No se encontró información detallada.',
      sources: sources.slice(0, 6),
      region: rawRegion,
      poweredBy: 'Google Search Grounding',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error al consultar Gemini';
    return res.status(502).json({
      demoFallback: true,
      error: message,
    });
  }
}
