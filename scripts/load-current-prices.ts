import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { MANGA_CATALOG, CatalogMangaItem } from '../src/data/mangaCatalog';
import { resolveCanonicalCatalogSeriesId } from '../src/data/editorialBaselinePrices';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export interface CompactVerifiedOffer {
  /** canonical series_id (e.g. 'one-piece' or 'catalog-7') */
  s: string;
  /** catalog numeric id (e.g. 1) */
  cid: number;
  /** volume number (1..N) or null for box set / pack */
  v: number | null;
  /** store_id ('mangamart' | 'apple-books' | 'google-play-books' | 'amazon-global') */
  st: string;
  /** medium: 'p' (physical) | 'd' (digital) */
  m: 'p' | 'd';
  /** region: 'LATAM' */
  r: 'LATAM';
  /** current price */
  p: number;
  /** previous/list price if discounted */
  pp: number | null;
  /** currency */
  c: 'USD';
  /** in stock */
  ok: boolean;
  /** verified product URL */
  u: string;
  /** verified timestamp ISO */
  at: string;
}

interface SeriesMatchSpec {
  item: CatalogMangaItem;
  canonicalId: string;
  cleanTitle: string;
  prefixes: string[];
  excludedTerms: string[];
  searchQueries: string[];
}

const CUSTOM_PREFIXES: Record<number, string[]> = {
  1: ['one piece'],
  2: ['jujutsu kaisen'],
  3: ['demon slayer kimetsu no yaiba', 'kimetsu no yaiba'],
  4: ['my hero academia'],
  5: ['tokyo revengers'],
  6: ['chainsaw man'],
  7: ['dandadan'],
  8: ['spy x family'],
  9: ['frieren beyond journey s end', 'frieren'],
  10: ['sakamoto days'],
  11: ['attack on titan'],
  12: ['hunter x hunter'],
  13: ['kaiju no 8'],
  14: ['black clover'],
  15: ['bleach'],
  16: ['naruto'],
  17: ['dragon ball super'],
  18: ['dr stone'],
  19: ['kagurabachi'],
  20: ['daemons of the shadow realm', 'yomi no tsugai'],
  21: ['blue lock'],
  22: ['haikyu'],
  23: ['slam dunk'],
  24: ['aoashi', 'ao ashi'],
  25: ['hajime no ippo'],
  26: ['captain tsubasa'],
  27: ['major 2nd', 'major'],
  28: ['the prince of tennis', 'prince of tennis'],
  29: ['ace of the diamond', 'ace of diamond', 'daiya no ace'],
  30: ['kuroko s basketball', 'kurokos basketball'],
  31: ['yowamushi pedal'],
  32: ['eyeshield 21'],
  33: ['ahiru no sora'],
  34: ['medalist'],
  35: ['oblivion battery', 'bokyaku battery'],
  36: ['blue box'],
  37: ['the fragrant flower blooms with dignity', 'fragrant flower blooms with dignity'],
  38: ['kaguya sama love is war', 'kaguya sama'],
  39: ['the quintessential quintuplets', 'quintessential quintuplets'],
  40: ['komi can t communicate'],
  41: ['my dress up darling'],
  42: ['rent a girlfriend'],
  43: ['horimiya'],
  44: ['wotakoi love is hard for otaku', 'wotakoi'],
  45: ['kimi ni todoke from me to you', 'kimi ni todoke'],
  46: ['the dangers in my heart'],
  47: ['don t toy with me miss nagatoro', 'miss nagatoro'],
  48: ['teasing master takagi san'],
  49: ['my love story with yamada kun at lv999'],
  50: ['fly me to the moon', 'tonikawa'],
  51: ['berserk'],
  52: ['vinland saga'],
  53: ['vagabond'],
  54: ['monster the perfect edition', 'monster'],
  55: ['kingdom'],
  56: ['tokyo ghoul'],
  57: ['goodnight punpun', 'oyasumi punpun'],
  58: ['20th century boys the perfect edition', '20th century boys'],
  59: ['dorohedoro'],
  60: ['golden kamuy'],
  61: ['witch hat atelier'],
  62: ['pluto urasawa x tezuka', 'pluto'],
  63: ['hellsing'],
  64: ['gantz'],
  65: ['blame'],
  66: ['jojo s bizarre adventure part 1 phantom blood', 'jojos bizarre adventure part 1'],
  67: ['jojo s bizarre adventure part 2 battle tendency', 'jojos bizarre adventure part 2'],
  68: ['jojo s bizarre adventure part 3 stardust crusaders', 'jojos bizarre adventure part 3'],
  69: ['jojo s bizarre adventure part 4 diamond is unbreakable', 'jojos bizarre adventure part 4'],
  70: ['jojo s bizarre adventure part 5 golden wind', 'jojos bizarre adventure part 5'],
  71: ['jojo s bizarre adventure part 6 stone ocean', 'jojos bizarre adventure part 6'],
  72: ['dragon ball'],
  73: ['dragon ball z'],
  74: ['death note'],
  75: ['fullmetal alchemist'],
  76: ['yuyu hakusho', 'yu yu hakusho'],
  77: ['saint seiya knights of the zodiac', 'knights of the zodiac', 'saint seiya'],
  78: ['mashle magic and muscles', 'mashle'],
  79: ['undead unluck'],
  80: ['noragami stray god', 'noragami'],
  81: ['toilet bound hanako kun', 'jibaku shounen hanako kun'],
  82: ['gachiakuta'],
  83: ['tougen anki'],
  84: ['my hero academia vigilantes'],
  85: ['jujutsu kaisen modulo'],
  86: ['baki'],
  87: ['jojo s bizarre adventure part 7 steel ball run', 'steel ball run'],
  88: ['jojo s bizarre adventure part 8 jojolion', 'jojolion'],
  89: ['jojo s bizarre adventure part 9 the jojolands', 'the jojolands', 'jojolands'],
  90: ['oshi no ko'],
  91: ['akira'],
  92: ['one punch man'],
  93: ['kengan ashura'],
  94: ['record of ragnarok', 'shuumatsu no valkyrie'],
  95: ['the apothecary diaries', 'los diarios de la boticaria'],
  96: ['solo leveling'],
  97: ['pretty guardian sailor moon', 'sailor moon'],
};

const CUSTOM_EXCLUDES: Record<number, string[]> = {
  1: ['heroines', 'ace s story', 'sanji', 'pirate recipes', 'color walk', 'vivid', 'party', 'academy', 'wanted', 'strong world'],
  2: ['modulo', 'summer of ashes', 'thorny road', 'official character', 'official fanbook', 'key animation'],
  3: ['stories of water and flame', 'kimetsu academy', 'flower of happiness', 'one winged', 'signs from the wind', 'coloring book', 'corps records'],
  4: ['vigilantes', 'team up missions', 'school briefs', 'ultra analysis', 'smash'],
  5: ['keisuke baji', 'letter from keisuke', 'character guide', 'character book'],
  6: ['buddy stories', '17 21', '22 26'],
  11: ['before the fall', 'no regrets', 'junior high', 'lost girls', 'harsh mistress', 'coloring book', 'definitive hardcover', 'novel'],
  13: ['relax', 'b side'],
  16: ['shippuden', 'boruto', 'sasuke s story', 'kakashi s story', 'itachi s story', 'shikamaru', 'sakura s story', 'konoha', 'chibi', 'rock lee', 'mirai'],
  18: ['reboot'],
  21: ['episode nagi', 'egoist bible', 'character book'],
  22: ['los ases', 'light novel', 'let s haikyu'],
  38: ['official fan book', 'seven mysteries'],
  40: ['official fanbook'],
  41: ['cosplay'],
  51: ['of gluttony', 'god sovereign', 'flame dragon knight', 'official guidebook', 'with darkness'],
  56: ['re', 'days', 'void', 'past', 'zakki', 'quest', 'jack'],
  61: ['kitchen'],
  72: ['dragon ball super', 'dragon ball z', 'sd', 'that time i got reincarnated as yamcha', 'visual history'],
  73: ['dragon ball super'],
  74: ['short stories', 'another note', 'l change the world', 'how to read', 'all in one'],
  75: ['novels', 'the ties that bind', 'under the faraway sky', 'valley of white petals', 'abducted alchemist'],
  77: ['dark wing', 'saintia sho', 'lost canvas', 'episode g', 'rerise', 'next dimension', 'time odyssey'],
  81: ['after school'],
  91: ['failing in love', 'club', '35th anniversary', 'box set'],
  92: ['hero encyclopedia'],
  95: ['xiaolan', 'maomao', 'light novel'],
  96: ['ragnarok', 'novel', 'arise'],
  97: ['codename sailor v', 'short stories'],
};

const GLOBAL_NON_MANGA_EXCLUDES = [
  'box set',
  'bundle',
  'complete series',
  'art book',
  'artbook',
  'character guide',
  'coloring book',
  'cookbook',
  'light novel',
  'novel',
  'sticker',
  'poster',
  'figurine',
  'plush',
  'keychain',
  'hoodie',
  't shirt',
  'summary',
  'study guide',
  'trivia',
  'quiz',
  'notebook',
  'journal',
  'calendario',
  'calendar',
];

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normText(raw: string): string {
  return (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘`']/g, "'")
    .replace(/×/g, 'x')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildSeriesSpecs(): SeriesMatchSpec[] {
  return MANGA_CATALOG.map((item) => {
    const cleanTitle = item.title.replace(/\s*\([^)]*\)/g, '').trim();
    const paren = item.title.match(/\(([^)]+)\)/)?.[1]?.trim() || '';
    const rawPrefixes = [
      ...(CUSTOM_PREFIXES[item.id] || []),
      normText(cleanTitle),
      paren ? normText(paren) : '',
    ].filter((p) => p.length >= 2);
    const prefixes = Array.from(new Set(rawPrefixes)).sort((a, b) => b.length - a.length);

    const searchQueries = Array.from(
      new Set(
        [
          ...(CUSTOM_PREFIXES[item.id]?.slice(0, 1) || []),
          cleanTitle,
          paren,
        ].filter(Boolean)
      )
    );

    return {
      item,
      canonicalId: resolveCanonicalCatalogSeriesId(item.id),
      cleanTitle,
      prefixes,
      excludedTerms: CUSTOM_EXCLUDES[item.id] || [],
      searchQueries,
    };
  });
}

function extractVolumeNumber(rawTitle: string): number | null {
  const lower = rawTitle.toLowerCase();
  if (/\b(?:3-in-1|2-in-1|omnibus|colossal|box set|vols?\.?\s*\d+\s*[-–]\s*\d+)\b/i.test(lower)) {
    return null;
  }

  const volMatch =
    lower.match(/\b(?:vol\.?|volume|tomo|gn\s*vol\.?|t\.?|part\s*\d+\s*vol\.?)\s*0*(\d{1,3})\b/i) ||
    lower.match(/(?:,\s*|\s+)#?0*(\d{1,3})\s*(?:\(|$)/);
  if (!volMatch) return null;
  const num = Number(volMatch[1]);
  return Number.isInteger(num) && num >= 1 && num <= 200 ? num : null;
}

function extractVolumeOrEditionOne(
  rawTitle: string
): { vol: number; priority: number } | null {
  const exact = extractVolumeNumber(rawTitle);
  if (exact !== null) {
    const isSpecialEdition = /\b(?:deluxe|hardcover|collector|perfect|black edition|fullmetal edition|master edition)\b/i.test(
      rawTitle
    );
    return { vol: exact, priority: isSpecialEdition ? 1 : 0 };
  }
  const lower = rawTitle.toLowerCase();
  const omniMatch = lower.match(
    /\b(?:omnibus|3-in-1|2-in-1)\b.*\bvol\.?\s*0*1\b|\bomnibus\s+vol\.?\s*0*1\b|\(3-in-1 edition\),?\s*vol\.?\s*0*1\b|\(vols\.?\s*1[-–][23]\)/i
  );
  if (omniMatch) {
    return { vol: 1, priority: 2 };
  }
  return null;
}

function matchesSeriesTitle(
  productTitle: string,
  spec: SeriesMatchSpec
): { matched: boolean; matchedPrefix: string; remainder: string } {
  const nt = normText(productTitle);
  for (const term of GLOBAL_NON_MANGA_EXCLUDES) {
    if (nt.includes(term)) {
      return { matched: false, matchedPrefix: '', remainder: '' };
    }
  }
  for (const ex of spec.excludedTerms) {
    if (nt.includes(normText(ex))) {
      return { matched: false, matchedPrefix: '', remainder: '' };
    }
  }

  const validVolumeContinuationRe =
    /^(?:vol|volume|tomo|gn|deluxe|perfect|black|fullmetal|master|collector|definitive|grimoire|hardcover|paperback|edition|edicion|manga|comic|v\s+\d|urasawa|stray|from|part|parte|phantom|battle|stardust|diamond|golden|stone|steel|love|magic|beyond|the\s+(?:perfect|grappler|romantic|official|complete)|knights|3\s+in\s+1|2\s+in\s+1|omnibus|\d+)/;

  for (const prefix of spec.prefixes) {
    if (nt === prefix || nt.startsWith(`${prefix} `)) {
      const remainder = nt.slice(prefix.length).trim();
      if (remainder && !validVolumeContinuationRe.test(remainder)) {
        continue;
      }
      return { matched: true, matchedPrefix: prefix, remainder };
    }
  }

  return { matched: false, matchedPrefix: '', remainder: '' };
}

interface MangaMartProduct {
  id: number;
  title: string;
  handle: string;
  variants?: Array<{
    price?: string;
    compare_at_price?: string | null;
    available?: boolean;
  }>;
}

async function fetchAllMangaMartProducts(): Promise<MangaMartProduct[]> {
  const all: MangaMartProduct[] = [];
  for (let page = 1; page <= 30; page += 1) {
    const res = await axios.get<{ products?: MangaMartProduct[] }>(
      `https://mangamart.com/products.json?limit=250&page=${page}`,
      { timeout: 15000, headers: { 'User-Agent': UA } }
    );
    const items = res.data?.products || [];
    if (items.length === 0) break;
    all.push(...items);
  }
  return all;
}

async function queryAppleBooksVol1(spec: SeriesMatchSpec): Promise<CompactVerifiedOffer | null> {
  const term = `${spec.searchQueries[0] || spec.cleanTitle} Vol. 1`;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await axios.get<{
        results?: Array<{
          trackName?: string;
          price?: number;
          currency?: string;
          trackViewUrl?: string;
        }>;
      }>(
        `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=ebook&country=US&limit=8`,
        { timeout: 6000 }
      );

      for (const hit of res.data?.results || []) {
        const title = hit.trackName || '';
        const price = typeof hit.price === 'number' ? hit.price : NaN;
        const url = hit.trackViewUrl || '';
        if (!title || !Number.isFinite(price) || price <= 0 || price > 100 || !url) continue;
        if ((hit.currency || 'USD').toUpperCase() !== 'USD') continue;

        const m = matchesSeriesTitle(title, spec);
        if (!m.matched) continue;
        const vol = extractVolumeNumber(title);
        if (vol !== 1) continue;

        return {
          s: spec.canonicalId,
          cid: spec.item.id,
          v: 1,
          st: 'apple-books',
          m: 'd',
          r: 'LATAM',
          p: Number(price.toFixed(2)),
          pp: null,
          c: 'USD',
          ok: true,
          u: url,
          at: new Date().toISOString(),
        };
      }
      return null;
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if ((status === 403 || status === 429) && attempt === 0) {
        await sleep(900);
        continue;
      }
      return null;
    }
  }
  return null;
}

async function queryGooglePlayBooksVol1(spec: SeriesMatchSpec): Promise<CompactVerifiedOffer | null> {
  const term = `${spec.searchQueries[0] || spec.cleanTitle} Vol. 1`;
  try {
    const res = await axios.get<string>(
      `https://play.google.com/store/search?q=${encodeURIComponent(term)}&c=books&gl=US&hl=en`,
      { timeout: 6500, headers: { 'User-Agent': UA } }
    );
    const $ = cheerio.load(res.data);
    let best: CompactVerifiedOffer | null = null;

    $('a[href*="/store/books/details"]').each((_, el) => {
      if (best) return;
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      const href = $(el).attr('href') || '';
      if (!text || !href) return;
      if (/\b(?:novel|summary|study guide|weakest hunter|guidebook)\b/i.test(text) || /_Novel_/i.test(href)) return;

      const cleanCardTitle = text
        .replace(/\d\.\dstar.*$/i, '')
        .replace(/\$\d+\.\d{2}.*$/i, '')
        .trim();

      const m = matchesSeriesTitle(cleanCardTitle, spec);
      if (!m.matched) return;

      const volMatch = text.match(/\b(?:Vol\.?|Volume|Tomo)\s*0*(\d{1,3})\b/i);
      const vol = volMatch ? Number(volMatch[1]) : extractVolumeNumber(cleanCardTitle);
      if (vol !== 1) return;

      const priceMatch = text.match(/\$(\d+\.\d{2})/);
      if (!priceMatch) return;
      const price = Number(priceMatch[1]);
      if (!Number.isFinite(price) || price < 4 || price > 100) return;

      best = {
        s: spec.canonicalId,
        cid: spec.item.id,
        v: 1,
        st: 'google-play-books',
        m: 'd',
        r: 'LATAM',
        p: Number(price.toFixed(2)),
        pp: null,
        c: 'USD',
        ok: true,
        u: href.startsWith('http') ? href : `https://play.google.com${href}`,
        at: new Date().toISOString(),
      };
    });

    return best;
  } catch {
    return null;
  }
}

function sha256Hex(payload: string): string {
  return crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function signPaApiHeaders(params: {
  accessKey: string;
  secretKey: string;
  host: string;
  awsRegion: string;
  target: string;
  path: string;
  body: string;
}): Record<string, string> {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const service = 'ProductAdvertisingAPI';
  const contentType = 'application/json; charset=utf-8';
  const contentEncoding = 'amz-1.0';

  const canonicalHeaders =
    `content-encoding:${contentEncoding}\n` +
    `content-type:${contentType}\n` +
    `host:${params.host}\n` +
    `x-amz-date:${amzDate}\n` +
    `x-amz-target:${params.target}\n`;

  const signedHeaders = 'content-encoding;content-type;host;x-amz-date;x-amz-target';
  const canonicalRequest = [
    'POST',
    params.path,
    '',
    canonicalHeaders,
    signedHeaders,
    sha256Hex(params.body),
  ].join('\n');

  const credentialScope = `${dateStamp}/${params.awsRegion}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${params.secretKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, params.awsRegion);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = hmacSha256(kSigning, stringToSign).toString('hex');

  return {
    Authorization:
      `AWS4-HMAC-SHA256 Credential=${params.accessKey}/${credentialScope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`,
    'Content-Encoding': contentEncoding,
    'Content-Type': contentType,
    Host: params.host,
    'X-Amz-Date': amzDate,
    'X-Amz-Target': params.target,
  };
}

async function queryAmazonPaApiVol1(
  spec: SeriesMatchSpec,
  creds: { accessKey: string; secretKey: string; partnerTag: string }
): Promise<CompactVerifiedOffer | null> {
  const host = 'webservices.amazon.com';
  const endpointPath = '/paapi5/searchitems';
  const body = JSON.stringify({
    Keywords: `${spec.searchQueries[0] || spec.cleanTitle} Vol. 1 manga`,
    SearchIndex: 'Books',
    ItemCount: 6,
    PartnerTag: creds.partnerTag,
    PartnerType: 'Associates',
    Marketplace: 'www.amazon.com',
    Resources: [
      'ItemInfo.Title',
      'Offers.Listings.Price',
      'Offers.Listings.SavingBasis',
      'Offers.Listings.Availability.Type',
    ],
  });

  const headers = signPaApiHeaders({
    accessKey: creds.accessKey,
    secretKey: creds.secretKey,
    host,
    awsRegion: 'us-east-1',
    target: 'com.amazon.paapi5.v1.ProductAdvertisingAPIv1.SearchItems',
    path: endpointPath,
    body,
  });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await axios.post(`https://${host}${endpointPath}`, body, {
        headers,
        timeout: 7000,
      });

      const items = Array.isArray(res.data?.SearchResult?.Items)
        ? res.data.SearchResult.Items
        : [];
      const candidates: Array<{
        price: number;
        previousPrice: number | null;
        url: string;
        inStock: boolean;
        priority: number;
      }> = [];

      for (const item of items) {
        const title = String(item?.ItemInfo?.Title?.DisplayValue || '').trim();
        const url = String(item?.DetailPageURL || '').trim();
        if (!title || !url) continue;

        const m = matchesSeriesTitle(title, spec);
        if (!m.matched) continue;
        const volInfo = extractVolumeOrEditionOne(title);
        if (!volInfo || volInfo.vol !== 1) continue;

        const listing = Array.isArray(item?.Offers?.Listings) ? item.Offers.Listings[0] : null;
        const amount = Number(listing?.Price?.Amount);
        const currency = String(listing?.Price?.Currency || 'USD').toUpperCase();
        if (!Number.isFinite(amount) || amount <= 2 || amount > 200 || currency !== 'USD') continue;

        const basis = Number(listing?.SavingBasis?.Amount);
        const previousPrice =
          Number.isFinite(basis) && basis > amount ? Number(basis.toFixed(2)) : null;
        const avail = String(listing?.Availability?.Type || '').toLowerCase();

        candidates.push({
          price: Number(amount.toFixed(2)),
          previousPrice,
          url,
          inStock: avail ? avail !== 'outofstock' : true,
          priority: volInfo.priority,
        });
      }

      if (candidates.length > 0) {
        candidates.sort((a, b) => a.priority - b.priority || a.price - b.price);
        const best = candidates[0];
        return {
          s: spec.canonicalId,
          cid: spec.item.id,
          v: 1,
          st: 'amazon-global',
          m: 'p',
          r: 'LATAM',
          p: best.price,
          pp: best.previousPrice,
          c: 'USD',
          ok: best.inStock,
          u: best.url,
          at: new Date().toISOString(),
        };
      }
      return null;
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if ((status === 429 || status === 503) && attempt === 0) {
        await sleep(1300);
        continue;
      }
      return null;
    }
  }
  return null;
}

let cachedCreatorsToken: { token: string; expiresAt: number } | null = null;

function resolveCreatorsTokenEndpoint(versionRaw?: string): string {
  const v = (versionRaw || '').trim().toLowerCase();
  if (v === 'v3.2' || v === 'eu') return 'https://api.amazon.co.uk/auth/o2/token';
  if (v === 'v3.3' || v === 'fe' || v === 'jp') return 'https://api.amazon.co.jp/auth/o2/token';
  return 'https://api.amazon.com/auth/o2/token';
}

async function getAmazonCreatorsAccessToken(creds: {
  credentialId: string;
  credentialSecret: string;
  version?: string;
}): Promise<string> {
  if (cachedCreatorsToken && Date.now() < cachedCreatorsToken.expiresAt - 60_000) {
    return cachedCreatorsToken.token;
  }

  const tokenUrl = resolveCreatorsTokenEndpoint(creds.version);
  const res = await axios.post<{ access_token?: string; expires_in?: number }>(
    tokenUrl,
    {
      grant_type: 'client_credentials',
      client_id: creds.credentialId,
      client_secret: creds.credentialSecret,
      scope: 'creatorsapi::default',
    },
    {
      headers: { 'Content-Type': 'application/json' },
      timeout: 8000,
    }
  );

  const token = String(res.data?.access_token || '').trim();
  if (!token) {
    throw new Error('No se recibió access_token de Amazon Creators API.');
  }
  const ttlMs = (Number(res.data?.expires_in) || 3600) * 1000;
  cachedCreatorsToken = { token, expiresAt: Date.now() + ttlMs };
  return token;
}

async function queryAmazonCreatorsApiVol1(
  spec: SeriesMatchSpec,
  creds: {
    credentialId: string;
    credentialSecret: string;
    partnerTag: string;
    version?: string;
  }
): Promise<CompactVerifiedOffer | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const token = await getAmazonCreatorsAccessToken(creds);
      const res = await axios.post(
        'https://creatorsapi.amazon/catalog/v1/searchitems',
        {
          keywords: `${spec.searchQueries[0] || spec.cleanTitle} Vol. 1 manga`,
          searchIndex: 'Books',
          itemCount: 6,
          partnerTag: creds.partnerTag,
          partnerType: 'Associates',
          resources: [
            'itemInfo.title',
            'offersV2.listings.price',
            'offersV2.listings.availability',
          ],
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'x-marketplace': 'www.amazon.com',
          },
          timeout: 8000,
        }
      );

      const items = Array.isArray(res.data?.itemsResult?.items)
        ? res.data.itemsResult.items
        : [];
      const candidates: Array<{
        price: number;
        previousPrice: number | null;
        url: string;
        inStock: boolean;
        priority: number;
      }> = [];

      for (const item of items) {
        const title = String(item?.itemInfo?.title?.displayValue || '').trim();
        const url = String(item?.detailPageURL || '').trim();
        if (!title || !url) continue;

        const m = matchesSeriesTitle(title, spec);
        if (!m.matched) continue;
        const volInfo = extractVolumeOrEditionOne(title);
        if (!volInfo || volInfo.vol !== 1) continue;

        const listing = Array.isArray(item?.offersV2?.listings) ? item.offersV2.listings[0] : null;
        const money = listing?.price?.money;
        const amount = Number(money?.amount);
        const currency = String(money?.currency || 'USD').toUpperCase();
        if (!Number.isFinite(amount) || amount <= 2 || amount > 200 || currency !== 'USD') continue;

        const basis = Number(listing?.price?.savingBasis?.money?.amount);
        const previousPrice =
          Number.isFinite(basis) && basis > amount ? Number(basis.toFixed(2)) : null;
        const avail = String(listing?.availability?.type || '').toUpperCase();

        candidates.push({
          price: Number(amount.toFixed(2)),
          previousPrice,
          url,
          inStock: avail ? avail !== 'OUT_OF_STOCK' : true,
          priority: volInfo.priority,
        });
      }

      if (candidates.length > 0) {
        candidates.sort((a, b) => a.priority - b.priority || a.price - b.price);
        const best = candidates[0];
        return {
          s: spec.canonicalId,
          cid: spec.item.id,
          v: 1,
          st: 'amazon-global',
          m: 'p',
          r: 'LATAM',
          p: best.price,
          pp: best.previousPrice,
          c: 'USD',
          ok: best.inStock,
          u: best.url,
          at: new Date().toISOString(),
        };
      }
      return null;
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 401) cachedCreatorsToken = null;
      if ((status === 429 || status === 503 || status === 401) && attempt === 0) {
        await sleep(1300);
        continue;
      }
      return null;
    }
  }
  return null;
}

async function runPool<T, R>(
  items: T[],
  concurrency: number,
  delayMs: number,
  fn: (item: T, idx: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= items.length) break;
      results[idx] = await fn(items[idx], idx);
      if (delayMs > 0) await sleep(delayMs);
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, () => worker()));
  return results;
}

async function main() {
  const startedAt = Date.now();
  const nowIso = new Date().toISOString();
  const amazonOnly = process.argv.includes('--amazon-only');
  const specs = buildSeriesSpecs();
  const offersMap = new Map<string, CompactVerifiedOffer>();

  const outJsonPath = path.resolve(process.cwd(), 'src/data/verifiedLivePrices.json');

  const addOffer = (offer: CompactVerifiedOffer | null | undefined) => {
    if (!offer || !Number.isFinite(offer.p) || offer.p <= 0) return;
    const key = `${offer.s}::${offer.v ?? 'null'}::${offer.st}::${offer.m}::${offer.r}`;
    const existing = offersMap.get(key);
    if (!existing || offer.p < existing.p) {
      offersMap.set(key, offer);
    }
  };

  if (amazonOnly) {
    try {
      const existingRaw = await fs.readFile(outJsonPath, 'utf8');
      const existingParsed = JSON.parse(existingRaw) as { offers?: CompactVerifiedOffer[] };
      for (const o of existingParsed.offers || []) {
        addOffer(o);
      }
    } catch {
      // Continuar si aún no existe JSON previo
    }
  } else {
    console.log('1/2 Descargando catálogo completo en vivo de MangaMart (USD)...');
    const mmProducts = await fetchAllMangaMartProducts();
    console.log(`    -> ${mmProducts.length} productos descargados de MangaMart.`);

    const mmMatchedSeries = new Set<number>();
    const mmMatchedVol1 = new Set<number>();

    for (const prod of mmProducts) {
      const title = prod.title || '';
      const variant = prod.variants?.[0];
      const priceNum = Number(variant?.price);
      if (!Number.isFinite(priceNum) || priceNum <= 0 || priceNum > 500) continue;

      const compareNum = variant?.compare_at_price ? Number(variant.compare_at_price) : NaN;
      const previousPrice =
        Number.isFinite(compareNum) && compareNum > priceNum ? Number(compareNum.toFixed(2)) : null;
      const inStock = Boolean(prod.variants?.some((v) => v.available));
      const url = `https://mangamart.com/products/${prod.handle}`;

      for (const spec of specs) {
        const m = matchesSeriesTitle(title, spec);
        if (!m.matched) continue;
        const vol = extractVolumeNumber(title);
        if (vol === null) continue;
        if (vol > Math.max(spec.item.totalVolumes + 2, 1)) continue;

        mmMatchedSeries.add(spec.item.id);
        if (vol === 1) mmMatchedVol1.add(spec.item.id);

        addOffer({
          s: spec.canonicalId,
          cid: spec.item.id,
          v: vol,
          st: 'mangamart',
          m: 'p',
          r: 'LATAM',
          p: Number(priceNum.toFixed(2)),
          pp: previousPrice,
          c: 'USD',
          ok: inStock,
          u: url,
          at: nowIso,
        });
        break;
      }
    }
    console.log(
      `    -> MangaMart emparejó ${mmMatchedSeries.size} series (${mmMatchedVol1.size} con Tomo #1).`
    );

    console.log(`2/2 Consultando Google Play Libros y Apple Books para ${specs.length} series (USD digital)...`);
    await Promise.all([
      runPool(specs, 6, 50, async (spec) => {
        const playOffer = await queryGooglePlayBooksVol1(spec);
        addOffer(playOffer);
      }),
      runPool(specs, 2, 220, async (spec) => {
        const appleOffer = await queryAppleBooksVol1(spec);
        addOffer(appleOffer);
      }),
    ]);
  }

  const creatorsId = (process.env.AMAZON_CREATORS_CREDENTIAL_ID || '').trim();
  const creatorsSecret = (process.env.AMAZON_CREATORS_CREDENTIAL_SECRET || '').trim();
  const creatorsVersion = (process.env.AMAZON_CREATORS_CREDENTIAL_VERSION || 'v3.1').trim();
  const amzAccessKey = (process.env.AMAZON_PAAPI_ACCESS_KEY || '').trim();
  const amzSecretKey = (process.env.AMAZON_PAAPI_SECRET_KEY || '').trim();
  const amzPartnerTag = (
    process.env.AMAZON_PARTNER_TAG ||
    process.env.AMAZON_PAAPI_PARTNER_TAG ||
    process.env.VITE_AMAZON_GLOBAL_TAG ||
    process.env.VITE_AMAZON_TAG ||
    ''
  ).trim();

  if (creatorsId && creatorsSecret && amzPartnerTag) {
    console.log(`Amazon Creators API: consultando ${specs.length} series (Amazon Global USD)...`);
    let amzCount = 0;
    await runPool(specs, 1, 1150, async (spec) => {
      const offer = await queryAmazonCreatorsApiVol1(spec, {
        credentialId: creatorsId,
        credentialSecret: creatorsSecret,
        partnerTag: amzPartnerTag,
        version: creatorsVersion,
      });
      if (offer) {
        amzCount += 1;
        addOffer(offer);
      }
    });
    console.log(`    -> Amazon Creators API devolvió ${amzCount} ofertas reales.`);
  } else if (amzAccessKey && amzSecretKey && amzPartnerTag) {
    console.log(`Amazon PA-API 5.0: consultando ${specs.length} series (Amazon Global USD)...`);
    let amzCount = 0;
    await runPool(specs, 1, 1150, async (spec) => {
      const offer = await queryAmazonPaApiVol1(spec, {
        accessKey: amzAccessKey,
        secretKey: amzSecretKey,
        partnerTag: amzPartnerTag,
      });
      if (offer) {
        amzCount += 1;
        addOffer(offer);
      }
    });
    console.log(`    -> Amazon PA-API 5.0 devolvió ${amzCount} ofertas reales.`);
  } else if (amazonOnly) {
    console.error(
      'Faltan credenciales de Amazon (AMAZON_CREATORS_CREDENTIAL_ID + AMAZON_CREATORS_CREDENTIAL_SECRET + AMAZON_PARTNER_TAG, o PA-API 5.0) en el entorno.'
    );
    process.exit(1);
  }

  const allOffers = Array.from(offersMap.values()).sort((a, b) => {
    if (a.cid !== b.cid) return a.cid - b.cid;
    const va = a.v ?? 0;
    const vb = b.v ?? 0;
    if (va !== vb) return va - vb;
    return a.p - b.p;
  });

  const seriesWithPhysical = new Set(allOffers.filter((o) => o.m === 'p').map((o) => o.cid));
  const seriesWithPhysicalVol1 = new Set(
    allOffers.filter((o) => o.m === 'p' && o.v === 1).map((o) => o.cid)
  );
  const seriesWithDigital = new Set(allOffers.filter((o) => o.m === 'd').map((o) => o.cid));
  const seriesWithAny = new Set(allOffers.map((o) => o.cid));
  const discountedOffers = allOffers.filter((o) => o.pp && o.pp > o.p).length;

  const storeBreakdown: Record<string, number> = {};
  for (const o of allOffers) {
    storeBreakdown[o.st] = (storeBreakdown[o.st] || 0) + 1;
  }

  const dataset = {
    version: 1,
    generatedAt: nowIso,
    region: 'LATAM',
    currency: 'USD',
    stats: {
      totalCatalogSeries: MANGA_CATALOG.length,
      seriesWithAnyPrice: seriesWithAny.size,
      seriesWithPhysicalPrice: seriesWithPhysical.size,
      seriesWithPhysicalVol1: seriesWithPhysicalVol1.size,
      seriesWithDigitalPrice: seriesWithDigital.size,
      totalOffers: allOffers.length,
      discountedOffers,
      stores: storeBreakdown,
    },
    offers: allOffers,
  };

  await fs.writeFile(outJsonPath, JSON.stringify(dataset), 'utf8');

  const cacheEntries: Record<string, unknown> = {};
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const savedAt = Date.now();

  for (const spec of specs) {
    const vol1Offers = allOffers.filter((o) => o.cid === spec.item.id && o.v === 1);
    if (vol1Offers.length === 0) continue;

    const storeNameMap: Record<string, string> = {
      'amazon-global': 'Amazon Global',
      'amazon-mx': 'Amazon MX',
      'amazon-es': 'Amazon ES',
      kindle: 'Kindle',
      mangamart: 'MangaMart',
      'apple-books': 'Apple Books',
      'google-play-books': 'Google Play Libros',
    };

    const records = vol1Offers.map((o) => ({
      id: `live-${o.s}-1-${o.st}-${o.m === 'd' ? 'digital' : 'physical'}-LATAM`,
      series_id: o.s,
      series_title: spec.item.title,
      volume: 1,
      store_id: o.st,
      store_name: storeNameMap[o.st] || o.st,
      medium: o.m === 'd' ? 'digital' : 'physical',
      region: 'LATAM',
      price: o.p,
      currency: 'USD',
      shipping_cost: null,
      in_stock: o.ok,
      product_url: o.u,
      verified_at: o.at,
      updated_by: `live-store-sync:${o.st}`,
      previous_price: o.pp,
      is_google_fallback: false,
    }));

    const payload = {
      ok: true,
      seriesId: spec.canonicalId,
      seriesTitle: spec.item.title,
      volume: 1,
      region: 'LATAM',
      prices: records,
      sources: [],
      summary: 'Precios verificados en tiendas reales en USD.',
      checkedAt: nowIso,
      cached: true,
      model: 'live-retailers',
    };

    const titleSlug = normText(spec.cleanTitle).replace(/\s+/g, '-');
    for (const sid of Array.from(
      new Set([spec.canonicalId, `catalog-${spec.item.id}`, `title:${titleSlug}`])
    )) {
      cacheEntries[`${sid}::vol-1::LATAM`] = { payload, expiresAt, savedAt };
    }
  }

  const diskCacheDir = path.resolve(process.cwd(), 'data');
  await fs.mkdir(diskCacheDir, { recursive: true });
  await fs.writeFile(
    path.join(diskCacheDir, 'grounded-prices-cache.json'),
    JSON.stringify({ version: 1, entries: cacheEntries }),
    'utf8'
  );

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(
    /\/+$/,
    ''
  );
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (supabaseUrl && serviceKey) {
    console.log('4/4 Sincronizando precios reales con Supabase (manga_prices)...');
    const titleByCid = new Map(specs.map((sp) => [sp.item.id, sp.item.title]));
    const dbRows = allOffers.map((o) => ({
      series_id: o.s,
      series_title: titleByCid.get(o.cid) || o.s,
      volume: o.v,
      store_id: o.st,
      medium: o.m === 'd' ? 'digital' : 'physical',
      region: o.r,
      price: o.p,
      currency: o.c,
      shipping_cost: null,
      in_stock: o.ok,
      product_url: o.u,
      verified_at: o.at,
      previous_price: o.pp,
    }));

    let synced = 0;
    for (let i = 0; i < dbRows.length; i += 100) {
      const chunk = dbRows.slice(i, i + 100);
      const res = await fetch(
        `${supabaseUrl}/rest/v1/manga_prices?on_conflict=series_id,volume,store_id,medium,region`,
        {
          method: 'POST',
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify(chunk),
        }
      );
      if (res.ok) synced += chunk.length;
    }
    console.log(`    -> ${synced} ofertas subidas a Supabase.`);
  } else {
    console.log('4/4 Guardado localmente en src/data/verifiedLivePrices.json y data/grounded-prices-cache.json.');
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(`\nListo en ${elapsedSec}s:`);
  console.log(JSON.stringify(dataset.stats, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
