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

-- Inserción / actualización / borrado restringido a usuarios autenticados
-- (La Edge Function con SUPABASE_SERVICE_ROLE_KEY omite RLS de forma segura)
drop policy if exists "Usuarios autenticados insertan manga_prices" on public.manga_prices;
create policy "Usuarios autenticados insertan manga_prices"
  on public.manga_prices
  for insert
  to authenticated
  with check (auth.role() = 'authenticated');

drop policy if exists "Usuarios autenticados actualizan manga_prices" on public.manga_prices;
create policy "Usuarios autenticados actualizan manga_prices"
  on public.manga_prices
  for update
  to authenticated
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

drop policy if exists "Usuarios autenticados eliminan manga_prices" on public.manga_prices;
create policy "Usuarios autenticados eliminan manga_prices"
  on public.manga_prices
  for delete
  to authenticated
  using (auth.role() = 'authenticated');

-- ============================================================================
-- Datos de ejemplo opcionales para probar la detección de bajada de precio
-- ============================================================================
insert into public.manga_prices (
  manga_id,
  store_name,
  product_url,
  current_price,
  previous_price,
  currency,
  in_stock,
  last_updated
) values
  (
    'catalog-1',
    'Amazon',
    'https://www.amazon.com/s?k=One+Piece+Vol+1+Manga',
    9.49,
    11.99,
    'USD',
    true,
    now() - interval '2 hours'
  ),
  (
    'catalog-1',
    'Crunchyroll',
    'https://store.crunchyroll.com/search?q=One+Piece+Vol+1+Manga',
    10.25,
    11.99,
    'USD',
    true,
    now() - interval '2 hours'
  ),
  (
    'catalog-1',
    'Buscalibre',
    'https://www.buscalibre.com/libros/search?q=One+Piece+1+Manga',
    11.80,
    null,
    'USD',
    true,
    now() - interval '4 hours'
  ),
  (
    'blue-lock-1',
    'Amazon',
    'https://www.amazon.com/s?k=Blue+Lock+Vol+1+Manga',
    10.95,
    12.99,
    'USD',
    true,
    now() - interval '1 hour'
  ),
  (
    'blue-lock-1',
    'Buscalibre',
    'https://www.buscalibre.com/libros/search?q=Blue+Lock+1+Manga',
    12.40,
    null,
    'USD',
    true,
    now() - interval '3 hours'
  )
on conflict (manga_id, store_name) do nothing;
