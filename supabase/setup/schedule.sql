-- Run once in the SQL editor, after the `cleanup` function is deployed.
--
-- 1. Settings > API keys: create a secret key named `cleanup`.
-- 2. Replace the two placeholders below. Do not commit the real key.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('https://YOUR_PROJECT_REF.supabase.co', 'project_url');
select vault.create_secret('YOUR_CLEANUP_SECRET_KEY', 'cleanup_key');

select cron.schedule('quick-share-cleanup', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets
            where name = 'project_url') || '/functions/v1/cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (select decrypted_secret from vault.decrypted_secrets
                 where name = 'cleanup_key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
$$);
