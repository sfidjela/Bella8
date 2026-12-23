-- Hver natt: slett opplastinger som aldri ble til en bestilling, og det innstillingen «lagring» sier skal bort.
-- Kjøres bare hos Supabase, der pg_cron og pg_net finnes. Lokalt kalles /rydd direkte.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('hh-rydd', '17 2 * * *', $$
  select net.http_post(
    url := 'https://wtfjeflnyuofarpopzjy.supabase.co/functions/v1/api/rydd',
    headers := jsonb_build_object('content-type', 'application/json', 'x-hh-rydd', hh.setting('rydd') #>> '{}'),
    body := '{}'::jsonb, timeout_milliseconds := 20000)
$$);
