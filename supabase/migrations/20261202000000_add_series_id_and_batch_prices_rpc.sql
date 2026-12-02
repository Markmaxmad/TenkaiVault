-- ============================================================================
-- Tenkai Vault — Columna `series_id` y RPC de consulta en lote por `series_id`
-- ============================================================================

alter table if exists public.manga_prices
  add column if not exists series_id text;

-- Poblar `series_id` automáticamente en registros existentes si está vacío
update public.manga_prices
set series_id = case
  when manga_id ~ '^catalog-\d+$' then manga_id
  when manga_id ~ '^catalog-\d+-\d+$' then regexp_replace(manga_id, '-\d+$', '')
  when manga_id ~ '^.+-\d+$' then regexp_replace(manga_id, '-\d+$', '')
  else manga_id
end
where series_id is null;

-- Índice compuesto para acelerar consultas en lote por series_id ordenadas por precio
create index if not exists manga_prices_series_id_idx
  on public.manga_prices (series_id, manga_id, current_price asc);

-- Función RPC de Supabase para consultar todos los precios de múltiples series
-- en una única llamada de red.
create or replace function public.get_manga_prices_by_series_ids(p_series_ids text[])
returns setof public.manga_prices
language sql
stable
security invoker
as $$
  select mp.*
  from public.manga_prices mp
  where coalesce(array_length(p_series_ids, 1), 0) > 0
    and (
      mp.series_id = any(p_series_ids)
      or mp.manga_id = any(p_series_ids)
      or exists (
        select 1
        from unnest(p_series_ids) as sid
        where sid <> ''
          and mp.manga_id like sid || '-%'
      )
    )
  order by mp.current_price asc;
$$;

grant execute on function public.get_manga_prices_by_series_ids(text[]) to anon, authenticated;
