import { verifyMangaCoverWithAi } from '../lib/coverVerificationServer';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : '';
  const seriesTitle = typeof req.body?.seriesTitle === 'string' ? req.body.seriesTitle : '';
  const requestedVolume =
    typeof req.body?.requestedVolume === 'number' ? req.body.requestedVolume : null;
  const alternateTitles = Array.isArray(req.body?.alternateTitles) ? req.body.alternateTitles : [];

  const result = await verifyMangaCoverWithAi({
    imageUrl,
    seriesTitle,
    requestedVolume,
    alternateTitles,
  });
  return res.status(result.status).json(result.body);
}
