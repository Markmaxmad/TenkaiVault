-- ============================================================================
-- Tenkai Vault — Tabla `manga_prices` y políticas RLS para precios en vivo
-- ============================================================================

create table if not exists public.manga_prices (
  id uuid primary key default gen_random_uuid(),
  manga_id text not null,
  store_name text not null,
  product_url text not null,
  current_price numeric(10, 2) not null check (current_price >= 0),
  previous_price numeric(10, 2) check (previous_price is null or previous_price >= 0),
  currency text not null default 'USD',
  in_stock boolean not null default true,
  last_updated timestamptz not null default now(),
  constraint manga_prices_manga_store_unique unique (manga_id, store_name)
);

-- Índice para consultar tiendas ordenadas de menor a mayor precio por manga_id / ISBN
create index if not exists manga_prices_lookup_idx
  on public.manga_prices (manga_id, current_price asc);

-- Activar Row Level Security (RLS)
alter table public.manga_prices enable row level security;

-- Lectura pública para visitantes y usuarios autenticados
drop policy if exists "Lectura publica de manga_prices" on public.manga_prices;
create policy "Lectura publica de manga_prices"
  on public.manga_prices
  for select
  to anon, authenticated
  using (true);

-- Las inserciones, actualizaciones y borrados se realizan exclusivamente
-- desde la Edge Function usando SUPABASE_SERVICE_ROLE_KEY (omite RLS).
drop policy if exists "Usuarios autenticados insertan manga_prices" on public.manga_prices;
drop policy if exists "Usuarios autenticados actualizan manga_prices" on public.manga_prices;
drop policy if exists "Usuarios autenticados eliminan manga_prices" on public.manga_prices;
