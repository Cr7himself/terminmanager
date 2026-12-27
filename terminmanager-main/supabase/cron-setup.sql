-- Vorher in Supabase → Project Settings → Vault drei Secrets anlegen:
-- project_url = https://DEIN-PROJEKT.supabase.co
-- cron_secret = exakt derselbe zufällige Wert wie CRON_SECRET der Edge Function
-- service_role_key = dein service_role key (NUR Vault, niemals im Frontend)
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule(jobid) from cron.job where jobname='terminmanager-reminders-every-minute';
select cron.schedule('terminmanager-reminders-every-minute','* * * * *', $$
 select net.http_post(
  url := (select decrypted_secret from vault.decrypted_secrets where name='project_url') || '/functions/v1/dispatch-reminders',
  headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='cron_secret'),'Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='service_role_key')),
  body := '{}'::jsonb
 );
$$);
