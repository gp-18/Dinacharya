-- Reminders every 5 minutes (SPEC 9). Run once in the Supabase SQL editor.
-- Replace <API_URL> with the api project's URL (e.g. https://dinacharya-api.vercel.app)
-- and <CRON_SECRET> with the same value as the API's CRON_SECRET.
-- The secret is kept in Vault, not in the job text.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<CRON_SECRET>', 'dinacharya_cron_secret');

select cron.schedule(
  'dinacharya-reminders',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := '<API_URL>/api/cron/reminders',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (
        select decrypted_secret from vault.decrypted_secrets where name = 'dinacharya_cron_secret'
      ),
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 25000
  );
  $$
);

-- Keep the de-dupe tables small.
select cron.schedule(
  'dinacharya-cleanup',
  '17 3 * * *',
  $$
  delete from public.telegram_updates where received_at < now() - interval '7 days';
  delete from public.telegram_link_codes where expires_at < now();
  delete from public.notification_log where created_at < now() - interval '90 days';
  $$
);

-- To stop: select cron.unschedule('dinacharya-reminders'); select cron.unschedule('dinacharya-cleanup');
