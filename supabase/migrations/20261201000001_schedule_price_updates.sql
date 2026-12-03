-- ============================================================================
-- Tenkai Vault — Programación automática diaria (3:00 AM UTC) para actualizar
-- los 50 títulos del catálogo mediante la Edge Function `update-manga-prices`.
-- Antes de ejecutar en producción, reemplaza <TU_PROJECT_REF> y
-- <TU_SERVICE_ROLE_KEY> (o usa Supabase Vault para obtenerlos de forma segura).
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Evitar duplicados si la migración se vuelve a ejecutar
select cron.unschedule(jobid)
from cron.job
where jobname = 'update-manga-prices-daily-3am';

-- Ejecutar actualización masiva todos los días a las 03:00 AM (UTC)
select cron.schedule(
  'update-manga-prices-daily-3am',
  '0 3 * * *',
  $$
  select net.http_post(
    url := 'https://<TU_PROJECT_REF>.supabase.co/functions/v1/update-manga-prices',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <TU_SERVICE_ROLE_KEY>'
    ),
    body := '{"mode": "batch_all"}'::jsonb
  ) as request_id;
  $$
);
