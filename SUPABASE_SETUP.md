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

create policy "Usuarios actualizan sus propios mangas"
  on public.saved_mangas
  for update
  to authenticated
  using (auth.uid() = user_id)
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
VITE_GOOGLE_CLIENT_ID=tu_client_id.apps.googleusercontent.com
VITE_GOOGLE_BOOKS_API_KEY=tu_clave_opcional_google_books
GEMINI_API_KEY=tu_clave_de_google_gemini
```

> **Nota de Auth:** Si quieres que los usuarios entren inmediatamente al registrarse sin confirmar correo electrónico, desactiva **Confirm email** en **Authentication → Providers → Email** dentro de Supabase.

## 3. Activar Google y la ventana nativa de selección de cuentas

1. En **Google Cloud Console → APIs y servicios → Credenciales**, crea o edita un ID de cliente OAuth 2.0 de tipo **Aplicación web**:
   - **Orígenes de JavaScript autorizados**: agrega la URL exacta de tu app (por ejemplo `https://tu-app.run.app`). Esto permite que se abra la ventana nativa de cuentas de Google directamente dentro de Tenkai Vault sin redirecciones.
   - **URIs de redireccionamiento autorizados**: agrega la URL exacta de callback de Supabase: `https://<TU-PROYECTO>.supabase.co/auth/v1/callback` (sin barra final).
2. En **Google Cloud Console → Pantalla de consentimiento de OAuth**, agrega los correos de prueba en **Usuarios de prueba** (si el estado es *En pruebas*) o pulsa **Publicar aplicación**.
3. En **Supabase → Authentication → Providers → Google**, activa **Enable Sign in with Google** y pega el **Client ID** y **Client Secret**.
4. En **Supabase → Authentication → URL Configuration → Redirect URLs**, añade la URL de tu sitio.
5. Añade `VITE_GOOGLE_CLIENT_ID` con tu **Client ID** en tus secretos/variables de entorno para habilitar la ventana emergente de cuentas de Google con inicio automático.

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

## 5. Rastreador automático de precios (`manga_prices` + Edge Function + Cron)

1. **Crear la tabla `manga_prices` y políticas RLS:**
   Ejecuta en el **SQL Editor** el archivo `supabase/migrations/20261201000000_create_manga_prices.sql`. Esto permite lectura pública (`SELECT`) para cualquier visitante en GitHub Pages y restringe `INSERT` / `UPDATE` / `DELETE` a usuarios autenticados o al `service_role` de la Edge Function.

2. **Configurar secretos de la Edge Function (en Supabase Dashboard → Edge Functions → Secrets o CLI):**
   ```bash
   supabase secrets set PRICE_API_KEY="tu_api_key_rainforest_o_keepa"
   supabase secrets set CRON_SECRET="un_token_aleatorio_largo"
   # Opcional si usas cuota dedicada de Google Books:
   supabase secrets set GOOGLE_BOOKS_API_KEY="tu_clave_google_books"
   ```
   > **Importante:** Nunca expongas `PRICE_API_KEY` ni `SUPABASE_SERVICE_ROLE_KEY` en variables `VITE_*` del frontend.

3. **Desplegar la Edge Function `update-manga-prices`:**
   ```bash
   supabase functions deploy update-manga-prices --no-verify-jwt
   ```
   *(La función valida internamente el header `Authorization: Bearer <CRON_SECRET o SUPABASE_SERVICE_ROLE_KEY>`).*

4. **Programar el Cron Job automático (cada 6 horas) con `pg_cron` + `pg_net`:**
   En **Database → Extensions**, activa `pg_cron` y `pg_net`, y ejecuta en el **SQL Editor** (sustituyendo `<TU_PROYECTO>` y `<TU_CRON_SECRET>`):
   ```sql
   select cron.schedule(
     'tenkai-update-manga-prices',
     '0 */6 * * *',
     $$
     select net.http_post(
       url := 'https://<TU_PROYECTO>.supabase.co/functions/v1/update-manga-prices',
       headers := jsonb_build_object(
         'Content-Type', 'application/json',
         'Authorization', 'Bearer <TU_CRON_SECRET>'
       ),
       body := '{}'::jsonb
     ) as request_id;
     $$
   );
   ```

