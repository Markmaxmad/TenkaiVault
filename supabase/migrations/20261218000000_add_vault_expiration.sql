-- ============================================================================
-- Tenkai Vault — Retención de 30 días (1 mes) y renovación en `saved_mangas`
-- ============================================================================

-- 1. Asegurar tabla `saved_mangas` y columna `expires_at` (30 días por defecto)
create table if not exists public.saved_mangas (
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
  alter column expires_at set default (now() + interval '30 days'),
  alter column expires_at set not null;

-- 2. Índices para carga rápida por usuario y limpieza por expiración
create index if not exists saved_mangas_user_id_idx
  on public.saved_mangas (user_id, created_at desc);

create index if not exists saved_mangas_expires_at_idx
  on public.saved_mangas (user_id, expires_at asc);

-- 3. Asegurar RLS completo (SELECT, INSERT, UPDATE, DELETE) para usuarios autenticados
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

-- 4. Función opcional para limpiar automáticamente registros vencidos desde pg_cron
create or replace function public.cleanup_expired_saved_mangas()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  delete from public.saved_mangas
  where expires_at <= now();
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

-- Ejemplo opcional si activas pg_cron en Database -> Extensions:
-- select cron.schedule(
--   'tenkai-cleanup-expired-vault',
--   '0 4 * * *',
--   $$select public.cleanup_expired_saved_mangas();$$
-- );
