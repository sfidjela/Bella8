-- Heklahamster: bestillinger, hilsener, hamstere og innhold.
-- Alt ligger i skjemaet «hh». Supabase sitt åpne REST-grensesnitt viser bare «public», så ingenting her kan
-- leses eller skrives utenfra. Eneste vei inn er serverfunksjonen «api» (supabase/functions/api).

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists hh;
revoke all on schema hh from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on schema hh from anon, authenticated;
  end if;
end $$;

-- ---------- De som jobber her ----------
create table hh.staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 60),
  email      text not null,
  role       text not null check (role in ('eier', 'verksted', 'hekler')),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  seen_at    timestamptz
);

-- Engangslenker: ny medarbeider, eller nytt passord til en som finnes (user_id satt).
create table hh.invites (
  id         uuid primary key default gen_random_uuid(),
  code_hash  text not null unique,              -- sha256. Selve koden lagres aldri.
  name       text not null default '',
  role       text not null check (role in ('eier', 'verksted', 'hekler')),
  user_id    uuid references hh.staff(user_id) on delete cascade,
  created_by uuid references hh.staff(user_id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz
);

-- E-poster som får lov å opprette bruker akkurat nå. Alle andre registreringer stoppes av en trigger.
create table hh.signup_ok (email text primary key, until timestamptz not null);

-- ---------- Innstillinger og innhold ----------
create table hh.settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

-- Bare tekster som er endret i CMS-et. Originalen står i HTML-en, merket med data-tekst="nøkkel".
create table hh.texts (
  brand      text not null check (brand in ('varm', 'frekk')),
  key        text not null check (key ~ '^[a-z0-9._-]{1,60}$'),
  value      text not null check (char_length(value) <= 2000),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (brand, key)
);

-- Eksemplene kunden velger mellom.
create table hh.hamsters (
  id         text primary key check (id ~ '^[a-z0-9-]{2,30}$'),
  name       text not null check (char_length(name) between 2 and 40),
  sort       integer not null default 100,
  active     boolean not null default true,
  built_in   boolean not null default false,    -- bildet ligger i assets/, målene i js/hamstere.js
  image_path text,                              -- ellers: fil i bøtta «bilder»
  cut_path   text,
  belly      jsonb,                             -- {x, y, w} i prosent av bildet
  width      numeric check (width between 0.3 and 1.5),
  tint       text,
  texts      jsonb not null default '{}',       -- {"varm": {"line": ""}, "frekk": {"line": "", "mark": "", "alibi": ""}}
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Bestillinger ----------
create sequence hh.order_no_seq start 1001;
create sequence hh.test_no_seq start 101;

create table hh.orders (
  id               uuid primary key default gen_random_uuid(),
  no               text not null unique,        -- HH-1001, eller TEST-101 for prøvebestillinger
  client_ref       uuid unique,                 -- lages i nettleseren: samme bestilling sendt to ganger gir én ordre
  brand            text not null check (brand in ('varm', 'frekk')),
  is_test          boolean not null default true,
  created_at       timestamptz not null default now(),

  hamster_id       text not null references hh.hamsters(id),
  embroidery       text not null default '' check (char_length(embroidery) <= 80),

  price_hamster    integer not null check (price_hamster >= 0),
  price_embroidery integer not null check (price_embroidery >= 0),
  price_shipping   integer not null check (price_shipping >= 0),
  price_total      integer generated always as (price_hamster + price_embroidery + price_shipping) stored,
  payment          text not null default 'test' check (payment in ('test', 'venter', 'betalt', 'refundert')),
  payment_ref      text,
  paid_at          timestamptz,

  buyer_email      text not null,
  buyer_token      text not null unique,        -- «min bestilling»
  recipient_name   text not null,
  recipient_phone  text,
  address          text,
  zip              text check (zip ~ '^\d{4}$'),
  city             text,
  address_token    text unique,                 -- satt når mottakeren skal skrive adressen selv
  address_at       timestamptz,

  ship_days        integer not null,
  due_date         date,                        -- tom til vi har en adresse
  hold             text,                        -- hvorfor den står på vent
  checked_at       timestamptz,
  made_at          timestamptz,
  stitched_at      timestamptz,
  packed_at        timestamptz,
  shipped_at       timestamptz,
  cancelled_at     timestamptz,
  cancel_reason    text,
  tracking         text,
  printed_at       timestamptz,
  assigned_to      uuid references hh.staff(user_id) on delete set null
);
create index orders_active on hh.orders (due_date) where shipped_at is null and cancelled_at is null;
create index orders_created on hh.orders (created_at desc);

-- Hilsenen ligger for seg selv, uten adresse og e-post.
create table hh.greetings (
  order_id      uuid primary key references hh.orders(id) on delete cascade,
  token         text not null unique,           -- 128 bit, det som står i QR-koden
  kind          text not null check (kind in ('tekst', 'lyd', 'video')),
  body          text not null default '' check (char_length(body) <= 2000),
  media_path    text,                           -- fil i den private bøtta «hilsener»
  media_type    text,
  reveal_sender boolean not null default false,
  sender_name   text not null default '',       -- alltid tom når avsenderen er hemmelig
  opened_at     timestamptz,                    -- første gang den ble åpnet etter at pakken var sendt
  reported_at   timestamptz,
  report_reason text,
  hidden_at     timestamptz
);

-- Filer kunden laster opp før bestillingen er sendt.
create table hh.uploads (
  id         uuid primary key default gen_random_uuid(),
  path       text not null unique,
  kind       text not null check (kind in ('lyd', 'video')),
  created_at timestamptz not null default now(),
  order_id   uuid references hh.orders(id) on delete set null
);

-- Hver eneste hamster som er laget. Kan tas fra hylla til en bestilling, og vises på nettsiden.
create table hh.made (
  id         uuid primary key default gen_random_uuid(),
  no         integer generated always as identity unique,
  hamster_id text references hh.hamsters(id) on delete set null,
  name       text not null default '' check (char_length(name) <= 40),
  maker      text not null default '' check (char_length(maker) <= 40),   -- bare internt
  note       text not null default '' check (char_length(note) <= 500),
  image_path text,
  published  boolean not null default false,
  order_id   uuid unique references hh.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  created_by uuid references hh.staff(user_id) on delete set null
);

-- ---------- Meldinger og logg ----------
create table hh.templates (
  kind    text not null,
  brand   text not null check (brand in ('varm', 'frekk')),
  channel text not null check (channel in ('epost', 'sms')),
  subject text not null default '',
  body    text not null,
  orig_subject text not null default '',        -- slik den var fra starten, så eieren kan gå tilbake
  orig_body    text not null default '',
  primary key (kind, brand)
);

create table hh.messages (
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references hh.orders(id) on delete cascade,
  kind       text not null,
  channel    text not null check (channel in ('epost', 'sms')),
  recipient  text not null,
  subject    text not null default '',
  body       text not null,
  status     text not null default 'klar' check (status in ('klar', 'sendt', 'droppet')),
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  sent_by    uuid,
  auto       boolean not null default false,
  error      text
);
create index messages_order on hh.messages (order_id);
create index messages_ready on hh.messages (created_at) where status = 'klar';

create table hh.events (
  id       bigint generated always as identity primary key,
  order_id uuid not null references hh.orders(id) on delete cascade,
  at       timestamptz not null default now(),
  staff_id uuid,
  kind     text not null,
  text     text not null default ''
);
create index events_order on hh.events (order_id, at);

-- Bremse mot misbruk: antall forsøk per nøkkel og tidsvindu.
create table hh.hits (key text not null, win timestamptz not null, n integer not null default 1, primary key (key, win));

-- Dobbel sikring: ingen policyer betyr ingen tilgang, selv om skjemaet skulle bli synlig ved en feil.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'hh' loop
    execute format('alter table hh.%I enable row level security', t);
  end loop;
end $$;
