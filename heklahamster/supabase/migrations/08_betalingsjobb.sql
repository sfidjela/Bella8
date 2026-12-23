-- Hvert tiende minutt: spør Vipps om betalinger vi ikke har hørt noe om, trekk det som er sendt, og slipp det som er avbestilt.
-- Kaller serveren bare når noe faktisk venter, og ellers én gang i timen når vi er koblet til Vipps, så vi ser at den går. Koster ingenting før det.
-- Kjøres bare hos Supabase, der pg_cron og pg_net finnes (lagt inn i 05). Lokalt kalles /betaling/sjekk direkte.
select cron.schedule('hh-betaling', '*/10 * * * *', $$
  select net.http_post(
    url := 'https://wtfjeflnyuofarpopzjy.supabase.co/functions/v1/api/betaling/sjekk',
    headers := jsonb_build_object('content-type', 'application/json', 'x-hh-rydd', hh.setting('rydd') #>> '{}'),
    body := '{}'::jsonb, timeout_milliseconds := 30000)
  where hh.payment_work()
$$);
