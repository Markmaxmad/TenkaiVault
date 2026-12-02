import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Request, Response } from 'express';
import { executeMangaSearch } from './lib/mangaSearchServer';
import { verifyMangaCoverWithAi } from './lib/coverVerificationServer';
import {
  getCatalogCoversPayload,
  proxySafeCoverImage,
  resolveVolumeCoverServer,
} from './lib/coverCatalogServer';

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
