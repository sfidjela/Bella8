-- Venteliste: folk legger igjen e-posten sin på døra, og får beskjed når butikken åpner. 24. desember 2026.
-- Uavhengig av 10 og 11 (betaling), så den kan kjøres før dem.

create table if not exists hh.waitlist (
  email      text primary key check (char_length(email) <= 254),
  brand      text not null check (brand in ('varm', 'frekk')),
  source     text not null default '' check (source ~ '^[a-z0-9-]{0,30}$'),      -- hvilken post eller annonse lenken sto i, fra ?fra= i adressen
  created_at timestamptz not null default now()
);
alter table hh.waitlist enable row level security;

create or replace function hh.waitlist_email(p text) returns text language plpgsql immutable as $$
declare e text := lower(hh.line(p));
begin
  if e is null or char_length(e) > 254 or e !~ '^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$' then perform hh.fail('mangler', 'Sjekk e-postadressen. Den skal se ut som navn@eksempel.no.', 'epost'); end if;
  return e;
end $$;

-- Svarer det samme enten adressen sto der fra før eller ikke, så ingen kan finne ut hvem som står på listen.
create or replace function hh.waitlist_join(p jsonb) returns void language sql as $$
  insert into hh.waitlist (email, brand, source) values (hh.waitlist_email(p ->> 'epost'), case when p ->> 'side' = 'frekk' then 'frekk' else 'varm' end,
    case when lower(p ->> 'fra') ~ '^[a-z0-9-]{1,30}$' then lower(p ->> 'fra') else '' end) on conflict (email) do nothing;
$$;
create or replace function hh.waitlist_leave(p jsonb) returns void language sql as $$
  delete from hh.waitlist where email = hh.waitlist_email(p ->> 'epost');
$$;

-- I Verkstedet, bare for eiere. «slett» tar bort de adressene siden viste, så ingen som kom til imens, forsvinner uten beskjed.
create or replace function hh.a_venteliste(p_token text, p jsonb) returns jsonb language plpgsql as $$
declare u uuid := hh.session_user(p_token);
begin
  if u is null then perform hh.fail('logg_inn', 'Du er logget ut. Logg inn igjen.'); end if;
  if not exists (select 1 from hh.staff s where s.user_id = u and s.active and s.role = 'eier') then
    perform hh.fail('ingen_tilgang', 'Det er det bare eieren som kan gjøre.'); end if;
  if p ? 'slett' then delete from hh.waitlist where email in (select jsonb_array_elements_text(p -> 'slett')); end if;
  return jsonb_build_object('venteliste', coalesce((select jsonb_agg(jsonb_build_object('epost', email, 'side', brand, 'fra', source, 'dato', (created_at at time zone 'Europe/Oslo')::date) order by created_at) from hh.waitlist), '[]'));
end $$;

revoke execute on all functions in schema hh from public;
