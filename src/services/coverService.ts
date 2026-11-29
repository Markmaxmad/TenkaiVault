export interface VolumeCoverResult {
  coverUrl: string;
  source: 'google-books' | 'open-library' | 'fallback';
  isbn: string | null;
  bookTitle: string | null;
}

/**
 * Servicio de obtención de portadas por tomo en cascada (Google Books API + Open Library).
 */
export async function fetchVolumeCover(
  titleBase: string,
  volumeNum: number | null
): Promise<VolumeCoverResult> {
  const volStr = volumeNum !== null && volumeNum !== undefined ? `Vol ${volumeNum}` : 'Vol 1';
  const tomoStr = volumeNum !== null && volumeNum !== undefined ? `Tomo ${volumeNum}` : 'Tomo 1';

  // 1. Google Books consulta primaria con Vol N
  try {
    const query1 = `${titleBase} ${volStr} manga`;
    const res1 = await fetch(
      `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query1)}&maxResults=5`
    );
    if (res1.ok) {
      const data = (await res1.json()) as { items?: Array<any> };
      const item = findBestBookMatch(data.items, volumeNum);
      if (item) {
        const cover = extractCleanGoogleCover(item);
        if (cover) {
          const isbn = extractIsbn(item);
          return {
            coverUrl: cover,
            source: 'google-books',
            isbn,
            bookTitle: item.volumeInfo?.title || null,
          };
        }
      }
    }
  } catch {
    // Continuar al siguiente paso
  }

  // 2. Google Books consulta secundaria con Tomo N
  try {
    const query2 = `${titleBase} ${tomoStr} manga`;
    const res2 = await fetch(
      `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query2)}&maxResults=5`
    );
    if (res2.ok) {
      const data = (await res2.json()) as { items?: Array<any> };
      const item = findBestBookMatch(data.items, volumeNum);
      if (item) {
        const cover = extractCleanGoogleCover(item);
        if (cover) {
          const isbn = extractIsbn(item);
          return {
            coverUrl: cover,
            source: 'google-books',
            isbn,
            bookTitle: item.volumeInfo?.title || null,
          };
        }
      }
    }
  } catch {
    // Continuar al siguiente paso
  }

  // 3. Fuente de respaldo Open Library por título
  try {
    const olRes = await fetch(
      `https://openlibrary.org/search.json?title=${encodeURIComponent(titleBase)}&subject=manga&limit=3`
    );
    if (olRes.ok) {
      const olData = (await olRes.json()) as { docs?: Array<any> };
      const docs = olData.docs || [];
      for (const doc of docs) {
        if (doc.isbn && Array.isArray(doc.isbn) && doc.isbn.length > 0) {
          const isbn = doc.isbn[0];
          return {
            coverUrl: `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`,
            source: 'open-library',
            isbn,
            bookTitle: doc.title || null,
          };
        }
      }
    }
  } catch {
    // Fallback final
  }

  return {
    coverUrl: '',
    source: 'fallback',
    isbn: null,
    bookTitle: null,
  };
}

function findBestBookMatch(items: Array<any> | undefined, volumeNum: number | null): any | null {
  if (!items || !Array.isArray(items)) return null;
  if (volumeNum !== null) {
    const match = items.find((it) => {
      const title = (it.volumeInfo?.title || '').toLowerCase();
      const subtitle = (it.volumeInfo?.subtitle || '').toLowerCase();
      const combined = `${title} ${subtitle}`;
      return combined.includes(String(volumeNum)) && it.volumeInfo?.imageLinks;
    });
    if (match) return match;
  }
  return items.find((it) => it.volumeInfo?.imageLinks) || items[0] || null;
}

function extractCleanGoogleCover(item: any): string | null {
  const links = item.volumeInfo?.imageLinks;
  if (!links) return null;
  const rawUrl =
    links.extraLarge || links.large || links.medium || links.thumbnail || links.smallThumbnail;
  if (!rawUrl) return null;

  let clean = rawUrl.replace(/^http:\/\//i, 'https://');
  clean = clean.replace(/&zoom=1/g, '&zoom=2');
  clean = clean.replace(/&edge=curl/g, '');
  return clean;
}

function extractIsbn(item: any): string | null {
  const identifiers = item.volumeInfo?.industryIdentifiers;
  if (!identifiers || !Array.isArray(identifiers)) return null;
  const isbn13 = identifiers.find((id: any) => id.type === 'ISBN_13');
  if (isbn13?.identifier) return isbn13.identifier;
  const isbn10 = identifiers.find((id: any) => id.type === 'ISBN_10');
  if (isbn10?.identifier) return isbn10.identifier;
  return null;
}
