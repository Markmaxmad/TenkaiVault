const GOOGLE_BOOKS_BASE_URL = 'https://www.googleapis.com/books/v1/volumes';
const RATE_LIMIT_COOLDOWN_MS = 60_000;

let rateLimitedUntil = 0;

export function getGoogleBooksApiKey(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return env?.VITE_GOOGLE_BOOKS_API_KEY?.trim() || '';
  } catch {
    return '';
  }
}

export function isGoogleBooksRateLimited(): boolean {
  return Date.now() < rateLimitedUntil;
}

export function markGoogleBooksRateLimited(cooldownMs = RATE_LIMIT_COOLDOWN_MS): void {
  const nextUntil = Date.now() + cooldownMs;
  if (nextUntil > rateLimitedUntil) {
    rateLimitedUntil = nextUntil;
  }
}

export function buildGoogleBooksVolumesUrl(params: Record<string, string>): string {
  const searchParams = new URLSearchParams(params);
  const apiKey = getGoogleBooksApiKey();
  if (apiKey) {
    searchParams.set('key', apiKey);
  }
  return `${GOOGLE_BOOKS_BASE_URL}?${searchParams.toString()}`;
}
