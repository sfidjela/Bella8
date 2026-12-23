-- Startverdier, innlogging, utsending av e-post, fil-bøtter og nattlig rydding.

-- ---------- Innlogging i verkstedet ----------
-- Supabase Auth oppbevarer passordene. Når et passord er godkjent, lager vi en egen økt som kan stenges med en gang.
create table hh.sessions (
  token_hash text primary key,                  -- sha256. Selve nøkkelen finnes bare i nettleseren.
  user_id    uuid not null references hh.staff(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table hh.sessions enable row level security;

create function hh.sha(t text) returns text language sql immutable as $$ select encode(extensions.digest(coalesce(t, ''), 'sha256'), 'hex') $$;

create function hh.session_start(p_user uuid) returns text language plpgsql as $$
declare t text := hh.new_token() || hh.new_token();
begin
  if not exists (select 1 from hh.staff where user_id = p_user and active) then perform hh.fail('ingen_tilgang', 'Du har ikke tilgang lenger.'); end if;
  insert into hh.sessions (token_hash, user_id, expires_at) values (hh.sha(t), p_user, now() + interval '30 days');
  return t;
end $$;
-- Forlenges når den er i bruk, så ingen kastes ut midt i arbeidsdagen.
create function hh.session_user(p_token text) returns uuid language plpgsql as $$
declare s hh.sessions;
begin
  select x.* into s from hh.sessions x join hh.staff f on f.user_id = x.user_id and f.active where x.token_hash = hh.sha(p_token) and x.expires_at > now();
  if not found then return null; end if;
  if s.expires_at < now() + interval '29 days' then update hh.sessions set expires_at = now() + interval '30 days' where token_hash = s.token_hash; end if;
  return s.user_id;
end $$;
create function hh.session_end(p_token text) returns void language sql as $$ delete from hh.sessions where token_hash = hh.sha(p_token) $$;

-- Mister noen tilgangen, stenges øktene med en gang.
create function hh.staff_closed() returns trigger language plpgsql as $$
begin if not new.active then delete from hh.sessions where user_id = new.user_id; end if; return new; end $$;
create trigger staff_closed after update of active on hh.staff for each row execute function hh.staff_closed();

create function hh.me(p_token text) returns jsonb language sql as $$ select hh.staff_by_user(hh.session_user(p_token)) $$;
create function hh.admin_by_session(p_token text, p_handling text, p jsonb) returns jsonb language plpgsql as $$
declare u uuid := hh.session_user(p_token);
begin
  if u is null then perform hh.fail('logg_inn', 'Du er logget ut. Logg inn igjen.'); end if;
  return hh.admin(u, p_handling, p);
end $$;
create function hh.login_name(p_epost text) returns uuid language sql stable as $$ select user_id from hh.staff where email = lower(btrim(p_epost)) and active $$;

-- Bare nettsiden vår kjenner døren til serverfunksjonen. Her ligger kontrollsummen, ikke hemmeligheten.
create function hh.door_ok(p text) returns boolean language sql stable as $$ select coalesce(hh.sha(p) = (hh.setting('dor') #>> '{}'), false) $$;

-- ---------- E-post som sendes av seg selv, når en avsender er koblet til ----------
create function hh.mail_take(p_antall int default 10) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  with neste as (select id from hh.messages where status = 'klar' and channel = 'epost' and created_at > now() - interval '2 days'   -- kobles e-post til senere, skal ikke gamle meldinger gå ut
      and (tried_at is null or tried_at < now() - interval '10 minutes') order by created_at limit p_antall for update skip locked),
    tatt as (update hh.messages m set tried_at = now() from neste where m.id = neste.id returning m.id, m.recipient, m.subject, m.body)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'til', recipient, 'emne', subject, 'tekst', body)), '[]') into r from tatt;
  return r;
end $$;
alter table hh.messages add column tried_at timestamptz;
create function hh.mail_done(p_id uuid, p_feil text) returns void language plpgsql as $$
declare m hh.messages;
begin
  update hh.messages set status = case when p_feil is null then 'sendt' else status end, sent_at = case when p_feil is null then now() end, auto = p_feil is null, error = left(p_feil, 300)
    where id = p_id returning * into m;
  if p_feil is null then perform hh.log(m.order_id, null, 'melding', 'E-post sendt til kjøperen'); end if;
end $$;

-- ---------- Innstillinger ----------
insert into hh.settings (key, value) values
  ('priser', '{"hamster": 449, "brodering": 0, "frakt": 0}'),       -- besluttet 23.12.2026: alt inkludert
  ('levering', '{"virkedager": 5}'),
  ('storrelse_cm', '12'),
  ('butikk', '{"apen": true, "melding": "", "maks": null}'),
  ('betaling', '{"aktiv": false}'),                                 -- slås på når avtalen er godkjent. Til da er alt prøvebestillinger.
  ('firma', '{"navn": "", "orgnr": "", "mva": false, "adresse": "", "postnr": "", "sted": "", "epost": "", "telefon": ""}'),
  ('forslag_varm', '["Glad i deg", "Du er savnet", "Takk for deg", "God bedring", "Heia deg", "Klem fra meg"]'),
  ('forslag_frekk', '["Din lille idiot", "Hvorfor?", "Du vet hva du gjorde", "Unnskyld", "Gratulerer, antar vi", "Dette er din feil", "Det var ikke meg"]'),
  ('lagring', '{"adresseDager": null, "hilsenDager": null}'),       -- tomt = ikke bestemt, ingenting slettes av seg selv
  ('nettsted', '"https://heklahamster-demo.netlify.app"'),
  ('dor', '""'),
  ('rydd', to_jsonb(hh.new_token()));

-- ---------- Hamsterne som eksempler ----------
insert into hh.hamsters (id, name, sort, built_in) values
  ('skjev', 'Skjevehamsteren', 10, true), ('polse', 'Pølsehamsteren', 20, true), ('glis', 'Glishamsteren', 30, true), ('stripe', 'Stripehamsteren', 40, true),
  ('lang', 'Langhamsteren', 50, true), ('tann', 'Tannhamsteren', 60, true), ('banan', 'Bananhamsteren', 70, true), ('bust', 'Bustehamsteren', 80, true),
  ('klump', 'Klumphamsteren', 90, true), ('rest', 'Resthamsteren', 100, true), ('feit', 'Tjukkhamsteren', 110, true), ('trott', 'Trøtthamsteren', 120, true);

-- ---------- Meldingene ----------
insert into hh.templates (kind, brand, channel, subject, body) values
('bekreftelse', 'varm', 'epost', 'Takk for bestillingen, {{ordre}}', E'Hei!\n\nTakk for at du tenker på {{mottaker}}.\n\n{{hamster}} hekles for seg. {{ord}}\n\n{{sendes}}\n\nPris: {{sum}}, alt inkludert.\n\nHer kan du følge med, og rette opp hvis noe ble feil:\n{{bestillingslenke}}\n\nHilsen oss i Heklahamster'),
('bekreftelse', 'frekk', 'epost', 'Saken er i gang, {{ordre}}', E'Hei!\n\n{{mottaker}} vet ingenting ennå.\n\n{{hamster}} hekles for seg. {{ord}}\n\n{{sendes}}\n\nPris: {{sum}}, alt inkludert.\n\nAngrer du på ordene, kan du endre dem til vi begynner å brodere:\n{{bestillingslenke}}\n\nHilsen Heklahamster'),
('spor_adresse', 'varm', 'sms', '', 'Hei! Noen tenker på deg og vil sende deg en liten pakke fra Heklahamster.no. Hvor skal den? Skriv adressen din her: {{adresselenke}}'),
('spor_adresse', 'frekk', 'sms', '', 'Hei! Noen vil sende deg en liten pakke fra Heklahamster.no. Vi har ikke lov å si hvem. Hvor skal den? Skriv adressen din her: {{adresselenke}}'),
('purring_adresse', 'varm', 'sms', '', 'Hei igjen! Den lille pakken din venter hos Heklahamster.no. Vi mangler bare adressen: {{adresselenke}}'),
('purring_adresse', 'frekk', 'sms', '', 'Hei igjen! Pakken din står fortsatt her og ser på oss. Vi mangler bare adressen: {{adresselenke}}'),
('sendt', 'varm', 'epost', 'Nå er den på vei til {{fornavn}}', E'Hei!\n\nHamsteren er pakket og sendt til {{mottaker}}.\n\n{{sporing}}\n\nHilsenen din ligger bak QR-koden den har rundt halsen.\n\nHilsen oss i Heklahamster'),
('sendt', 'frekk', 'epost', 'Den har forlatt åstedet', E'Hei!\n\nHamsteren er sendt til {{mottaker}}. Nå er det bare å late som ingenting.\n\n{{sporing}}\n\nHilsenen din ligger bak QR-koden den har rundt halsen.\n\nHilsen Heklahamster'),
('avbestilt', 'varm', 'epost', 'Bestillingen {{ordre}} er avbestilt', E'Hei!\n\nBestillingen {{ordre}} er avbestilt, og ingen hamster blir sendt til {{mottaker}}.\n\nHar du betalt, får du pengene tilbake.\n\nHilsen oss i Heklahamster'),
('avbestilt', 'frekk', 'epost', 'Saken {{ordre}} er henlagt', E'Hei!\n\nBestillingen {{ordre}} er avbestilt, og ingen hamster blir sendt til {{mottaker}}.\n\nHar du betalt, får du pengene tilbake.\n\nHilsen Heklahamster');

update hh.templates set orig_subject = subject, orig_body = body;

-- ---------- Fil-bøttene ----------
-- hilsener: privat, bare korte signerte lenker. bilder: åpen, bildene som vises på nettsiden.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('hilsener', 'hilsener', false, 52428800, array['audio/*', 'video/*']),
  ('bilder', 'bilder', true, 6291456, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

revoke execute on all functions in schema hh from public;
