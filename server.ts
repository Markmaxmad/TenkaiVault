import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Request, Response } from 'express';
import { executeMangaSearch } from './lib/mangaSearchServer';
import { verifyMangaCoverWithAi } from './lib/coverVerificationServer';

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
