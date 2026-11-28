import { executeMangaSearch } from '../lib/mangaSearchServer';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const rawQuery = typeof req.body?.query === 'string' ? req.body.query : '';
  const rawRegion = typeof req.body?.region === 'string' ? req.body.region.toUpperCase() : 'ES';

  const result = await executeMangaSearch(rawQuery, rawRegion);
  return res.status(result.status).json(result.body);
}
