/**
 * Cliente oficial de Supabase para Tenkai Vault con carga diferida (lazy).
 * `@supabase/supabase-js` se importa dinámicamente solo cuando se abre login,
 * registro, Mi Vault o existe una sesión activa.
 * Si VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY aún no están configuradas,
 * el módulo activa un Modo Demostración seguro sin pantallas en blanco.
 */

function sanitizeEnvValue(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/^['"]+|['"]+$/g, '').trim();
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  if (
    lower === 'undefined' ||
    lower === 'null' ||
    lower.startsWith('your_') ||
    lower.startsWith('my_') ||
    lower.includes('tu_proyecto') ||
    lower.includes('placeholder')
  ) {
    return '';
  }
  return cleaned;
}

function normalizeValidHttpUrl(raw) {
  const cleaned = sanitizeEnvValue(raw);
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      parsed.hostname.includes('.')
    ) {
      const host = parsed.hostname.toLowerCase();
      if (host.endsWith('.supabase.co') || host.endsWith('.supabase.in')) {
        return parsed.origin;
      }
      if (host === 'supabase.com' || host === 'app.supabase.com') {
        const refMatch = parsed.pathname.match(/\/project\/([a-z0-9]{10,40})/i);
        if (refMatch) {
          return `https://${refMatch[1]}.supabase.co`;
        }
      }
      return parsed.toString().replace(/\/+$/, '');
    }
    return '';
  } catch {
    return '';
  }
}

const supabaseUrl = normalizeValidHttpUrl(import.meta.env.VITE_SUPABASE_URL);
const supabaseAnonKey = sanitizeEnvValue(import.meta.env.VITE_SUPABASE_ANON_KEY);

export const supabaseConfig = {
  url: supabaseUrl,
  anonKey: supabaseAnonKey,
};

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

const DEMO_USER_KEY = 'tenkai_demo_user_v1';
const DEMO_SAVED_KEY = 'tenkai_demo_saved_v1';

let supabaseClientPromise = null;
let resolvedSupabaseClient = null;

/**
 * Comprueba de forma síncrona y sin cargar el SDK si existe una sesión guardada en el navegador.
 */
export function hasPersistedSessionHint() {
  try {
    if (localStorage.getItem(DEMO_USER_KEY)) return true;
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && /^sb-.*-auth-token$/i.test(k) && localStorage.getItem(k)) {
        return true;
      }
    }
  } catch {
    // Ignorar errores de almacenamiento
  }
  return false;
}

/**
 * Carga e inicializa bajo demanda el cliente de Supabase.
 */
export async function getSupabaseClient() {
  if (!isSupabaseConfigured) return null;
  if (resolvedSupabaseClient) return resolvedSupabaseClient;

  if (!supabaseClientPromise) {
    supabaseClientPromise = import('@supabase/supabase-js')
      .then(({ createClient }) => {
        const client = createClient(supabaseUrl, supabaseAnonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
          },
        });
        resolvedSupabaseClient = client;
        return client;
      })
      .catch(() => {
        supabaseClientPromise = null;
        return null;
      });
  }

  return supabaseClientPromise;
}

/**
 * Suscribe un callback a los cambios de sesión de Supabase Auth cargando el SDK bajo demanda.
 */
export function subscribeToAuthStateChange(callback) {
  if (!isSupabaseConfigured) return () => {};
  let unsubscribed = false;
  let subscription = null;

  void getSupabaseClient().then((client) => {
    if (unsubscribed || !client) return;
    const { data } = client.auth.onAuthStateChange(callback);
    subscription = data.subscription;
  });

  return () => {
    unsubscribed = true;
    subscription?.unsubscribe?.();
  };
}

/**
 * Obtiene la sesión actual (Supabase o Demo).
 */
export async function getCurrentUser() {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user) return null;
    const u = data.user;
    return {
      id: u.id,
      email: u.email || '',
      name:
        u.user_metadata?.full_name ||
        u.user_metadata?.display_name ||
        (u.email ? u.email.split('@')[0] : 'Lector'),
      isDemo: false,
    };
  }

  try {
    const raw = localStorage.getItem(DEMO_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Conexión rápida con Google mediante Supabase OAuth (o Modo Demo si no hay claves).
 */
export async function signInWithGoogle() {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        queryParams: {
          access_type: 'offline',
          prompt: 'select_account',
        },
      },
    });
    if (error) throw new Error(error.message);
    return { redirected: true, url: data?.url || null, user: null };
  }

  const demoGoogleUser = {
    id: 'demo-google-user',
    email: 'lector.google@tenkaivault.app',
    name: 'Lector Google',
    isDemo: true,
  };
  try {
    localStorage.setItem(DEMO_USER_KEY, JSON.stringify(demoGoogleUser));
  } catch {
    // Ignore storage errors
  }
  return { redirected: false, url: null, user: demoGoogleUser };
}

/**
 * Registra una nueva cuenta con correo y contraseña.
 */
export async function signUpUser({ name, email, password }) {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          display_name: name,
        },
      },
    });
    if (error) throw new Error(error.message);
    const u = data.user;
    if (!u) {
      throw new Error('Revisa tu correo para confirmar la cuenta antes de entrar.');
    }
    return {
      user: {
        id: u.id,
        email: u.email || email,
        name: u.user_metadata?.display_name || name,
        isDemo: false,
      },
      needsEmailConfirmation: !data.session,
    };
  }

  const demoUser = {
    id: `demo-${Date.now()}`,
    email,
    name: name || email.split('@')[0],
    isDemo: true,
  };
  try {
    localStorage.setItem(DEMO_USER_KEY, JSON.stringify(demoUser));
  } catch {
    // Ignore storage errors
  }
  return { user: demoUser, needsEmailConfirmation: false };
}

/**
 * Inicia sesión con correo y contraseña.
 */
export async function signInUser({ email, password }) {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw new Error(error.message);
    const u = data.user;
    return {
      id: u.id,
      email: u.email || email,
      name:
        u.user_metadata?.full_name ||
        u.user_metadata?.display_name ||
        email.split('@')[0],
      isDemo: false,
    };
  }

  const demoUser = {
    id: 'demo-user-local',
    email,
    name: email.split('@')[0],
    isDemo: true,
  };
  try {
    localStorage.setItem(DEMO_USER_KEY, JSON.stringify(demoUser));
  } catch {
    // Ignore
  }
  return demoUser;
}

/**
 * Envía un correo de recuperación de contraseña (Supabase) o confirma en modo demo.
 */
export async function resetUserPassword(email) {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo,
    });
    if (error) throw new Error(error.message);
    return { isDemo: false };
  }
  return { isDemo: true };
}

/**
 * Cierra la sesión activa.
 */
export async function signOutUser() {
  const supabase = await getSupabaseClient();
  if (supabase) {
    await supabase.auth.signOut();
    return;
  }
  try {
    localStorage.removeItem(DEMO_USER_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Carga todos los mangas guardados en `saved_mangas` para el usuario actual.
 */
export async function fetchSavedMangas(userId) {
  if (!userId) return [];

  const supabase = await getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('saved_mangas')
      .select('id, user_id, manga_id, manga_title, cover_url, region, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(error.message);
    }
    return data || [];
  }

  try {
    const raw = localStorage.getItem(DEMO_SAVED_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Guarda un manga en la tabla `saved_mangas`.
 */
export async function saveMangaToVault({ userId, mangaId, mangaTitle, coverUrl, region }) {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const { data, error } = await supabase
      .from('saved_mangas')
      .upsert(
        {
          user_id: userId,
          manga_id: mangaId,
          manga_title: mangaTitle,
          cover_url: coverUrl,
          region,
        },
        { onConflict: 'user_id,manga_id' }
      )
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data;
  }

  const current = await fetchSavedMangas(userId);
  const exists = current.find((item) => item.manga_id === mangaId);
  if (exists) return exists;

  const entry = {
    id: `local-${Date.now()}`,
    user_id: userId,
    manga_id: mangaId,
    manga_title: mangaTitle,
    cover_url: coverUrl,
    region,
    created_at: new Date().toISOString(),
  };
  const updated = [entry, ...current];
  try {
    localStorage.setItem(DEMO_SAVED_KEY, JSON.stringify(updated));
  } catch {
    // Ignore
  }
  return entry;
}

/**
 * Elimina un manga de `saved_mangas`.
 */
export async function removeMangaFromVault({ userId, mangaId }) {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const { error } = await supabase
      .from('saved_mangas')
      .delete()
      .eq('user_id', userId)
      .eq('manga_id', mangaId);

    if (error) throw new Error(error.message);
    return;
  }

  const current = await fetchSavedMangas(userId);
  const updated = current.filter((item) => item.manga_id !== mangaId);
  try {
    localStorage.setItem(DEMO_SAVED_KEY, JSON.stringify(updated));
  } catch {
    // Ignore
  }
}

const STOCK_ALERTS_KEY = 'tenkai_stock_alerts_v1';

function readLocalStockAlerts() {
  try {
    const raw = localStorage.getItem(STOCK_ALERTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeLocalStockAlerts(list) {
  try {
    localStorage.setItem(STOCK_ALERTS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Obtiene las alertas de stock registradas localmente para un tomo y región.
 * @param {{ mangaId: string, region: string }} params
 */
export function getStockAlertForItem({ mangaId, region }) {
  const all = readLocalStockAlerts();
  return (
    all.find((entry) => entry.manga_id === mangaId && entry.region === region) || null
  );
}

/**
 * Registra una alerta de disponibilidad por correo electrónico (Supabase si existe tabla + respaldo local).
 * @param {{ userId?: string | null, email: string, mangaId: string, mangaTitle: string, editionName: string, volumeLabel: string, region: string }} params
 */
export async function saveStockAlert({
  userId = null,
  email,
  mangaId,
  mangaTitle,
  editionName,
  volumeLabel,
  region,
}) {
  const cleanEmail = email.trim().toLowerCase();
  const entry = {
    id: `alert-${Date.now()}`,
    manga_id: mangaId,
    manga_title: mangaTitle,
    edition_name: editionName,
    volume_label: volumeLabel,
    region,
    email: cleanEmail,
    created_at: new Date().toISOString(),
  };

  const supabase = await getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('stock_alerts')
        .upsert(
          {
            user_id: userId,
            email: cleanEmail,
            manga_id: mangaId,
            manga_title: mangaTitle,
            edition_name: editionName,
            volume_label: volumeLabel,
            region,
          },
          { onConflict: 'email,manga_id,region' }
        )
        .select()
        .single();

      if (!error && data) {
        entry.id = data.id || entry.id;
        entry.created_at = data.created_at || entry.created_at;
      }
    } catch {
      // Si la tabla opcional stock_alerts aún no está creada en Supabase, se conserva respaldo local sin fallar
    }
  }

  const current = readLocalStockAlerts().filter(
    (item) => !(item.manga_id === mangaId && item.region === region)
  );
  writeLocalStockAlerts([entry, ...current]);
  return entry;
}

/**
 * Cancela una alerta de stock registrada para un tomo y región.
 * @param {{ mangaId: string, region: string, email?: string | null }} params
 */
export async function removeStockAlert({ mangaId, region, email }) {
  const cleanEmail = (email || '').trim().toLowerCase();
  const supabase = await getSupabaseClient();
  if (supabase && cleanEmail) {
    try {
      await supabase
        .from('stock_alerts')
        .delete()
        .eq('manga_id', mangaId)
        .eq('region', region)
        .eq('email', cleanEmail);
    } catch {
      // Ignore silent cloud errors
    }
  }

  const updated = readLocalStockAlerts().filter(
    (item) => !(item.manga_id === mangaId && item.region === region)
  );
  writeLocalStockAlerts(updated);
}
