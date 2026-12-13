-- ============================================================================
-- Tenkai Vault — Garantizar tablas `saved_mangas` y `stock_alerts` con RLS
-- ============================================================================

-- 1. Tabla `saved_mangas` para guardar favoritos en "Mi Vault"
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

create index if not exists saved_mangas_user_id_idx
  on public.saved_mangas (user_id, created_at desc);

alter table public.saved_mangas enable row level security;

drop policy if exists "Usuarios ven sus propios mangas guardados" on public.saved_mangas;
create policy "Usuarios ven sus propios mangas guardados"
  on public.saved_mangas
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Usuarios guardan sus propios mangas" on public.saved_mangas;
create policy "Usuarios guardan sus propios mangas"
  on public.saved_mangas
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Usuarios actualizan sus propios mangas" on public.saved_mangas;
create policy "Usuarios actualizan sus propios mangas"
  on public.saved_mangas
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Usuarios eliminan sus propios mangas" on public.saved_mangas;
create policy "Usuarios eliminan sus propios mangas"
  on public.saved_mangas
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 2. Tabla `stock_alerts` para alertas de disponibilidad por correo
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

drop policy if exists "Cualquier visitante puede crear alerta de stock" on public.stock_alerts;
create policy "Cualquier visitante puede crear alerta de stock"
  on public.stock_alerts
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Usuarios autenticados gestionan sus alertas" on public.stock_alerts;
create policy "Usuarios autenticados gestionan sus alertas"
  on public.stock_alerts
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
