const RECENT_KEY = 'tenkai_recent_searches_v1';
const MAX_RECENT = 5;

export const TRENDING_SEARCHES: string[] = [
  'Slam Dunk',
  'Naruto',
  'Blue Lock',
  'Haikyu!!',
  'Hunter x Hunter',
  'Berserk',
];

export function getRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function addRecentSearch(query: string): string[] {
  const clean = query.trim();
  if (clean.length < 2) return getRecentSearches();

  const lower = clean.toLowerCase();
  const current = getRecentSearches();
  const updated = [clean, ...current.filter((item) => item.toLowerCase() !== lower)].slice(
    0,
    MAX_RECENT
  );

  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
  } catch {
    // Ignorar errores de cuota
  }
  return updated;
}

export function clearRecentSearches(): string[] {
  try {
    localStorage.removeItem(RECENT_KEY);
  } catch {
    // Ignorar errores
  }
  return [];
}
