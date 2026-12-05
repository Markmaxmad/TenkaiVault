-- ============================================================================
-- Tenkai Vault — Esquema completo de `manga_prices`, tabla `admins`, trigger de
-- `previous_price` y políticas RLS estrictas para administración desde web.
--
-- CÓMO AGREGARTE COMO ADMINISTRADOR:
-- 1. Crea o inicia sesión con tu cuenta en Tenkai Vault (correo o Google).
-- 2. En Supabase Dashboard -> Authentication -> Users, copia tu User UID (UUID).
-- 3. Ejecuta esta consulta en el SQL Editor de Supabase:
--
--    INSERT INTO public.admins (user_id)
--    VALUES ('REEMPLAZA-CON-TU-USER-UUID')
--    ON CONFLICT (user_id) DO NOTHING;
-- ============================================================================

-- 1. Tabla de administradores autorizados
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.admins enable row level security;

drop policy if exists "Admins pueden verificar su propio acceso" on public.admins;
create policy "Admins pueden verificar su propio acceso"
  on public.admins
  for select
  to authenticated
  using (auth.uid() = user_id);

-- 2. Garantizar existencia de `manga_prices` y añadir columnas nuevas sin borrar datos
create table if not exists public.manga_prices (
  id uuid primary key default gen_random_uuid(),
  series_id text not null,
  series_title text,
  volume integer check (volume is null or volume >= 0),
  store_id text not null,
  medium text not null default 'physical' check (medium in ('physical', 'digital')),
  region text not null default 'ES' check (region in ('ES', 'MX', 'LATAM')),
  price numeric(10, 2) not null check (price >= 0),
  currency text not null default 'EUR' check (currency in ('EUR', 'MXN', 'USD', 'ARS', 'COP', 'CLP', 'PEN')),
  shipping_cost numeric(10, 2) check (shipping_cost is null or shipping_cost >= 0),
  in_stock boolean,
  product_url text,
  verified_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  previous_price numeric(10, 2) check (previous_price is null or previous_price >= 0)
);

alter table public.manga_prices
  add column if not exists series_id text,
  add column if not exists series_title text,
  add column if not exists volume integer,
  add column if not exists store_id text,
  add column if not exists medium text default 'physical',
  add column if not exists region text default 'ES',
  add column if not exists price numeric(10, 2),
  add column if not exists currency text default 'EUR',
  add column if not exists shipping_cost numeric(10, 2),
  add column if not exists in_stock boolean,
  add column if not exists product_url text,
  add column if not exists verified_at timestamptz default now(),
  add column if not exists updated_by uuid references auth.users(id) on delete set null,
  add column if not exists previous_price numeric(10, 2);

-- Relajar restricciones NOT NULL de columnas heredadas / opcionales
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'manga_prices' and column_name = 'manga_id'
  ) then
    execute 'alter table public.manga_prices alter column manga_id drop not null';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'manga_prices' and column_name = 'manga_slug'
  ) then
    execute 'alter table public.manga_prices alter column manga_slug drop not null';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'manga_prices' and column_name = 'volume_number'
  ) then
    execute 'alter table public.manga_prices alter column volume_number drop not null';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'manga_prices' and column_name = 'store_name'
  ) then
    execute 'alter table public.manga_prices alter column store_name drop not null';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'manga_prices' and column_name = 'current_price'
  ) then
    execute 'alter table public.manga_prices alter column current_price drop not null';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'manga_prices' and column_name = 'buy_url'
  ) then
    execute 'alter table public.manga_prices alter column buy_url drop not null';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'manga_prices' and column_name = 'last_updated'
  ) then
    execute 'alter table public.manga_prices alter column last_updated drop not null';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'manga_prices' and column_name = 'updated_at'
  ) then
    execute 'alter table public.manga_prices alter column updated_at drop not null';
  end if;
end $$;

alter table public.manga_prices
  alter column product_url drop not null,
  alter column in_stock drop not null,
  alter column in_stock drop default;

-- 3. Migrar datos existentes hacia las columnas normalizadas
do $$
declare
  has_manga_id boolean;
  has_manga_slug boolean;
  has_volume_number boolean;
  has_store_name boolean;
  has_current_price boolean;
  has_buy_url boolean;
  has_updated_at boolean;
  has_last_updated boolean;
begin
  select exists (select 1 from information_schema.columns where table_schema='public' and table_name='manga_prices' and column_name='manga_id') into has_manga_id;
  select exists (select 1 from information_schema.columns where table_schema='public' and table_name='manga_prices' and column_name='manga_slug') into has_manga_slug;
  select exists (select 1 from information_schema.columns where table_schema='public' and table_name='manga_prices' and column_name='volume_number') into has_volume_number;
  select exists (select 1 from information_schema.columns where table_schema='public' and table_name='manga_prices' and column_name='store_name') into has_store_name;
  select exists (select 1 from information_schema.columns where table_schema='public' and table_name='manga_prices' and column_name='current_price') into has_current_price;
  select exists (select 1 from information_schema.columns where table_schema='public' and table_name='manga_prices' and column_name='buy_url') into has_buy_url;
  select exists (select 1 from information_schema.columns where table_schema='public' and table_name='manga_prices' and column_name='updated_at') into has_updated_at;
  select exists (select 1 from information_schema.columns where table_schema='public' and table_name='manga_prices' and column_name='last_updated') into has_last_updated;

  if has_manga_slug or has_manga_id then
    execute format(
      $sql$
        update public.manga_prices
        set
          series_id = coalesce(
            nullif(series_id, ''),
            %s,
            %s,
            'unknown-series'
          ),
          volume = coalesce(
            volume,
            %s
          ),
          store_id = coalesce(
            nullif(store_id, ''),
            case
              when lower(coalesce(%s, '')) like '%%amazon%%es%%' then 'amazon-es'
              when lower(coalesce(%s, '')) like '%%amazon%%mx%%' then 'amazon-mx'
              when lower(coalesce(%s, '')) like '%%amazon%%' then 'amazon-global'
              when lower(coalesce(%s, '')) like '%%casa del libro%%' then 'casa-del-libro'
              when lower(coalesce(%s, '')) like '%%norma%%' then 'norma-comics'
              when lower(coalesce(%s, '')) like '%%fnac%%' then 'fnac-es'
              when lower(coalesce(%s, '')) like '%%panini%%mex%%' then 'panini-mx'
              when lower(coalesce(%s, '')) like '%%panini%%' then 'panini-es'
              when lower(coalesce(%s, '')) like '%%mercado%%' then 'mercado-libre'
              when lower(coalesce(%s, '')) like '%%buscalibre%%' then 'buscalibre'
              when lower(coalesce(%s, '')) like '%%kindle%%' then 'kindle'
              when lower(coalesce(%s, '')) like '%%kobo%%' then 'kobo'
              when lower(coalesce(%s, '')) like '%%google%%' then 'google-play-books'
              else coalesce(nullif(regexp_replace(lower(coalesce(%s, 'store')), '[^a-z0-9]+', '-', 'g'), ''), 'amazon-es')
            end
          ),
          price = coalesce(price, %s, 0),
          product_url = coalesce(nullif(product_url, ''), %s),
          verified_at = coalesce(verified_at, %s, %s, now()),
          medium = case
            when medium in ('physical', 'digital') then medium
            when lower(coalesce(store_id, %s, '')) ~ '(kindle|kobo|google-play-books|google play|ebook)' then 'digital'
            else 'physical'
          end,
          currency = case
            when upper(coalesce(currency, '')) in ('EUR', 'MXN', 'USD', 'ARS', 'COP', 'CLP', 'PEN') then upper(currency)
            else 'EUR'
          end,
          region = case
            when upper(coalesce(region, '')) in ('ES', 'MX', 'LATAM') then upper(region)
            when upper(coalesce(currency, '')) = 'EUR' then 'ES'
            when upper(coalesce(currency, '')) = 'MXN' then 'MX'
            else 'LATAM'
          end
      $sql$,
      case when has_manga_slug then 'nullif(manga_slug, '''')' else 'null' end,
      case when has_manga_id then 'nullif(regexp_replace(manga_id, ''-\d+$'', ''''), '''')' else 'null' end,
      case when has_volume_number then 'volume_number' else 'null' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_store_name then 'store_name' else '''''' end,
      case when has_current_price then 'current_price' else 'null' end,
      case when has_buy_url then 'nullif(buy_url, '''')' else 'null' end,
      case when has_updated_at then 'updated_at' else 'null' end,
      case when has_last_updated then 'last_updated' else 'null' end,
      case when has_store_name then 'store_name' else '''''' end
    );
  end if;
end $$;

update public.manga_prices
set
  series_id = coalesce(nullif(series_id, ''), 'unknown-series'),
  store_id = coalesce(nullif(store_id, ''), 'amazon-es'),
  medium = case when medium in ('physical', 'digital') then medium else 'physical' end,
  region = case when region in ('ES', 'MX', 'LATAM') then region else 'ES' end,
  price = coalesce(price, 0),
  currency = case when upper(coalesce(currency, '')) in ('EUR', 'MXN', 'USD', 'ARS', 'COP', 'CLP', 'PEN') then upper(currency) else 'EUR' end,
  verified_at = coalesce(verified_at, now());

alter table public.manga_prices
  alter column series_id set not null,
  alter column store_id set not null,
  alter column medium set not null,
  alter column medium set default 'physical',
  alter column region set not null,
  alter column region set default 'ES',
  alter column price set not null,
  alter column currency set not null,
  alter column currency set default 'EUR',
  alter column verified_at set not null,
  alter column verified_at set default now();

-- 4. Restricciones CHECK actualizadas
alter table public.manga_prices drop constraint if exists manga_prices_volume_check;
alter table public.manga_prices add constraint manga_prices_volume_check
  check (volume is null or volume >= 0);

alter table public.manga_prices drop constraint if exists manga_prices_medium_check;
alter table public.manga_prices add constraint manga_prices_medium_check
  check (medium in ('physical', 'digital'));

alter table public.manga_prices drop constraint if exists manga_prices_region_check;
alter table public.manga_prices add constraint manga_prices_region_check
  check (region in ('ES', 'MX', 'LATAM'));

alter table public.manga_prices drop constraint if exists manga_prices_price_check;
alter table public.manga_prices add constraint manga_prices_price_check
  check (price >= 0);

alter table public.manga_prices drop constraint if exists manga_prices_currency_check;
alter table public.manga_prices add constraint manga_prices_currency_check
  check (currency in ('EUR', 'MXN', 'USD', 'ARS', 'COP', 'CLP', 'PEN'));

alter table public.manga_prices drop constraint if exists manga_prices_shipping_cost_check;
alter table public.manga_prices add constraint manga_prices_shipping_cost_check
  check (shipping_cost is null or shipping_cost >= 0);

alter table public.manga_prices drop constraint if exists manga_prices_previous_price_check;
alter table public.manga_prices add constraint manga_prices_previous_price_check
  check (previous_price is null or previous_price >= 0);

-- 5. Reemplazar restricciones únicas antiguas por la clave única definitiva
alter table public.manga_prices drop constraint if exists manga_prices_manga_store_unique;
alter table public.manga_prices drop constraint if exists manga_prices_slug_volume_store_unique;
alter table public.manga_prices drop constraint if exists manga_prices_offer_unique;
drop index if exists public.manga_prices_slug_volume_store_idx;

-- Limpiar posibles duplicados previos antes de crear la restricción única
delete from public.manga_prices a
using public.manga_prices b
where a.ctid < b.ctid
  and a.series_id = b.series_id
  and a.volume is not distinct from b.volume
  and a.store_id = b.store_id
  and a.medium = b.medium
  and a.region = b.region;

alter table public.manga_prices
  add constraint manga_prices_offer_unique
  unique nulls not distinct (series_id, volume, store_id, medium, region);

create index if not exists manga_prices_series_lookup_idx
  on public.manga_prices (series_id, volume, region, medium, price asc);

-- 6. Trigger para guardar automáticamente `previous_price` al actualizar el precio
--    y mantener `updated_by` y los campos normalizados.
create or replace function public.manga_prices_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.series_id := trim(new.series_id);
  new.store_id := trim(new.store_id);
  new.currency := upper(trim(coalesce(new.currency, 'EUR')));
  new.verified_at := coalesce(new.verified_at, now());
  new.product_url := nullif(trim(coalesce(new.product_url, '')), '');

  if tg_op = 'UPDATE' then
    if new.price is distinct from old.price then
      new.previous_price := old.price;
    else
      new.previous_price := coalesce(new.previous_price, old.previous_price);
    end if;
    new.updated_by := coalesce(auth.uid(), new.updated_by, old.updated_by);
  else
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_manga_prices_before_write on public.manga_prices;
create trigger trg_manga_prices_before_write
  before insert or update on public.manga_prices
  for each row
  execute function public.manga_prices_before_write();

-- 7. Actualizar RPC por lotes para consultar una serie completa en una sola petición
drop function if exists public.get_manga_prices_by_series_ids(text[]);
create function public.get_manga_prices_by_series_ids(p_series_ids text[])
returns setof public.manga_prices
language sql
stable
security invoker
as $$
  select mp.*
  from public.manga_prices mp
  where coalesce(array_length(p_series_ids, 1), 0) > 0
    and mp.series_id = any(p_series_ids)
  order by mp.price asc nulls last;
$$;

grant execute on function public.get_manga_prices_by_series_ids(text[]) to anon, authenticated;

-- 8. Row Level Security (RLS): lectura pública; escritura SOLO para administradores en `public.admins`
alter table public.manga_prices enable row level security;

drop policy if exists "Lectura publica de manga_prices" on public.manga_prices;
drop policy if exists "Usuarios autenticados insertan manga_prices" on public.manga_prices;
drop policy if exists "Usuarios autenticados actualizan manga_prices" on public.manga_prices;
drop policy if exists "Usuarios autenticados eliminan manga_prices" on public.manga_prices;
drop policy if exists "Authenticated users can insert manga_prices" on public.manga_prices;
drop policy if exists "Authenticated users can update manga_prices" on public.manga_prices;
drop policy if exists "Authenticated users can delete manga_prices" on public.manga_prices;
drop policy if exists "Admins insertan manga_prices" on public.manga_prices;
drop policy if exists "Admins actualizan manga_prices" on public.manga_prices;
drop policy if exists "Admins eliminan manga_prices" on public.manga_prices;

create policy "Lectura publica de manga_prices"
  on public.manga_prices
  for select
  to anon, authenticated
  using (true);

create policy "Admins insertan manga_prices"
  on public.manga_prices
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.admins a
      where a.user_id = auth.uid()
    )
  );

create policy "Admins actualizan manga_prices"
  on public.manga_prices
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.admins a
      where a.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.admins a
      where a.user_id = auth.uid()
    )
  );

create policy "Admins eliminan manga_prices"
  on public.manga_prices
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.admins a
      where a.user_id = auth.uid()
    )
  );
