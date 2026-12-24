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

-- The IPO / grey market feed (SPEC 3.17), twice a day: 9:41 am and 6:11 pm IST.
-- Already ran this file before? Run just this block (the secret is already in Vault).
select cron.schedule(
  'dinacharya-ipos',
  '11 4,12 * * *',
  $$
  select net.http_post(
    url := '<API_URL>/api/cron/ipos',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (
        select decrypted_secret from vault.decrypted_secrets where name = 'dinacharya_cron_secret'
      ),
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 120000
  );
  $$
);

-- Focus timer: "Focus done" / "Break over" pushes, even with the phone locked (SPEC 3.14).
-- Every 15 seconds the database checks for a due alarm and only then calls the API, so
-- Vercel sees a request only when a session or break actually ends.
-- Already ran this file before? Run just this block (the secret is already in Vault).
select cron.schedule(
  'dinacharya-focus-alarms',
  '15 seconds',
  $$
  select net.http_post(
    url := '<API_URL>/api/cron/alarms',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (
        select decrypted_secret from vault.decrypted_secrets where name = 'dinacharya_cron_secret'
      ),
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 15000
  )
  where exists (select 1 from public.focus_alarms where fire_at <= now() + interval '5 seconds');
  $$
);

-- The 15-second job logs every run: keep a day of history.
select cron.schedule(
  'dinacharya-cron-history',
  '23 * * * *',
  $$ delete from cron.job_run_details where end_time < now() - interval '1 day'; $$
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

-- To stop: select cron.unschedule('dinacharya-reminders'); select cron.unschedule('dinacharya-ipos');
-- select cron.unschedule('dinacharya-focus-alarms'); select cron.unschedule('dinacharya-cron-history');
-- select cron.unschedule('dinacharya-cleanup');
