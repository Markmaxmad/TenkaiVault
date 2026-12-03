-- ============================================================================
-- Tenkai Vault — Compatibilidad de `manga_prices` con `manga_slug`,
-- `volume_number`, `buy_url` y `updated_at` (sin perder datos previos)
-- ============================================================================

create table if not exists public.manga_prices (
  id uuid primary key default gen_random_uuid(),
  manga_slug text not null,
  volume_number integer not null default 1 check (volume_number >= 0),
  store_name text not null,
  current_price numeric(10, 2) not null check (current_price >= 0),
  previous_price numeric(10, 2) check (previous_price is null or previous_price >= 0),
  currency text not null default 'USD',
  buy_url text not null,
  updated_at timestamptz not null default now(),
  constraint manga_prices_slug_volume_store_unique unique (manga_slug, volume_number, store_name)
);

alter table public.manga_prices
  add column if not exists manga_slug text,
  add column if not exists volume_number integer not null default 1,
  add column if not exists buy_url text,
  add column if not exists updated_at timestamptz not null default now();

-- Rellenar columnas nuevas desde el esquema previo si existía `manga_id` / `product_url` / `last_updated`
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'manga_prices'
      and column_name = 'manga_id'
  ) then
    execute $sql$
      update public.manga_prices
      set
        manga_slug = coalesce(
          nullif(manga_slug, ''),
          nullif(series_id, ''),
          case
            when manga_id ~ '^.+-\d+$' then regexp_replace(manga_id, '-\d+$', '')
            else manga_id
          end
        ),
        volume_number = case
          when manga_id ~ '^.+-\d+$' then greatest(0, (regexp_replace(manga_id, '^.*-(\d+)$', '\1'))::integer)
          else coalesce(volume_number, 1)
        end,
        buy_url = coalesce(nullif(buy_url, ''), product_url),
        updated_at = coalesce(updated_at, last_updated, now())
      where manga_slug is null
         or manga_slug = ''
         or buy_url is null
         or buy_url = ''
    $sql$;
  end if;
end $$;

create unique index if not exists manga_prices_slug_volume_store_idx
  on public.manga_prices (manga_slug, volume_number, store_name);

create index if not exists manga_prices_slug_price_idx
  on public.manga_prices (manga_slug, current_price asc);

alter table public.manga_prices enable row level security;

drop policy if exists "Lectura publica de manga_prices" on public.manga_prices;
create policy "Lectura publica de manga_prices"
  on public.manga_prices
  for select
  to anon, authenticated
  using (true);
