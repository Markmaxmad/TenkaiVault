import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { executeMangaSearch } from './lib/mangaSearchServer.ts';
import { lookupGroundedMangaPrices } from './lib/mangaPricesServer.ts';
import { lookupEcommercePricesByIsbn } from './lib/ecommercePricesServer.ts';
import { verifyMangaCoverWithAi } from './lib/coverVerificationServer.ts';
import {
  getCatalogCoversPayload,
  proxySafeCoverImage,
  resolveVolumeCoverServer,
} from './lib/coverCatalogServer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.post('/api/manga-search', async (req: Request, res: Response) => {
    const rawQuery = typeof req.body?.query === 'string' ? req.body.query : '';
    const rawRegion = typeof req.body?.region === 'string' ? req.body.region.toUpperCase() : 'ES';

    const result = await executeMangaSearch(rawQuery, rawRegion);
    res.status(result.status).json(result.body);
  });

  app.post('/api/manga-prices', async (req: Request, res: Response) => {
    const result = await lookupGroundedMangaPrices({
      seriesId: req.body?.seriesId,
      seriesTitle: req.body?.seriesTitle,
      volume: req.body?.volume,
      editionName: req.body?.editionName,
      editorial: req.body?.editorial,
      isbn: req.body?.isbn,
      region: req.body?.region,
      forceRefresh: req.body?.forceRefresh,
    });
    res.status(result.status).json(result.body);
  });

  app.post('/api/ecommerce-prices', async (req: Request, res: Response) => {
    const result = await lookupEcommercePricesByIsbn({
      isbn: req.body?.isbn,
      seriesId: req.body?.seriesId,
      seriesTitle: req.body?.seriesTitle,
      volume: req.body?.volume,
      editorial: req.body?.editorial,
      region: req.body?.region,
      forceRefresh: req.body?.forceRefresh,
    });
    res.status(result.status).json(result.body);
  });

  app.get('/api/isbn-prices', async (req: Request, res: Response) => {
    const rawVol = typeof req.query?.volume === 'string' ? Number(req.query.volume) : NaN;
    const result = await lookupEcommercePricesByIsbn({
      isbn: typeof req.query?.isbn === 'string' ? req.query.isbn : undefined,
      seriesId: typeof req.query?.seriesId === 'string' ? req.query.seriesId : undefined,
      seriesTitle: typeof req.query?.seriesTitle === 'string' ? req.query.seriesTitle : '',
      volume: Number.isFinite(rawVol) && rawVol >= 0 ? Math.floor(rawVol) : null,
      editorial: typeof req.query?.editorial === 'string' ? req.query.editorial : undefined,
      region: typeof req.query?.region === 'string' ? req.query.region : 'MX',
      forceRefresh: req.query?.refresh === '1' || req.query?.refresh === 'true',
    });
    res.status(result.status).json(result.body);
  });

  app.post('/api/translate-es', async (req: Request, res: Response) => {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!rawText || rawText.length < 3 || rawText.length > 2500) {
      res.status(400).json({ error: 'Texto inválido para traducir.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (apiKey && apiKey !== 'MY_GEMINI_API_KEY') {
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            timeout: 3500,
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });
        const response = await Promise.race([
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Traduce la siguiente sinopsis de manga al español natural y fluido. Devuelve ÚNICAMENTE el texto traducido sin comillas, encabezados ni explicaciones:\n\n${rawText}`,
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('translate_timeout')), 3500)
          ),
        ]);
        const translated = (response.text || '').trim();
        if (translated) {
          res.json({ translatedText: translated, source: 'gemini' });
          return;
        }
      } catch {
        // Continuar con respaldo automático de traducción
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q=${encodeURIComponent(
        rawText.slice(0, 1800)
      )}`;
      const upstream = await fetch(url, { signal: controller.signal });
      if (upstream.ok) {
        const data = (await upstream.json()) as [Array<[string, string]>];
        const joined = Array.isArray(data?.[0])
          ? data[0].map((seg) => seg?.[0] || '').join('').trim()
          : '';
        if (joined) {
          res.json({ translatedText: joined, source: 'translate-api' });
          return;
        }
      }
    } catch {
      // Ignorar fallo de red o timeout
    } finally {
      clearTimeout(timer);
    }

    res.json({ translatedText: rawText, source: 'original' });
  });

  app.post('/api/verify-cover', async (req: Request, res: Response) => {
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '';
    const seriesTitle = typeof req.body?.seriesTitle === 'string' ? req.body.seriesTitle : '';
    const requestedVolume =
      typeof req.body?.requestedVolume === 'number' ? req.body.requestedVolume : null;
    const alternateTitles = Array.isArray(req.body?.alternateTitles)
      ? req.body.alternateTitles
      : [];

    const result = await verifyMangaCoverWithAi({
      imageUrl,
      seriesTitle,
      requestedVolume,
      alternateTitles,
    });
    res.status(result.status).json(result.body);
  });

  app.get('/api/catalog-covers', async (_req: Request, res: Response) => {
    try {
      const payload = await getCatalogCoversPayload();
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.json(payload);
    } catch {
      res.status(502).json({ catalogCovers: {}, malCovers: {} });
    }
  });

  app.get('/api/resolve-cover', async (req: Request, res: Response) => {
    const series = typeof req.query?.series === 'string' ? req.query.series.trim() : '';
    if (!series) {
      res.status(400).json({ error: 'Parámetro series requerido.' });
      return;
    }
    const rawVol = typeof req.query?.vol === 'string' ? Number(req.query.vol) : NaN;
    const volumeNumber = Number.isFinite(rawVol) && rawVol >= 0 ? Math.floor(rawVol) : null;
    const rawAlts = typeof req.query?.alts === 'string' ? req.query.alts : '';
    const alternateTitles = rawAlts
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);

    try {
      const resolved = await resolveVolumeCoverServer({
        seriesTitle: series,
        volumeNumber,
        alternateTitles,
      });
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.json(resolved);
    } catch {
      res.status(502).json({
        coverUrl: '',
        fallbackUrls: [],
        source: 'fallback',
        isExactVolume: false,
        isSeriesFallback: false,
        isbn: null,
        canonicalTitle: null,
        synopsis: null,
      });
    }
  });

  app.get('/api/image-proxy', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query?.url === 'string' ? req.query.url : '';
    const proxied = await proxySafeCoverImage(rawUrl);
    if (proxied.status !== 200 || !proxied.buffer) {
      res.status(proxied.status).send(proxied.error || 'Image unavailable');
      return;
    }
    res.setHeader('Content-Type', proxied.contentType || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(proxied.buffer);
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
