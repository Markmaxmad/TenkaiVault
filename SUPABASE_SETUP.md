# Configuración de Supabase para Tenkai Vault

Sigue estos pasos para activar el registro real de usuarios y el guardado en la nube (**Mi Vault**) en tu proyecto de Supabase:

## 1. Crear tabla `saved_mangas` y políticas RLS

Copia y pega el siguiente bloque SQL completo en el **SQL Editor** de tu panel de Supabase y pulsa **Run**:

```sql
-- 1. Crear la tabla para guardar los mangas favoritos de cada usuario
create table if not exists public.saved_mangas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  manga_id text not null,
  manga_title text not null,
  cover_url text not null,
  region text not null default 'ES',
  created_at timestamptz not null default now(),
  constraint saved_mangas_user_manga_unique unique (user_id, manga_id)
);

-- 2. Índice para acelerar la carga de "Mi Vault" por usuario
create index if not exists saved_mangas_user_id_idx
  on public.saved_mangas (user_id, created_at desc);

-- 3. Activar Row Level Security (RLS)
alter table public.saved_mangas enable row level security;

-- 4. Políticas RLS: cada usuario solo puede ver, crear y borrar sus propios mangas
create policy "Usuarios ven sus propios mangas guardados"
  on public.saved_mangas
  for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Usuarios guardan sus propios mangas"
  on public.saved_mangas
  for insert
  to authenticated
  with check (auth.uid() = user_id);

create policy "Usuarios eliminan sus propios mangas"
  on public.saved_mangas
  for delete
  to authenticated
  using (auth.uid() = user_id);
```

## 2. Variables de entorno en Vite / Vercel / Netlify

En tu archivo `.env` local (o en **Settings → Environment Variables** de Vercel/Netlify), agrega:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu_clave_anon_publica
GEMINI_API_KEY=tu_clave_de_google_gemini
```

> **Nota de Auth:** Si quieres que los usuarios entren inmediatamente al registrarse sin confirmar correo electrónico, desactiva **Confirm email** en **Authentication → Providers → Email** dentro de Supabase.

## 3. Activar el botón rápido de Google (OAuth)

1. En Supabase ve a **Authentication → Providers → Google** y activa **Enable Sign in with Google**.
2. Pega tu **Client ID** y **Client Secret** obtenidos en Google Cloud Console.
3. En **Authentication → URL Configuration → Redirect URLs**, añade la URL de tu sitio (por ejemplo `https://tu-app.vercel.app` o `https://tu-usuario.github.io/tenkai-vault/`).

## 4. (Opcional) Tabla `stock_alerts` para alertas de reposición por email

Si quieres guardar las alertas de stock en Supabase además del navegador, ejecuta este SQL en el **SQL Editor**:

```sql
create table if not exists public.stock_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  email text not null,
  manga_id text not null,
  manga_title text not null,
  edition_name text not null,
  volume_label text not null,
  region text not null default 'ES',
  created_at timestamptz not null default now(),
  constraint stock_alerts_email_manga_region_unique unique (email, manga_id, region)
);

alter table public.stock_alerts enable row level security;

create policy "Cualquier visitante puede crear alerta de stock"
  on public.stock_alerts
  for insert
  to anon, authenticated
  with check (true);

create policy "Usuarios autenticados gestionan sus alertas"
  on public.stock_alerts
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
```
