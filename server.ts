import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import type { Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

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
    stores: 'Buscalibre, Amazon Global, Mercado Libre, Ivrea Argentina / Panini Colombia',
  },
};

const SYSTEM_PROMPT = `Eres el asistente experto de Tenkai Vault en manga de Deportes (Spokon) y Shonen para lectores hispanohablantes.
Responde SIEMPRE en español claro, directo y bien estructurado en secciones cortas usando texto limpio (sin HTML).
Para cada consulta o recomendación de manga incluye:
1. Título, autor y sinopsis breve (2-3 líneas).
2. Editoriales oficiales que lo publican en español (Planeta Cómic, Norma Editorial, Ivrea o Panini Manga) y cantidad aproximada de tomos publicados.
3. Precio estimado actualizado para la región solicitada y las tiendas confiables donde conseguirlo.`;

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

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.post('/api/manga-search', async (req: Request, res: Response) => {
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const rawRegion = typeof req.body?.region === 'string' ? req.body.region.toUpperCase() : 'ES';

    if (!rawQuery || rawQuery.length < 2 || rawQuery.length > 240) {
      res.status(400).json({
        error: 'Escribe una búsqueda válida de entre 2 y 240 caracteres.',
      });
      return;
    }

    const regionInfo = REGION_CONTEXT[rawRegion] ?? REGION_CONTEXT.ES;
    const apiKey = process.env.GEMINI_API_KEY?.trim();

    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        demoFallback: true,
        error: 'GEMINI_API_KEY no configurada en el servidor.',
      });
      return;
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

      const prompt = `Consulta del usuario: "${rawQuery}"
Región del usuario: ${regionInfo.label} (Moneda: ${regionInfo.currency}).
Tiendas principales de referencia en esta región: ${regionInfo.stores}.
Usa Google Search para verificar editoriales en español, cantidad de tomos actualizados y precios reales estimados en ${regionInfo.currency}.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYSTEM_PROMPT,
          tools: [{ googleSearch: {} }],
        },
      });

      const rawChunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];

      const sources: { title: string; url: string }[] = [];
      const seenUrls = new Set<string>();

      for (const chunk of rawChunks) {
        const uri = sanitizeUrl(chunk?.web?.uri);
        if (!uri || seenUrls.has(uri)) continue;
        seenUrls.add(uri);
        sources.push({
          title:
            typeof chunk?.web?.title === 'string' && chunk.web.title.trim()
              ? chunk.web.title.trim()
              : new URL(uri).hostname,
          url: uri,
        });
      }

      res.json({
        answer: response.text ?? 'No se encontró información detallada para esta búsqueda.',
        sources: sources.slice(0, 6),
        region: rawRegion,
        poweredBy: 'Google Search Grounding',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error al consultar Google Gemini';
      res.status(502).json({
        demoFallback: true,
        error: message,
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tenkai Vault server running on http://0.0.0.0:${PORT}`);
  });
}

createServer();
