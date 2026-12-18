/**
 * Cliente oficial de Supabase para Tenkai Vault con carga diferida (lazy).
 * `@supabase/supabase-js` se importa dinámicamente solo cuando se abre login,
 * registro, Mi Vault o existe una sesión/callback activo.
 * Si VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY aún no están configuradas,
 * el módulo activa un Modo Demostración local sin pantallas en blanco.
 */

import {
  computeVaultExpirationIso,
  partitionExpiredVaultRecords,
  VAULT_RETENTION_MS,
} from './vaultRetention.ts';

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
export const googleClientId = sanitizeEnvValue(import.meta.env.VITE_GOOGLE_CLIENT_ID);

export const supabaseConfig = {
  url: supabaseUrl,
  anonKey: supabaseAnonKey,
};

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);
export const isGooglePopupConfigured = Boolean(isSupabaseConfigured && googleClientId);

const DEMO_USER_KEY = 'tenkai_demo_user_v1';
const DEMO_SAVED_KEY = 'tenkai_demo_saved_v1';

let supabaseClientPromise = null;
let resolvedSupabaseClient = null;

function buildAppRedirectUrl(hashSuffix = '') {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}${hashSuffix}`;
}

function isRunningInsideIframe() {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function mapSupabaseUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    email: u.email || '',
    name:
      u.user_metadata?.full_name ||
      u.user_metadata?.display_name ||
      u.user_metadata?.name ||
      (u.email ? u.email.split('@')[0] : 'Lector'),
    isDemo: false,
  };
}

function mapSupabaseAuthError(err) {
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const lower = rawMessage.toLowerCase();

  let message = rawMessage || 'No se pudo completar la operación.';
  let code = 'auth_error';

  if (lower.includes('invalid login credentials')) {
    message = 'Correo o contraseña incorrectos.';
    code = 'invalid_credentials';
  } else if (lower.includes('email not confirmed')) {
    message = 'Tu correo aún no ha sido confirmado. Revisa tu bandeja de entrada o spam.';
    code = 'email_not_confirmed';
  } else if (
    lower.includes('user already registered') ||
    lower.includes('already been registered')
  ) {
    message = 'Este correo ya está registrado. Inicia sesión o recupera tu contraseña.';
    code = 'user_exists';
  } else if (lower.includes('password should be at least')) {
    message = 'La contraseña debe tener al menos 6 caracteres.';
    code = 'weak_password';
  } else if (lower.includes('rate limit') || lower.includes('security purposes')) {
    message = 'Demasiados intentos seguidos. Espera unos segundos y vuelve a intentarlo.';
    code = 'rate_limited';
  } else if (
    lower.includes('provider is not enabled') ||
    lower.includes('unsupported provider')
  ) {
    message =
      'Google OAuth todavía no está activado en tu proyecto de Supabase. Actívalo en Authentication → Providers → Google o entra con tu correo y contraseña.';
    code = 'provider_disabled';
  } else if (lower.includes('signup is disabled') || lower.includes('signups not allowed')) {
    message = 'El registro con correo está desactivado en tu proyecto de Supabase.';
    code = 'signup_disabled';
  } else if (lower.includes('invalid email') || lower.includes('unable to validate email')) {
    message = 'Introduce un correo electrónico válido.';
    code = 'invalid_email';
  } else if (lower.includes('new password should be different')) {
    message = 'La nueva contraseña debe ser distinta a la anterior.';
    code = 'same_password';
  } else if (
    lower.includes('unacceptable audience') ||
    lower.includes('audience in id_token')
  ) {
    message =
      'El Client ID de Google (VITE_GOOGLE_CLIENT_ID) no coincide con el configurado en Supabase → Authentication → Providers → Google (Client IDs).';
    code = 'google_audience_mismatch';
  } else if (lower.includes('passed nonce') || lower.includes('nonce mismatch')) {
    message = 'No se pudo validar el token de seguridad de Google. Intenta seleccionar tu cuenta otra vez.';
    code = 'google_nonce_mismatch';
  }

  const mapped = new Error(message);
  mapped.code = code;
  return mapped;
}

/**
 * Comprueba si la URL actual trae parámetros de retorno de Supabase Auth (OAuth, confirmación o recuperación).
 */
export function hasAuthCallbackInUrl() {
  if (typeof window === 'undefined') return false;
  const search = window.location.search || '';
  const hash = window.location.hash || '';
  return (
    /(?:^|[?&])code=/.test(search) ||
    /(?:^|[?&])error=/.test(search) ||
    /access_token=|refresh_token=|type=signup|type=recovery|type=magiclink|error_description=/i.test(
      hash
    )
  );
}

/**
 * Extrae y limpia mensajes de error si Supabase redirigió con error en query o hash.
 */
export function extractAuthErrorFromUrl() {
  if (typeof window === 'undefined') return null;
  try {
    const searchParams = new URLSearchParams(window.location.search || '');
    const hashRaw = (window.location.hash || '').replace(/^#/, '');
    const hashParams = hashRaw.includes('=') && !hashRaw.startsWith('/')
      ? new URLSearchParams(hashRaw)
      : null;

    const errDesc =
      searchParams.get('error_description') ||
      hashParams?.get('error_description') ||
      searchParams.get('error') ||
      hashParams?.get('error');

    if (!errDesc) return null;

    const cleanUrl = `${window.location.pathname}#`;
    window.history.replaceState(null, '', cleanUrl);
    return decodeURIComponent(errDesc.replace(/\+/g, ' '));
  } catch {
    return null;
  }
}

/**
 * Limpia de la URL los parámetros temporales de OAuth / confirmación una vez procesada la sesión.
 */
export function clearAuthParamsFromUrl() {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    for (const key of ['code', 'state', 'error', 'error_code', 'error_description']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    const cleanHash =
      url.hash && !url.hash.startsWith('#/') && /access_token=|refresh_token=|type=/i.test(url.hash)
        ? '#'
        : url.hash;
    if (cleanHash !== url.hash) {
      url.hash = cleanHash;
      changed = true;
    }
    if (changed) {
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    }
  } catch {
    // Ignore URL errors
  }
}

/**
 * Comprueba de forma síncrona y sin cargar el SDK si existe una sesión guardada en el navegador.
 */
export function hasPersistedSessionHint() {
  try {
    if (!isSupabaseConfigured && localStorage.getItem(DEMO_USER_KEY)) return true;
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
  if (!isSupabaseConfigured) {
    console.warn('[Tenkai Vault][Supabase] Variables VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY no configuradas; usando modo local.');
    return null;
  }
  if (resolvedSupabaseClient) return resolvedSupabaseClient;

  if (!supabaseClientPromise) {
    supabaseClientPromise = import('@supabase/supabase-js')
      .then(({ createClient }) => {
        const client = createClient(supabaseUrl, supabaseAnonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        });
        resolvedSupabaseClient = client;
        console.debug('[Tenkai Vault][Supabase] Cliente inicializado:', {
          url: supabaseUrl,
          hasGoogleClientId: Boolean(googleClientId),
        });
        try {
          localStorage.removeItem(DEMO_USER_KEY);
        } catch {
          // Ignore storage cleanup errors
        }
        return client;
      })
      .catch((err) => {
        console.error('[Tenkai Vault][Supabase] Error al importar @supabase/supabase-js:', err);
        supabaseClientPromise = null;
        return null;
      });
  }

  return supabaseClientPromise;
}

/**
 * Suscribe un callback `(event, user)` a los cambios de sesión de Supabase Auth.
 */
export function subscribeToAuthStateChange(callback) {
  if (!isSupabaseConfigured) return () => {};
  let unsubscribed = false;
  let subscription = null;

  void getSupabaseClient().then((client) => {
    if (unsubscribed || !client) return;
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (unsubscribed) return;
      callback(event, mapSupabaseUser(session?.user || null));
    });
    subscription = data.subscription;
  });

  const handleStorageSync = (e) => {
    if (!e.key || !/^sb-.*-auth-token$/i.test(e.key)) return;
    void getCurrentUser().then((resolved) => {
      if (!unsubscribed) {
        callback(resolved ? 'SIGNED_IN' : 'SIGNED_OUT', resolved);
      }
    });
  };
  window.addEventListener('storage', handleStorageSync);

  return () => {
    unsubscribed = true;
    subscription?.unsubscribe?.();
    window.removeEventListener('storage', handleStorageSync);
  };
}

/**
 * Obtiene la sesión actual (Supabase o Demo).
 */
export async function getCurrentUser() {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData?.session?.user) {
      return mapSupabaseUser(sessionData.session.user);
    }

    const { data, error } = await supabase.auth.getUser();
    if (error || !data?.user) return null;
    return mapSupabaseUser(data.user);
  }

  try {
    const raw = localStorage.getItem(DEMO_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Comprueba en Supabase `/auth/v1/settings` si el proveedor Google OAuth está habilitado.
 * Devuelve `true`, `false`, o `null` si no se pudo consultar.
 */
export async function isGoogleProviderEnabled() {
  if (!isSupabaseConfigured) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      method: 'GET',
      headers: {
        apikey: supabaseAnonKey,
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (typeof data?.external?.google === 'boolean') {
      return data.external.google;
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Genera un par `{ rawNonce, hashedNonce }` (SHA-256 hex) para validar Google Identity Services con Supabase.
 */
export async function createGoogleOAuthNonce() {
  const rawNonce =
    typeof window !== 'undefined' && typeof window.crypto?.randomUUID === 'function'
      ? window.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random()
          .toString(36)
          .slice(2)}`;

  if (typeof window !== 'undefined' && window.crypto?.subtle && typeof TextEncoder !== 'undefined') {
    const bytes = new TextEncoder().encode(rawNonce);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', bytes);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashedNonce = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    return { rawNonce, hashedNonce };
  }

  return { rawNonce, hashedNonce: rawNonce };
}

/**
 * Inicia sesión automáticamente en Supabase usando el ID Token emitido por la ventana de cuentas de Google.
 */
export async function signInWithGoogleIdToken({ token, nonce }) {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new Error('Configura Supabase antes de usar el inicio rápido con Google.');
  }
  const googleEnabled = await isGoogleProviderEnabled();
  if (googleEnabled === false) {
    throw mapSupabaseAuthError(new Error('Unsupported provider: provider is not enabled'));
  }

  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'google',
    token,
    nonce,
  });

  if (error) {
    throw mapSupabaseAuthError(error);
  }

  const user = mapSupabaseUser(data?.user || data?.session?.user || null);
  if (!user) {
    throw new Error('Google respondió correctamente, pero no se pudo crear la sesión en Supabase.');
  }
  return { user };
}

/**
 * Conexión rápida con Google mediante Supabase OAuth (o Modo Demo si no hay claves).
 */
export async function signInWithGoogle() {
  const supabase = await getSupabaseClient();
  if (supabase) {
    const googleEnabled = await isGoogleProviderEnabled();
    if (googleEnabled === false) {
      throw mapSupabaseAuthError(new Error('Unsupported provider: provider is not enabled'));
    }
    const redirectTo = buildAppRedirectUrl();
    const inIframe = isRunningInsideIframe();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: inIframe,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) throw mapSupabaseAuthError(error);
    return {
      redirected: !inIframe,
      needsExternalTab: inIframe && Boolean(data?.url),
      url: data?.url || null,
      user: null,
    };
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
  return { redirected: false, needsExternalTab: false, url: null, user: demoGoogleUser };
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
        emailRedirectTo: buildAppRedirectUrl(),
        data: {
          display_name: name,
          full_name: name,
        },
      },
    });
    if (error) throw mapSupabaseAuthError(error);
    const u = data.user;
    if (!u) {
      throw new Error('Revisa tu correo para confirmar la cuenta antes de entrar.');
    }
    if (Array.isArray(u.identities) && u.identities.length === 0) {
      throw mapSupabaseAuthError(new Error('User already registered'));
    }
    const mappedUser = mapSupabaseUser(u);
    return {
      user: {
        id: mappedUser?.id || u.id,
        email: mappedUser?.email || email,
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
 * Reenvía el correo de confirmación de registro.
 */
export async function resendConfirmationEmail(email) {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    return { isDemo: true };
  }
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: {
      emailRedirectTo: buildAppRedirectUrl(),
    },
  });
  if (error) throw mapSupabaseAuthError(error);
  return { isDemo: false };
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
    if (error) throw mapSupabaseAuthError(error);
    const u = data.user;
    if (!u) {
      throw new Error('No se pudo obtener la sesión del usuario.');
    }
    return {
      id: u.id,
      email: u.email || email,
      name:
        u.user_metadata?.full_name ||
        u.user_metadata?.display_name ||
        u.user_metadata?.name ||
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
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: buildAppRedirectUrl('#/auth/recovery'),
    });
    if (error) throw mapSupabaseAuthError(error);
    return { isDemo: false };
  }
  return { isDemo: true };
}

/**
 * Actualiza la contraseña cuando el usuario llega desde el enlace de recuperación.
 */
export async function updateUserPassword(newPassword) {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    return { isDemo: true, user: null };
  }
  const { data, error } = await supabase.auth.updateUser({
    password: newPassword,
  });
  if (error) throw mapSupabaseAuthError(error);
  return { isDemo: false, user: mapSupabaseUser(data.user) };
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

const USER_VAULT_BACKUP_PREFIX = 'tenkai_vault_backup_v1_';
const SAVED_MANGAS_SELECT_WITH_EXP =
  'id, user_id, manga_id, manga_title, cover_url, region, created_at, expires_at';
const SAVED_MANGAS_SELECT_BASE =
  'id, user_id, manga_id, manga_title, cover_url, region, created_at';

export const VAULT_SETUP_SQL = `create table if not exists public.saved_mangas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  manga_id text not null,
  manga_title text not null,
  cover_url text not null default '',
  region text not null default 'LATAM',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  constraint saved_mangas_user_manga_unique unique (user_id, manga_id)
);

alter table public.saved_mangas
  add column if not exists expires_at timestamptz;

update public.saved_mangas
  set expires_at = created_at + interval '30 days'
  where expires_at is null;

alter table public.saved_mangas
  alter column expires_at set default (now() + interval '30 days');

alter table public.saved_mangas
  alter column expires_at set not null;

create index if not exists saved_mangas_user_id_idx
  on public.saved_mangas (user_id, created_at desc);

create index if not exists saved_mangas_expires_at_idx
  on public.saved_mangas (expires_at);

alter table public.saved_mangas enable row level security;

drop policy if exists "Usuarios ven sus propios mangas guardados" on public.saved_mangas;
create policy "Usuarios ven sus propios mangas guardados"
  on public.saved_mangas for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Usuarios guardan sus propios mangas" on public.saved_mangas;
create policy "Usuarios guardan sus propios mangas"
  on public.saved_mangas for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Usuarios actualizan sus propios mangas" on public.saved_mangas;
create policy "Usuarios actualizan sus propios mangas"
  on public.saved_mangas for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Usuarios eliminan sus propios mangas" on public.saved_mangas;
create policy "Usuarios eliminan sus propios mangas"
  on public.saved_mangas for delete to authenticated
  using (auth.uid() = user_id);`;

export const STOCK_ALERTS_SETUP_SQL = `create table if not exists public.stock_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  email text not null,
  manga_id text not null,
  manga_title text not null,
  edition_name text not null,
  volume_label text not null,
  region text not null default 'LATAM',
  created_at timestamptz not null default now(),
  constraint stock_alerts_email_manga_region_unique unique (email, manga_id, region)
);

alter table public.stock_alerts enable row level security;

drop policy if exists "Cualquier visitante puede crear alerta de stock" on public.stock_alerts;
create policy "Cualquier visitante puede crear alerta de stock"
  on public.stock_alerts for insert to anon, authenticated
  with check (true);

drop policy if exists "Usuarios autenticados gestionan sus alertas" on public.stock_alerts;
create policy "Usuarios autenticados gestionan sus alertas"
  on public.stock_alerts for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);`;

export const VAULT_ALL_TABLES_SQL = `-- 1) Colección personal (Mi Vault)\n${VAULT_SETUP_SQL}\n\n-- 2) Alertas de disponibilidad / stock\n${STOCK_ALERTS_SETUP_SQL}`;

function readUserVaultBackup(userId) {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`${USER_VAULT_BACKUP_PREFIX}${userId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeUserVaultBackup(userId, items) {
  if (!userId) return;
  try {
    if (!items || items.length === 0) {
      localStorage.removeItem(`${USER_VAULT_BACKUP_PREFIX}${userId}`);
    } else {
      localStorage.setItem(`${USER_VAULT_BACKUP_PREFIX}${userId}`, JSON.stringify(items));
    }
  } catch {
    // Ignore storage errors
  }
}

function upsertUserVaultBackup(userId, entry) {
  if (!userId || !entry?.manga_id) return;
  const existing = readUserVaultBackup(userId);
  const next = [entry, ...existing.filter((item) => item.manga_id !== entry.manga_id)];
  writeUserVaultBackup(userId, next);
}

function removeFromUserVaultBackup(userId, mangaId) {
  if (!userId || !mangaId) return;
  const existing = readUserVaultBackup(userId);
  const next = existing.filter((item) => item.manga_id !== mangaId);
  if (next.length !== existing.length) {
    writeUserVaultBackup(userId, next);
  }
}

function isMissingExpiresAtColumnError(err) {
  if (!err || typeof err !== 'object') return false;
  const codeRaw = String(err.code || '').toUpperCase();
  const msg = String(err.message || err.details || '').toLowerCase();
  if (codeRaw === '42703' || codeRaw === 'PGRST204') {
    return msg.includes('expires_at') || codeRaw === '42703';
  }
  return msg.includes('expires_at') && (msg.includes('does not exist') || msg.includes('schema cache'));
}

function normalizeSavedRecord(row) {
  if (!row || typeof row !== 'object') return row;
  return {
    ...row,
    expires_at: computeVaultExpirationIso(row.created_at, row.expires_at),
  };
}

async function selectSavedMangasCompat(supabase, activeUserId) {
  const first = await supabase
    .from('saved_mangas')
    .select(SAVED_MANGAS_SELECT_WITH_EXP)
    .eq('user_id', activeUserId)
    .order('created_at', { ascending: false });

  if (!first.error || !isMissingExpiresAtColumnError(first.error)) {
    return { ...first, usedExpiresAtColumn: !first.error };
  }

  console.warn(
    '[Tenkai Vault][Mi Vault] La columna expires_at aún no existe en Supabase; usando modo compatible de 30 días.'
  );
  const fallback = await supabase
    .from('saved_mangas')
    .select(SAVED_MANGAS_SELECT_BASE)
    .eq('user_id', activeUserId)
    .order('created_at', { ascending: false });

  return { ...fallback, usedExpiresAtColumn: false };
}

async function selectSingleSavedMangaCompat(supabase, activeUserId, mangaId) {
  const first = await supabase
    .from('saved_mangas')
    .select(SAVED_MANGAS_SELECT_WITH_EXP)
    .eq('user_id', activeUserId)
    .eq('manga_id', mangaId)
    .maybeSingle();

  if (!first.error || !isMissingExpiresAtColumnError(first.error)) {
    return first;
  }

  return supabase
    .from('saved_mangas')
    .select(SAVED_MANGAS_SELECT_BASE)
    .eq('user_id', activeUserId)
    .eq('manga_id', mangaId)
    .maybeSingle();
}

async function insertSavedMangaCompat(supabase, payload, expiresAtIso) {
  const first = await supabase
    .from('saved_mangas')
    .insert({ ...payload, expires_at: expiresAtIso })
    .select(SAVED_MANGAS_SELECT_WITH_EXP)
    .maybeSingle();

  if (!first.error || !isMissingExpiresAtColumnError(first.error)) {
    return first;
  }

  console.warn(
    '[Tenkai Vault][Mi Vault] INSERT sin columna expires_at (ejecuta la migración SQL en Supabase para habilitarla en la nube).'
  );
  return supabase
    .from('saved_mangas')
    .insert(payload)
    .select(SAVED_MANGAS_SELECT_BASE)
    .maybeSingle();
}

async function updateSavedMangaExpirationCompat(supabase, activeUserId, mangaId, nowIso, expiresAtIso) {
  const first = await supabase
    .from('saved_mangas')
    .update({ created_at: nowIso, expires_at: expiresAtIso })
    .eq('user_id', activeUserId)
    .eq('manga_id', mangaId)
    .select(SAVED_MANGAS_SELECT_WITH_EXP)
    .maybeSingle();

  if (!first.error || !isMissingExpiresAtColumnError(first.error)) {
    return first;
  }

  return supabase
    .from('saved_mangas')
    .update({ created_at: nowIso })
    .eq('user_id', activeUserId)
    .eq('manga_id', mangaId)
    .select(SAVED_MANGAS_SELECT_BASE)
    .maybeSingle();
}

function formatRawSupabaseError(err) {
  if (!err || typeof err !== 'object') {
    return { message: String(err || ''), raw: err };
  }
  return {
    name: err.name || undefined,
    code: err.code || undefined,
    status: err.status ?? err.statusCode ?? undefined,
    message: err.message || String(err),
    details: err.details || undefined,
    hint: err.hint || undefined,
  };
}

function classifyVaultSupabaseError(err, tableName = 'saved_mangas') {
  const codeRaw = String(err?.code || '').toUpperCase();
  const statusRaw = Number(err?.status || err?.statusCode || 0);
  const messageRaw = err instanceof Error ? err.message : String(err?.message || err || '');
  const lower = messageRaw.toLowerCase();

  let classified;
  if (
    codeRaw === '42P01' ||
    codeRaw === 'PGRST205' ||
    codeRaw === 'PGRST106' ||
    statusRaw === 404 ||
    (lower.includes(tableName) &&
      (lower.includes('does not exist') ||
        lower.includes('schema cache') ||
        lower.includes('not found'))) ||
    lower.includes('could not find the table') ||
    lower.includes(`relation "public.${tableName}" does not exist`)
  ) {
    classified = {
      code: 'table_missing',
      tableName,
      message: `Falta crear la tabla ${tableName} en tu Supabase.`,
      rawMessage: messageRaw,
    };
  } else if (
    codeRaw === '42703' ||
    codeRaw === 'PGRST204' ||
    (lower.includes('column') && (lower.includes('does not exist') || lower.includes('schema cache')))
  ) {
    classified = {
      code: 'schema_mismatch',
      tableName,
      message: `La estructura de ${tableName} en Supabase está desactualizada. Ejecuta el SQL actualizado.`,
      rawMessage: messageRaw,
    };
  } else if (
    codeRaw === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('permission denied') ||
    lower.includes('insufficient_privilege')
  ) {
    classified = {
      code: 'rls_denied',
      tableName,
      message: `Permiso denegado en Supabase (revisa las políticas RLS de ${tableName}).`,
      rawMessage: messageRaw,
    };
  } else if (
    codeRaw === 'PGRST301' ||
    codeRaw === '23503' ||
    statusRaw === 401 ||
    lower.includes('jwt') ||
    lower.includes('expired') ||
    lower.includes('not authenticated') ||
    lower.includes('invalid claim') ||
    lower.includes('unauthorized')
  ) {
    classified = {
      code: 'session_expired',
      tableName,
      message: 'Tu sesión expiró o no es válida. Vuelve a iniciar sesión para guardar en la nube.',
      rawMessage: messageRaw,
    };
  } else if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('network request failed')
  ) {
    classified = {
      code: 'network_error',
      tableName,
      message: 'No se pudo contactar con Supabase por red. Se guardó una copia local temporal.',
      rawMessage: messageRaw,
    };
  } else {
    classified = {
      code: 'cloud_error',
      tableName,
      message: messageRaw || `No se pudo sincronizar ${tableName} con Supabase.`,
      rawMessage: messageRaw,
    };
  }

  console.error(`[Tenkai Vault][Supabase:${tableName}] Error clasificado:`, {
    classifiedCode: classified.code,
    classifiedMessage: classified.message,
    supabaseError: formatRawSupabaseError(err),
  });

  return classified;
}

async function ensureActiveSupabaseSession(supabase, context = 'vault') {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    console.warn(`[Tenkai Vault][Auth:${context}] getSession() devolvió error:`, formatRawSupabaseError(sessionError));
  }
  if (sessionData?.session?.user?.id) {
    console.debug(`[Tenkai Vault][Auth:${context}] Sesión activa verificada:`, {
      userId: sessionData.session.user.id,
      provider: sessionData.session.user.app_metadata?.provider || 'unknown',
      expiresAt: sessionData.session.expires_at
        ? new Date(sessionData.session.expires_at * 1000).toISOString()
        : null,
    });
    return sessionData.session;
  }

  console.warn(`[Tenkai Vault][Auth:${context}] No hay sesión en memoria/storage; intentando refreshSession()...`);
  const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError) {
    console.error(`[Tenkai Vault][Auth:${context}] refreshSession() falló:`, formatRawSupabaseError(refreshError));
  } else if (refreshed?.session?.user?.id) {
    console.info(`[Tenkai Vault][Auth:${context}] Sesión recuperada tras refreshSession():`, {
      userId: refreshed.session.user.id,
    });
  } else {
    console.warn(`[Tenkai Vault][Auth:${context}] refreshSession() no devolvió ninguna sesión.`);
  }
  return refreshed?.session || null;
}

/**
 * Carga los mangas guardados en Supabase, sincroniza pendientes locales y limpia los vencidos (> 30 días).
 */
export async function fetchSavedMangasWithStatus(userId) {
  if (!userId) {
    console.debug('[Tenkai Vault][Mi Vault] fetchSavedMangasWithStatus omitido: userId vacío.');
    return { records: [], syncIssue: null, expiredRemovedCount: 0, expiredRemovedTitles: [] };
  }

  const nowMs = Date.now();
  const supabase = await getSupabaseClient();
  if (supabase) {
    const session = await ensureActiveSupabaseSession(supabase, 'fetchSavedMangas');
    if (!session?.user?.id) {
      console.warn('[Tenkai Vault][Mi Vault] Sin sesión activa en Supabase al cargar saved_mangas. Usando respaldo local.', {
        requestedUserId: userId,
      });
      const rawBackup = readUserVaultBackup(userId).map(normalizeSavedRecord);
      const { active, expired } = partitionExpiredVaultRecords(rawBackup, nowMs);
      if (expired.length > 0) {
        writeUserVaultBackup(userId, active);
      }
      return {
        records: active,
        syncIssue: {
          code: 'session_expired',
          message: 'Tu sesión expiró. Vuelve a iniciar sesión para sincronizar Mi Vault.',
        },
        expiredRemovedCount: expired.length,
        expiredRemovedTitles: expired.map((e) => e.manga_title || e.manga_id),
      };
    }

    const activeUserId = session.user.id;
    console.debug('[Tenkai Vault][Mi Vault] Consultando saved_mangas en Supabase...', {
      activeUserId,
      requestedUserId: userId,
    });
    const { data, error } = await selectSavedMangasCompat(supabase, activeUserId);

    if (error) {
      console.error('[Tenkai Vault][Mi Vault] Error en SELECT saved_mangas:', formatRawSupabaseError(error));
      const syncIssue = classifyVaultSupabaseError(error);
      const localItems = readUserVaultBackup(activeUserId);
      const fallbackUserItems =
        activeUserId !== userId ? readUserVaultBackup(userId) : [];
      const mergedLocal = [...localItems];
      for (const item of fallbackUserItems) {
        if (!mergedLocal.some((m) => m.manga_id === item.manga_id)) {
          mergedLocal.push(item);
        }
      }
      const { active, expired } = partitionExpiredVaultRecords(
        mergedLocal.map(normalizeSavedRecord),
        nowMs
      );
      if (expired.length > 0) {
        writeUserVaultBackup(activeUserId, active);
        if (activeUserId !== userId) {
          writeUserVaultBackup(userId, []);
        }
      }
      console.warn('[Tenkai Vault][Mi Vault] Devolviendo respaldo local tras error en Supabase:', {
        localCount: active.length,
        expiredRemoved: expired.length,
        syncIssue,
      });
      return {
        records: active,
        syncIssue,
        expiredRemovedCount: expired.length,
        expiredRemovedTitles: expired.map((e) => e.manga_title || e.manga_id),
      };
    }

    const cloudRecords = (data || []).map(normalizeSavedRecord);
    const rawPendingBackup = [
      ...readUserVaultBackup(activeUserId),
      ...(activeUserId !== userId ? readUserVaultBackup(userId) : []),
    ];
    const dedupedPendingMap = new Map();
    for (const item of rawPendingBackup) {
      if (item?.manga_id && !dedupedPendingMap.has(item.manga_id)) {
        dedupedPendingMap.set(item.manga_id, normalizeSavedRecord(item));
      }
    }
    const { active: pendingBackup, expired: expiredPending } = partitionExpiredVaultRecords(
      Array.from(dedupedPendingMap.values()),
      nowMs
    );

    let migrationSyncIssue = null;

    if (pendingBackup.length > 0) {
      const remaining = [];
      for (const item of pendingBackup) {
        if (cloudRecords.some((c) => c.manga_id === item.manga_id)) {
          continue;
        }
        console.debug('[Tenkai Vault][Mi Vault] Migrando respaldo local pendiente a Supabase:', {
          mangaId: item.manga_id,
          mangaTitle: item.manga_title,
        });
        const expiresAtIso = computeVaultExpirationIso(item.created_at, item.expires_at, nowMs);
        const { data: inserted, error: syncErr } = await insertSavedMangaCompat(
          supabase,
          {
            user_id: activeUserId,
            manga_id: item.manga_id,
            manga_title: item.manga_title,
            cover_url: item.cover_url || '',
            region: item.region || 'LATAM',
            ...(item.created_at ? { created_at: item.created_at } : {}),
          },
          expiresAtIso
        );

        if (!syncErr && inserted) {
          cloudRecords.unshift(normalizeSavedRecord(inserted));
          continue;
        }

        const isDuplicate =
          syncErr?.code === '23505' ||
          /duplicate key|unique constraint|already exists/i.test(syncErr?.message || '');

        if (isDuplicate) {
          const { data: existingRow } = await selectSingleSavedMangaCompat(
            supabase,
            activeUserId,
            item.manga_id
          );
          if (existingRow) {
            cloudRecords.unshift(normalizeSavedRecord(existingRow));
            continue;
          }
        }

        const issue = syncErr
          ? classifyVaultSupabaseError(syncErr)
          : {
              code: 'rls_denied',
              tableName: 'saved_mangas',
              message:
                'Tu cuenta guardó localmente, pero falta habilitar la política SELECT RLS de saved_mangas en Supabase.',
            };
        if (!migrationSyncIssue) {
          migrationSyncIssue = issue;
        }
        const preservedItem = {
          ...item,
          _localFallback: true,
          _syncIssue: issue,
        };
        remaining.push(preservedItem);
        cloudRecords.unshift(preservedItem);
      }
      writeUserVaultBackup(activeUserId, remaining);
      if (activeUserId !== userId) {
        writeUserVaultBackup(userId, []);
      }
    } else if (expiredPending.length > 0) {
      writeUserVaultBackup(activeUserId, []);
      if (activeUserId !== userId) {
        writeUserVaultBackup(userId, []);
      }
    }

    const { active: activeCloud, expired: expiredCloud } = partitionExpiredVaultRecords(
      cloudRecords,
      nowMs
    );

    const cloudExpiredToDelete = expiredCloud.filter((item) => !item._localFallback);
    if (cloudExpiredToDelete.length > 0) {
      await Promise.allSettled(
        cloudExpiredToDelete.map((item) =>
          supabase
            .from('saved_mangas')
            .delete()
            .eq('user_id', activeUserId)
            .eq('manga_id', item.manga_id)
        )
      );
      console.info('[Tenkai Vault][Mi Vault] Mangas vencidos (>30 días) eliminados automáticamente de Supabase:', {
        count: cloudExpiredToDelete.length,
      });
    }

    const removedTitleMap = new Map();
    for (const item of [...expiredPending, ...expiredCloud]) {
      removedTitleMap.set(item.manga_id, item.manga_title || item.manga_id);
    }

    activeCloud.sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));

    return {
      records: activeCloud,
      syncIssue: migrationSyncIssue,
      expiredRemovedCount: removedTitleMap.size,
      expiredRemovedTitles: Array.from(removedTitleMap.values()),
    };
  }

  try {
    const raw = localStorage.getItem(DEMO_SAVED_KEY);
    const localRecords = (raw ? JSON.parse(raw) : []).map(normalizeSavedRecord);
    const { active, expired } = partitionExpiredVaultRecords(localRecords, nowMs);
    if (expired.length > 0) {
      localStorage.setItem(DEMO_SAVED_KEY, JSON.stringify(active));
    }
    console.debug('[Tenkai Vault][Mi Vault] Modo local/demo: cargados', active.length, 'registros.');
    return {
      records: active,
      syncIssue: null,
      expiredRemovedCount: expired.length,
      expiredRemovedTitles: expired.map((e) => e.manga_title || e.manga_id),
    };
  } catch (err) {
    console.error('[Tenkai Vault][Mi Vault] Error leyendo respaldo demo en localStorage:', err);
    return { records: [], syncIssue: null, expiredRemovedCount: 0, expiredRemovedTitles: [] };
  }
}

/**
 * Carga todos los mangas guardados en `saved_mangas` para el usuario actual.
 */
export async function fetchSavedMangas(userId) {
  const { records } = await fetchSavedMangasWithStatus(userId);
  return records;
}

/**
 * Guarda un manga en la tabla `saved_mangas` por 30 días (con respaldo local seguro por usuario si la tabla/RLS aún no está lista).
 */
export async function saveMangaToVault({ userId, mangaId, mangaTitle, coverUrl, region }) {
  const safeCoverUrl =
    typeof coverUrl === 'string' && coverUrl.trim() && !coverUrl.trim().startsWith('data:')
      ? coverUrl.trim()
      : '';
  const safeRegion = region || 'LATAM';
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(nowMs + VAULT_RETENTION_MS).toISOString();

  console.groupCollapsed(`[Tenkai Vault][Mi Vault] Intentando guardar "${mangaTitle}" (${mangaId})`);
  try {
    const supabase = await getSupabaseClient();
    if (supabase) {
      const session = await ensureActiveSupabaseSession(supabase, 'saveMangaToVault');
      if (!session?.user?.id) {
        const err = new Error('Tu sesión expiró. Vuelve a iniciar sesión para guardar en Mi Vault.');
        err.code = 'session_expired';
        throw err;
      }

      const activeUserId = session.user.id;
      const payload = {
        user_id: activeUserId,
        manga_id: mangaId,
        manga_title: mangaTitle,
        cover_url: safeCoverUrl,
        region: safeRegion,
      };

      const { data, error } = await insertSavedMangaCompat(supabase, payload, expiresAtIso);

      if (!error && data) {
        removeFromUserVaultBackup(activeUserId, mangaId);
        if (userId && userId !== activeUserId) {
          removeFromUserVaultBackup(userId, mangaId);
        }
        const normalized = normalizeSavedRecord(data);
        console.info('[Tenkai Vault][Mi Vault] Guardado confirmado en Supabase:', {
          rowId: normalized.id,
          mangaId: normalized.manga_id,
          expiresAt: normalized.expires_at,
        });
        return normalized;
      }

      const isDuplicate =
        error?.code === '23505' ||
        /duplicate key|unique constraint|already exists/i.test(error?.message || '');

      if (isDuplicate) {
        const { data: existing, error: fetchError } = await selectSingleSavedMangaCompat(
          supabase,
          activeUserId,
          mangaId
        );

        if (!fetchError && existing) {
          removeFromUserVaultBackup(activeUserId, mangaId);
          return normalizeSavedRecord(existing);
        }
      }

      if (error) {
        const syncIssue = classifyVaultSupabaseError(error);
        if (syncIssue.code === 'session_expired') {
          const authErr = new Error(syncIssue.message);
          authErr.code = 'session_expired';
          throw authErr;
        }

        const localEntry = {
          id: `local-sync-${nowMs}`,
          ...payload,
          created_at: nowIso,
          expires_at: expiresAtIso,
          _localFallback: true,
          _syncIssue: syncIssue,
        };
        upsertUserVaultBackup(activeUserId, localEntry);
        console.warn('[Tenkai Vault][Mi Vault] Activado respaldo local por fallo en Supabase:', {
          syncIssue,
          backupKey: `${USER_VAULT_BACKUP_PREFIX}${activeUserId}`,
        });
        return localEntry;
      }

      const rlsSelectIssue = {
        code: 'rls_denied',
        tableName: 'saved_mangas',
        message:
          'El manga se guardó en este navegador; falta habilitar la política SELECT RLS de saved_mangas en Supabase para sincronizarlo entre sesiones.',
      };
      const localEntry = {
        id: `local-rls-${nowMs}`,
        ...payload,
        created_at: nowIso,
        expires_at: expiresAtIso,
        _localFallback: true,
        _syncIssue: rlsSelectIssue,
      };
      upsertUserVaultBackup(activeUserId, localEntry);
      console.warn(
        '[Tenkai Vault][Mi Vault] INSERT sin error pero .select().maybeSingle() devolvió null. Respaldo local activado.',
        payload
      );
      return localEntry;
    }

    const current = await fetchSavedMangas(userId);
    const exists = current.find((item) => item.manga_id === mangaId);
    if (exists) {
      return normalizeSavedRecord(exists);
    }

    const entry = {
      id: `local-${nowMs}`,
      user_id: userId,
      manga_id: mangaId,
      manga_title: mangaTitle,
      cover_url: safeCoverUrl,
      region: safeRegion,
      created_at: nowIso,
      expires_at: expiresAtIso,
    };
    const updated = [entry, ...current];
    try {
      localStorage.setItem(DEMO_SAVED_KEY, JSON.stringify(updated));
    } catch (storageErr) {
      console.error('[Tenkai Vault][Mi Vault] Error escribiendo DEMO_SAVED_KEY en localStorage:', storageErr);
    }
    return entry;
  } finally {
    console.groupEnd();
  }
}

/**
 * Renueva por otros 30 días un manga guardado en Mi Vault.
 * @param {{ userId: string, mangaId: string, fallbackRecord?: Record<string, any> | null }} params
 */
export async function renewMangaInVault({ userId, mangaId, fallbackRecord = null }) {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(nowMs + VAULT_RETENTION_MS).toISOString();

  const supabase = await getSupabaseClient();
  if (supabase) {
    const session = await ensureActiveSupabaseSession(supabase, 'renewMangaInVault');
    if (!session?.user?.id) {
      const err = new Error('Tu sesión expiró. Vuelve a iniciar sesión para renovar tu guardado.');
      err.code = 'session_expired';
      throw err;
    }

    const activeUserId = session.user.id;
    const { data, error } = await updateSavedMangaExpirationCompat(
      supabase,
      activeUserId,
      mangaId,
      nowIso,
      expiresAtIso
    );

    if (!error && data) {
      removeFromUserVaultBackup(activeUserId, mangaId);
      if (userId && userId !== activeUserId) {
        removeFromUserVaultBackup(userId, mangaId);
      }
      return normalizeSavedRecord(data);
    }

    const existingBackup = readUserVaultBackup(activeUserId).find(
      (item) => item.manga_id === mangaId
    );
    const baseRecord = existingBackup || fallbackRecord || {
      id: `local-renew-${nowMs}`,
      user_id: activeUserId,
      manga_id: mangaId,
      manga_title: mangaId,
      cover_url: '',
      region: 'LATAM',
    };

    if (error) {
      const syncIssue = classifyVaultSupabaseError(error);
      if (syncIssue.code === 'session_expired') {
        const authErr = new Error(syncIssue.message);
        authErr.code = 'session_expired';
        throw authErr;
      }
      const renewedLocal = {
        ...baseRecord,
        user_id: activeUserId,
        created_at: nowIso,
        expires_at: expiresAtIso,
        _localFallback: true,
        _syncIssue: syncIssue,
      };
      upsertUserVaultBackup(activeUserId, renewedLocal);
      return renewedLocal;
    }

    const rlsUpdateIssue = {
      code: 'rls_denied',
      tableName: 'saved_mangas',
      message:
        'Renovación guardada en este navegador; revisa la política UPDATE RLS y la columna expires_at en Supabase.',
    };
    const renewedLocal = {
      ...baseRecord,
      user_id: activeUserId,
      created_at: nowIso,
      expires_at: expiresAtIso,
      _localFallback: true,
      _syncIssue: rlsUpdateIssue,
    };
    upsertUserVaultBackup(activeUserId, renewedLocal);
    return renewedLocal;
  }

  const current = await fetchSavedMangas(userId);
  let renewedEntry = null;
  const updated = current.map((item) => {
    if (item.manga_id !== mangaId) return item;
    renewedEntry = {
      ...item,
      created_at: nowIso,
      expires_at: expiresAtIso,
    };
    return renewedEntry;
  });
  if (renewedEntry) {
    try {
      localStorage.setItem(DEMO_SAVED_KEY, JSON.stringify(updated));
    } catch (storageErr) {
      console.error('[Tenkai Vault][Mi Vault] Error renovando DEMO_SAVED_KEY en localStorage:', storageErr);
    }
  }
  return renewedEntry;
}

/**
 * Elimina un manga de `saved_mangas` y del respaldo local si existiera.
 */
export async function removeMangaFromVault({ userId, mangaId }) {
  console.groupCollapsed(`[Tenkai Vault][Mi Vault] Intentando eliminar (${mangaId})`);
  try {
    const supabase = await getSupabaseClient();
    if (supabase) {
      const session = await ensureActiveSupabaseSession(supabase, 'removeMangaFromVault');
      const activeUserId = session?.user?.id || userId;

      const currentLocal = readUserVaultBackup(activeUserId).filter(
        (item) => item.manga_id !== mangaId
      );
      writeUserVaultBackup(activeUserId, currentLocal);
      if (userId && userId !== activeUserId) {
        const legacyLocal = readUserVaultBackup(userId).filter((item) => item.manga_id !== mangaId);
        writeUserVaultBackup(userId, legacyLocal);
      }

      if (!session?.user?.id) {
        console.error('[Tenkai Vault][Mi Vault] Abortado DELETE: sesión expirada.');
        const err = new Error('Tu sesión expiró. Vuelve a iniciar sesión para modificar Mi Vault.');
        err.code = 'session_expired';
        throw err;
      }

      const { error } = await supabase
        .from('saved_mangas')
        .delete()
        .eq('user_id', activeUserId)
        .eq('manga_id', mangaId);

      if (error) {
        console.error('[Tenkai Vault][Mi Vault] Error en DELETE public.saved_mangas:', formatRawSupabaseError(error));
        const syncIssue = classifyVaultSupabaseError(error);
        if (syncIssue.code === 'session_expired') {
          const authErr = new Error(syncIssue.message);
          authErr.code = 'session_expired';
          throw authErr;
        }
        console.warn('[Tenkai Vault][Mi Vault] DELETE omitido en nube; copia local eliminada.');
        return;
      }
      console.info('[Tenkai Vault][Mi Vault] Eliminado correctamente de Supabase:', {
        mangaId,
        activeUserId,
      });
      return;
    }

    const current = await fetchSavedMangas(userId);
    const updated = current.filter((item) => item.manga_id !== mangaId);
    try {
      localStorage.setItem(DEMO_SAVED_KEY, JSON.stringify(updated));
      console.info('[Tenkai Vault][Mi Vault] Modo demo: eliminado de localStorage.', { remaining: updated.length });
    } catch (storageErr) {
      console.error('[Tenkai Vault][Mi Vault] Error actualizando DEMO_SAVED_KEY en localStorage:', storageErr);
    }
  } finally {
    console.groupEnd();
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
 * Sincroniza y obtiene las alertas de stock del usuario junto con el estado de la tabla `stock_alerts`.
 */
export async function fetchStockAlertsWithStatus(userId) {
  const localAlerts = readLocalStockAlerts();
  if (!userId) {
    return { alerts: localAlerts, syncIssue: null };
  }

  const supabase = await getSupabaseClient();
  if (!supabase) {
    return { alerts: localAlerts, syncIssue: null };
  }

  const session = await ensureActiveSupabaseSession(supabase, 'fetchStockAlerts');
  if (!session?.user?.id) {
    console.debug('[Tenkai Vault][Alertas] Sin sesión activa al cargar stock_alerts; usando alertas locales.');
    return {
      alerts: localAlerts,
      syncIssue: null,
    };
  }

  const activeUserId = session.user.id;
  const { data, error } = await supabase
    .from('stock_alerts')
    .select('id, manga_id, manga_title, edition_name, volume_label, region, email, created_at')
    .eq('user_id', activeUserId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('[Tenkai Vault][Alertas] Error en SELECT stock_alerts:', formatRawSupabaseError(error));
    const syncIssue = classifyVaultSupabaseError(error, 'stock_alerts');
    return {
      alerts: localAlerts.map((item) => ({ ...item, _localFallback: true })),
      syncIssue,
    };
  }

  const cloudAlerts = (data || []).map((row) => ({
    ...row,
    _localFallback: false,
    _syncIssue: null,
  }));

  const pendingLocal = localAlerts.filter(
    (item) =>
      item._localFallback &&
      !cloudAlerts.some(
        (c) =>
          c.manga_id === item.manga_id &&
          c.region === item.region &&
          c.email === item.email
      )
  );

  for (const item of pendingLocal) {
    try {
      const { data: syncedRow, error: syncErr } = await supabase
        .from('stock_alerts')
        .upsert(
          {
            user_id: activeUserId,
            email: item.email,
            manga_id: item.manga_id,
            manga_title: item.manga_title,
            edition_name: item.edition_name,
            volume_label: item.volume_label,
            region: item.region || 'LATAM',
          },
          { onConflict: 'email,manga_id,region' }
        )
        .select('id, manga_id, manga_title, edition_name, volume_label, region, email, created_at')
        .maybeSingle();

      if (!syncErr && syncedRow) {
        cloudAlerts.unshift({ ...syncedRow, _localFallback: false, _syncIssue: null });
      } else if (syncErr) {
        console.warn('[Tenkai Vault][Alertas] Falló sincronización de alerta pendiente:', {
          mangaId: item.manga_id,
          error: formatRawSupabaseError(syncErr),
        });
      }
    } catch (syncEx) {
      console.warn('[Tenkai Vault][Alertas] Excepción sincronizando alerta pendiente:', syncEx);
    }
  }

  const merged = [...cloudAlerts];
  for (const localItem of localAlerts) {
    const exists = merged.some(
      (c) => c.manga_id === localItem.manga_id && c.region === localItem.region
    );
    if (!exists) {
      merged.push(localItem);
    }
  }
  writeLocalStockAlerts(merged);
  return { alerts: merged, syncIssue: null };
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
    _localFallback: false,
    _syncIssue: null,
  };

  const supabase = await getSupabaseClient();
  if (supabase) {
    try {
      const session = await ensureActiveSupabaseSession(supabase, 'saveStockAlert');
      const activeUserId = session?.user?.id || null;

      if (activeUserId) {
        const { data, error } = await supabase
          .from('stock_alerts')
          .upsert(
            {
              user_id: activeUserId,
              email: cleanEmail,
              manga_id: mangaId,
              manga_title: mangaTitle,
              edition_name: editionName,
              volume_label: volumeLabel,
              region,
            },
            { onConflict: 'email,manga_id,region' }
          )
          .select('id, created_at')
          .maybeSingle();

        if (!error) {
          if (data?.id) entry.id = data.id;
          if (data?.created_at) entry.created_at = data.created_at;
        } else {
          console.error('[Tenkai Vault][Alertas] Error en UPSERT stock_alerts:', formatRawSupabaseError(error));
          entry._localFallback = true;
          entry._syncIssue = classifyVaultSupabaseError(error, 'stock_alerts');
        }
      } else {
        const { error } = await supabase.from('stock_alerts').insert({
          user_id: userId || null,
          email: cleanEmail,
          manga_id: mangaId,
          manga_title: mangaTitle,
          edition_name: editionName,
          volume_label: volumeLabel,
          region,
        });
        const isDuplicate =
          error?.code === '23505' ||
          /duplicate key|unique constraint/i.test(error?.message || '');
        if (error && !isDuplicate) {
          console.error('[Tenkai Vault][Alertas] Error en INSERT anónimo stock_alerts:', formatRawSupabaseError(error));
          entry._localFallback = true;
          entry._syncIssue = classifyVaultSupabaseError(error, 'stock_alerts');
        }
      }
    } catch (err) {
      console.error('[Tenkai Vault][Alertas] Excepción inesperada en saveStockAlert:', err);
      entry._localFallback = true;
      entry._syncIssue = classifyVaultSupabaseError(err, 'stock_alerts');
    }
  } else {
    entry._localFallback = true;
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
