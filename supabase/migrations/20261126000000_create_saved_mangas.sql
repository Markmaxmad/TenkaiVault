-- Migración inicial de Tenkai Vault: tabla saved_mangas y políticas RLS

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

drop policy if exists "Usuarios eliminan sus propios mangas" on public.saved_mangas;
create policy "Usuarios eliminan sus propios mangas"
  on public.saved_mangas
  for delete
  to authenticated
  using (auth.uid() = user_id);
