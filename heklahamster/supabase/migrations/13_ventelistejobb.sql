-- Hver natt: e-postadresser som har stått på ventelisten i mer enn ett år, slettes. Kjøres bare hos Supabase, der pg_cron finnes.
select cron.schedule('hh-venteliste', '27 2 * * *', $$ delete from hh.waitlist where created_at < now() - interval '1 year' $$);
