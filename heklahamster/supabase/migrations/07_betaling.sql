-- Betaling med Vipps. Alt er på plass her, men avslått: innstillingen «betaling» er {"aktiv": false} til en eier slår på i verkstedet.
-- En bestilling er betalt bare når serverfunksjonen har spurt Vipps og sett at pengene er reservert (hh.payment_seen).
-- Tilbakekomst, beskjed og jobb er bare tre grunner til å spørre.

-- ---------- Tabellene ----------
-- Ett forsøk på å betale. Beløp i øre, slik Vipps oppgir dem.
create table hh.payments (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references hh.orders(id) on delete cascade,
  ref           text not null unique check (ref ~ '^[a-zA-Z0-9-]{8,64}$'),   -- HH-1001-1a2b3c4d
  return_hash   text not null unique,             -- avtrykk av koden i returadressen. Gjelder i to timer.
  amount        integer not null check (amount >= 100),
  is_test       boolean not null,
  state         text not null default 'NY' check (state in ('NY', 'CREATED', 'AUTHORIZED', 'ABORTED', 'EXPIRED', 'TERMINATED')),
  authorized    integer not null default 0,
  cancelled     integer not null default 0,
  captured      integer not null default 0,
  refunded      integer not null default 0,
  redirect_url  text,
  psp_ref       text,
  created_at    timestamptz not null default now(),
  checked_at    timestamptz,                      -- sist vi spurte Vipps
  authorized_at timestamptz,
  captured_at   timestamptz,
  returned_at   timestamptz                       -- sluppet eller betalt tilbake
);
create index payments_order on hh.payments (order_id);
create index payments_open on hh.payments (created_at) where state in ('NY', 'CREATED');

-- Utboksen: penger som skal trekkes, eller slippes (betales tilbake hvis de alt er trukket).
create table hh.payment_jobs (
  id         uuid primary key default gen_random_uuid(),
  payment_id uuid not null references hh.payments(id) on delete cascade,
  kind       text not null check (kind in ('trekk', 'slipp')),
  tries      integer not null default 0,
  next_at    timestamptz not null default now(),
  taken_at   timestamptz,                         -- en server holder på med den
  done_at    timestamptz,
  error      text,
  created_at timestamptz not null default now()
);
create unique index payment_jobs_one on hh.payment_jobs (payment_id, kind) where done_at is null;

-- Adressen Vipps sender beskjeder til, og hemmeligheten vi fikk da vi koblet til. Bare én rad. Kommer aldri med i et svar.
create table hh.payment_hook (
  one        boolean primary key default true check (one),
  miljo      text not null check (miljo in ('test', 'drift')),
  msn_hash   text not null,
  hook_id    text not null,
  url        text not null,
  secret     text not null,
  created_at timestamptz not null default now()
);
alter table hh.payments enable row level security;
alter table hh.payment_jobs enable row level security;
alter table hh.payment_hook enable row level security;

alter table hh.orders add column content_hash text;      -- avtrykk av innholdet. Bare på bestillinger som skal betales.

-- ---------- Jobbene ----------
create function hh.job_add(p_payment uuid, p_kind text, p_vent interval default '0') returns void language sql as $$
  insert into hh.payment_jobs (payment_id, kind, next_at) values (p_payment, p_kind, now() + p_vent)
  on conflict (payment_id, kind) where done_at is null do nothing
$$;

-- Sendt: trekk. Avbestilt: slipp. Fem minutter til å angre seg på før det skjer. Slik slipper de som jobber her å tenke på penger.
create function hh.order_money() returns trigger language plpgsql as $$
declare b hh.payments;
begin
  if new.shipped_at is not distinct from old.shipped_at and new.cancelled_at is not distinct from old.cancelled_at then return new; end if;
  -- Den som aldri ble betalt, er bare et utkast. Blir den godkjent i Vipps likevel, slippes pengene, så den må ikke våkne igjen.
  if new.payment = 'venter' and old.cancelled_at is not null and new.cancelled_at is null then
    perform hh.fail('rekkefolge', 'Den ble aldri betalt, så den kan ikke tas opp igjen. Be kunden bestille på nytt.'); end if;
  if new.payment not in ('betalt', 'refundert') then return new; end if;
  select * into b from hh.payments where ref = new.payment_ref and order_id = new.id;
  if not found then return new; end if;
  if old.shipped_at is null and new.shipped_at is not null and new.payment = 'betalt' then
    perform hh.job_add(b.id, 'trekk', '5 minutes');
  elsif old.shipped_at is not null and new.shipped_at is null then
    delete from hh.payment_jobs where payment_id = b.id and kind = 'trekk' and done_at is null and (taken_at is null or taken_at < now() - interval '2 minutes');
  end if;
  if old.cancelled_at is null and new.cancelled_at is not null and new.payment = 'betalt' then
    perform hh.job_add(b.id, 'slipp', '5 minutes');
  elsif old.cancelled_at is not null and new.cancelled_at is null then
    if new.payment = 'refundert' or b.cancelled > 0 or b.refunded > 0 then
      perform hh.fail('refundert', 'Pengene er alt gitt tilbake til kunden, så avbestillingen kan ikke angres. Be kunden bestille på nytt.'); end if;
    if exists (select 1 from hh.payment_jobs where payment_id = b.id and kind = 'slipp' and tries > 0) then
      perform hh.fail('refundert', 'Pengene er på vei tilbake til kunden, så avbestillingen kan ikke angres. Be kunden bestille på nytt.'); end if;
    delete from hh.payment_jobs where payment_id = b.id and kind = 'slipp' and done_at is null;
  end if;
  return new;
end $$;
create trigger order_money after update of shipped_at, cancelled_at on hh.orders for each row execute function hh.order_money();

-- Tar jobber som skal gjøres nå, én per betaling om gangen. En server som falt ut, holder dem ikke lenger enn to minutter.
create function hh.jobs_take(p_miljo text, p_antall int default 5) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  with neste as (
      select j.id from hh.payment_jobs j join hh.payments b on b.id = j.payment_id
      where j.done_at is null and j.next_at <= now() and (j.taken_at is null or j.taken_at < now() - interval '2 minutes') and b.is_test = (p_miljo = 'test')
        and not exists (select 1 from hh.payment_jobs x where x.payment_id = j.payment_id and x.id <> j.id and x.done_at is null and (x.taken_at >= now() - interval '2 minutes' or (x.created_at, x.id) < (j.created_at, j.id)))
      order by j.next_at limit p_antall for update of j skip locked),
    tatt as (update hh.payment_jobs j set taken_at = now(), tries = tries + 1 from neste where j.id = neste.id returning j.id, j.kind, j.payment_id)
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'type', t.kind, 'ref', b.ref, 'ore', b.amount)), '[]') into r from tatt t join hh.payments b on b.id = t.payment_id;
  return r;
end $$;
-- Spørres rett før pengene trekkes: er den fortsatt sendt? «Sendt» kan være angret, og bestillingen avbestilt, etter at jobben ble tatt.
create function hh.job_ok(p_id uuid) returns boolean language plpgsql as $$
begin
  if exists (select 1 from hh.payment_jobs j join hh.payments b on b.id = j.payment_id join hh.orders o on o.id = b.order_id
      where j.id = p_id and j.done_at is null and o.shipped_at is not null and o.cancelled_at is null and o.payment = 'betalt') then return true; end if;
  delete from hh.payment_jobs where id = p_id and done_at is null;
  return false;
end $$;
create function hh.job_done(p_id uuid, p_feil text) returns void language plpgsql as $$
declare j hh.payment_jobs; b hh.payments;
begin
  -- Ble «Sendt» angret mens vi holdt på, og det ikke gikk å trekke, skal det ikke prøves igjen.
  if p_feil is not null and exists (select 1 from hh.payment_jobs x join hh.payments y on y.id = x.payment_id join hh.orders o on o.id = y.order_id where x.id = p_id and x.kind = 'trekk' and o.shipped_at is null) then
    delete from hh.payment_jobs where id = p_id; return; end if;
  update hh.payment_jobs set taken_at = null, error = left(p_feil, 300), done_at = case when p_feil is null then now() end,
    next_at = case when p_feil is null then next_at else now() + least(interval '10 minutes' * power(2, least(tries, 8) - 1), interval '1 day') end
    where id = p_id and done_at is null returning * into j;
  if not found then return; end if;
  select * into b from hh.payments where id = j.payment_id;
  if p_feil is null then
    perform hh.log(b.order_id, null, 'betaling', case when j.kind = 'trekk' then 'Pengene er trukket' when b.refunded > 0 then 'Pengene er betalt tilbake til kunden' else 'Reservasjonen er sluppet, og kunden er ikke trukket for noe' end);
  elsif j.tries = 1 then
    perform hh.log(b.order_id, null, 'betaling', case when j.kind = 'trekk' then 'Fikk ikke trukket pengene. ' else 'Fikk ikke gitt pengene tilbake. ' end || left(p_feil, 200));
  end if;
end $$;

-- ---------- Det som gjelder nå ----------
create function hh.pay_setting() returns table (aktiv boolean, prove boolean) language sql stable as $$
  select coalesce((v ->> 'aktiv')::boolean, false), coalesce((v ->> 'prove')::boolean, true) from (select hh.setting('betaling') v) x
$$;
-- Testnøkler gir bare prøvebestillinger, og ekte bestillinger betales bare med driftsnøkler.
create function hh.pay_check(p_miljo text) returns void language plpgsql stable as $$
declare s record;
begin
  select * into s from hh.pay_setting();
  if not s.aktiv or p_miljo is distinct from (case when s.prove then 'test' else 'drift' end) then
    perform hh.fail('betaling', 'Vi får ikke tatt imot betaling akkurat nå. Det du har skrevet er trygt, og ingen penger er trukket. Prøv igjen litt senere.'); end if;
end $$;

-- ---------- Spørre og svare ----------
-- Tar imot det Vipps svarte på et GET-kall. Trygg å kalle mange ganger og samtidig: ordren låses, og bare den første gjør noe.
create function hh.payment_seen(p_ref text, p jsonb) returns text language plpgsql as $$
declare o hh.orders; b hh.payments; v uuid;
begin
  select order_id into v from hh.payments where ref = p_ref;
  if v is null then return null; end if;
  select * into o from hh.orders where id = v for update;
  select * into b from hh.payments where ref = p_ref for update;
  if p ->> 'state' is null or p ->> 'state' not in ('CREATED', 'AUTHORIZED', 'ABORTED', 'EXPIRED', 'TERMINATED') then return 'venter'; end if;
  -- Svar kan komme i feil rekkefølge. Beløpene vokser bare, og en ferdig tilstand blir stående.
  update hh.payments set checked_at = now(), psp_ref = coalesce(p ->> 'psp', psp_ref),
      state = case when state in ('NY', 'CREATED') then p ->> 'state' else state end,
      authorized = greatest(authorized, (p ->> 'reservert')::int), cancelled = greatest(cancelled, (p ->> 'sluppet')::int),
      captured = greatest(captured, (p ->> 'trukket')::int), refunded = greatest(refunded, (p ->> 'tilbake')::int),
      authorized_at = case when p ->> 'state' = 'AUTHORIZED' then coalesce(authorized_at, now()) else authorized_at end,
      captured_at = case when (p ->> 'trukket')::int > 0 then coalesce(captured_at, now()) else captured_at end,
      returned_at = case when (p ->> 'sluppet')::int + (p ->> 'tilbake')::int > 0 then coalesce(returned_at, now()) else returned_at end
    where id = b.id returning * into b;

  if b.state = 'AUTHORIZED' then
    if b.authorized - b.cancelled - b.refunded <= 0 then      -- alt er gitt tilbake
      if o.payment_ref = b.ref and o.payment = 'betalt' then update hh.orders set payment = 'refundert' where id = o.id returning * into o; end if;
    elsif o.payment_ref is not distinct from b.ref then null;       -- vet det fra før
    elsif o.payment = 'venter' and o.cancelled_at is null and p ->> 'valuta' = 'NOK' and b.amount = o.price_total * 100 and b.authorized - b.cancelled >= b.amount and b.is_test = o.is_test
        and not exists (select 1 from hh.payment_jobs where payment_id = b.id and kind = 'slipp') then
      update hh.orders set payment = 'betalt', paid_at = now(), payment_ref = b.ref,
        due_date = case when address is not null then hh.add_workdays(hh.today(), ship_days) end where id = o.id returning * into o;      -- fristen regnes fra betalingen
      perform hh.log(o.id, null, 'betalt', 'Betalt med Vipps. ' || o.price_total || ' kr er reservert til pakken sendes');
      perform hh.queue_message(o, 'bekreftelse');
      if o.address_token is not null and o.address is null then perform hh.queue_message(o, 'spor_adresse'); end if;
    else      -- betalt to ganger, avbestilt i mellomtiden, eller feil beløp: ingen skal betale for noe de ikke får
      if not exists (select 1 from hh.payment_jobs where payment_id = b.id and kind = 'slipp') then
        perform hh.job_add(b.id, 'slipp');
        perform hh.log(o.id, null, 'betaling', case when o.payment <> 'venter' then 'Kunden godkjente en betaling til. Den slippes' when o.cancelled_at is not null then 'Kunden godkjente betalingen etter at bestillingen var erstattet eller avbestilt. Pengene slippes' else 'Beløpet hos Vipps stemte ikke. Pengene slippes' end);
      end if;
    end if;
  end if;
  return case when o.cancelled_at is not null or o.payment = 'refundert' then 'avbrutt' when o.payment = 'betalt' then 'betalt'
    when b.state in ('NY', 'CREATED') then 'venter' else 'avbrutt' end;
end $$;

-- Forsøkene som ikke er avgjort på en ubetalt bestilling. Serveren spør Vipps om dem før kunden får et nytt.
create function hh.payment_open(p_nokkel text, p_miljo text) returns jsonb language plpgsql as $$
declare o hh.orders;
begin
  select * into o from hh.orders where buyer_token = p_nokkel;
  if not found then perform hh.fail('lenke', 'Vi fant ikke bestillingen.'); end if;
  if o.payment in ('betalt', 'refundert') then return jsonb_build_object('betalt', true); end if;
  if o.payment <> 'venter' or o.cancelled_at is not null then perform hh.fail('for_sent', 'Denne bestillingen gjelder ikke lenger, og du blir ikke trukket for den. Du kan bestille på nytt.'); end if;
  perform hh.pay_check(p_miljo);
  if o.is_test <> (p_miljo = 'test') then perform hh.fail('for_sent', 'Denne bestillingen gjelder ikke lenger, og du blir ikke trukket for den. Du kan bestille på nytt.'); end if;
  return jsonb_build_object('betalt', false, 'apne', coalesce((select jsonb_agg(jsonb_build_object('ref', ref, 'url', redirect_url, 'fersk', created_at > now() - interval '7 minutes') order by created_at desc)
    from hh.payments where order_id = o.id and state = 'CREATED'), '[]'));
end $$;

create function hh.payment_new(p_nokkel text, p_miljo text, p_retur text) returns jsonb language plpgsql as $$
declare o hh.orders; b hh.payments;
begin
  perform hh.payment_open(p_nokkel, p_miljo);
  select * into o from hh.orders where buyer_token = p_nokkel for update;
  if o.payment <> 'venter' or o.cancelled_at is not null then perform hh.fail('for_sent', 'Bestillingen er endret. Last siden på nytt.'); end if;
  insert into hh.payments (order_id, ref, return_hash, amount, is_test)
    values (o.id, o.no || '-' || encode(extensions.gen_random_bytes(4), 'hex'), hh.sha(p_retur), o.price_total * 100, o.is_test) returning * into b;
  return jsonb_build_object('ref', b.ref, 'ore', b.amount, 'nr', o.no,
    'retur', rtrim(hh.setting('nettsted') #>> '{}', '/') || case when o.brand = 'frekk' then '/frekk/' else '/' end || '?retur=' || p_retur);
end $$;
create function hh.payment_created(p_ref text, p_url text) returns void language sql as $$
  update hh.payments set state = case when state = 'NY' then 'CREATED' else state end, redirect_url = p_url where ref = p_ref
$$;
-- Vipps kjenner ikke forsøket: det kom aldri frem.
create function hh.payment_unknown(p_ref text) returns void language sql as $$
  update hh.payments set state = 'TERMINATED', checked_at = now() where ref = p_ref and state = 'NY' and created_at < now() - interval '5 minutes'
$$;

-- Kunden er tilbake fra Vipps. Koden står i adressen og byttes i det kunden skal se.
-- slutt: den var betalt, men er avbestilt eller betalt tilbake. Da gjelder ikke kvitteringen lenger.
create function hh.payment_return(p_kode text) returns jsonb language sql stable as $$
  select jsonb_build_object('ref', b.ref, 'nokkel', o.buyer_token, 'side', o.brand, 'betalt', o.payment = 'betalt' and o.cancelled_at is null,
    'slutt', o.payment = 'refundert' or (o.payment = 'betalt' and o.cancelled_at is not null),
    'kvittering', case when o.payment = 'betalt' and o.cancelled_at is null then hh.receipt(o) || jsonb_build_object('epost', o.buyer_email) end)
  from hh.payments b join hh.orders o on o.id = b.order_id
  where p_kode ~ '^[0-9a-f]{32}$' and b.return_hash = hh.sha(p_kode) and b.created_at > now() - interval '2 hours'
$$;

-- Det jobben skal spørre Vipps om: forsøk uten svar. Et forsøk varer i ti minutter hos Vipps.
create function hh.payments_waiting(p_miljo text, p_antall int default 20) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(ref), '[]') from (select ref from hh.payments where state in ('NY', 'CREATED') and is_test = (p_miljo = 'test')
    and created_at < now() - interval '1 minute' order by checked_at nulls first, created_at limit p_antall) x
$$;

-- Er det noe å gjøre? Det spør den faste jobben om før den vekker serveren (08_betalingsjobb.sql).
-- Er vi koblet til Vipps, melder den seg minst én gang i timen, så vi vet at den går.
create function hh.job_seen() returns timestamptz language sql stable as $$ select (hh.setting('betaling_jobb') #>> '{}')::timestamptz $$;
create function hh.payment_work() returns boolean language sql stable as $$
  select (exists (select 1 from hh.payment_hook) and coalesce(hh.job_seen(), '-infinity') < now() - interval '1 hour')
    or exists (select 1 from hh.payments where state in ('NY', 'CREATED') and created_at < now() - interval '1 minute')
    or exists (select 1 from hh.payment_jobs where done_at is null and next_at <= now())
$$;

-- ---------- Rydding ----------
create function hh.draft_drop(p_order uuid) returns void language plpgsql as $$
begin
  update hh.orders set cancelled_at = coalesce(cancelled_at, now()), cancel_reason = 'Ikke betalt', client_ref = null where id = p_order and payment = 'venter';
  if not found then return; end if;
  update hh.uploads set order_id = null where order_id = p_order;      -- filen kan brukes i den nye bestillingen
  update hh.greetings set media_path = null where order_id = p_order;
end $$;
-- Ubetalt i et døgn: legges bort uten melding. Etter sju dager slettes den, med hilsen og filer. Svarer med filene som skal slettes.
create function hh.payment_tidy() returns jsonb language plpgsql as $$
declare filer text[];
begin
  update hh.orders o set cancelled_at = now(), cancel_reason = 'Ikke betalt' where payment = 'venter' and cancelled_at is null and created_at < now() - interval '1 day'
    and not exists (select 1 from hh.payments b where b.order_id = o.id and b.created_at > now() - interval '1 hour');
  with bort as (select id from hh.orders o where payment = 'venter' and cancelled_at is not null and created_at < now() - interval '7 days'
      and not exists (select 1 from hh.payments b where b.order_id = o.id and (b.state in ('NY', 'CREATED') or b.authorized - b.cancelled - b.refunded > 0))),
    f as (delete from hh.uploads u using bort where u.order_id = bort.id returning u.path)
  select array_agg(path) into filer from f;
  delete from hh.orders o where payment = 'venter' and cancelled_at is not null and created_at < now() - interval '7 days'
    and not exists (select 1 from hh.payments b where b.order_id = o.id and (b.state in ('NY', 'CREATED') or b.authorized - b.cancelled - b.refunded > 0));
  return jsonb_build_object('slettFiler', to_jsonb(coalesce(filer, '{}')));
end $$;

-- ---------- Beskjedene fra Vipps ----------
create function hh.hook_get() returns jsonb language sql stable as $$ select jsonb_build_object('url', url, 'hemmelighet', secret, 'miljo', miljo) from hh.payment_hook $$;
create function hh.hook_save(p_miljo text, p_msn text, p_id text, p_url text, p_secret text) returns void language sql as $$
  insert into hh.payment_hook (miljo, msn_hash, hook_id, url, secret) values (p_miljo, hh.sha(p_msn), p_id, p_url, p_secret)
  on conflict (one) do update set miljo = excluded.miljo, msn_hash = excluded.msn_hash, hook_id = excluded.hook_id, url = excluded.url, secret = excluded.secret, created_at = now()
$$;

-- ---------- Funksjoner som fantes fra før, og som nå vet om betaling ----------

-- Ubetalte bestillinger teller ikke når butikken skal stenge av seg selv.
create or replace function hh.shop_state() returns jsonb language plpgsql stable as $$
declare s jsonb := hh.setting('butikk'); n int; m int := nullif(s ->> 'maks', '')::int;
begin
  if not coalesce((s ->> 'apen')::boolean, true) then
    return jsonb_build_object('apen', false, 'melding', coalesce(nullif(s ->> 'melding', ''), 'Vi tar en liten pause. Kom gjerne tilbake om noen dager.'));
  end if;
  if m is not null then
    select count(*) into n from hh.orders where shipped_at is null and cancelled_at is null and not is_test and payment <> 'venter';
    if n >= m then
      return jsonb_build_object('apen', false, 'melding', 'Vi har mer enn nok å hekle akkurat nå. Kom gjerne tilbake om noen dager.');
    end if;
  end if;
  return jsonb_build_object('apen', true, 'melding', '');
end $$;

create or replace function hh.public_content(p_brand text) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'side', p_brand,
    'priser', hh.setting('priser'),
    'levering', hh.setting('levering') || jsonb_build_object('senest', hh.add_workdays(hh.today(), (hh.setting('levering') ->> 'virkedager')::int)),
    'storrelseCm', hh.setting('storrelse_cm'),
    'butikk', hh.shop_state(),
    'betaling', (select jsonb_build_object('aktiv', b.aktiv, 'prove', b.aktiv and b.prove) from hh.pay_setting() b),
    'firma', hh.setting('firma'),
    'forslag', hh.setting('forslag_' || p_brand),
    'tekster', coalesce((select jsonb_object_agg(key, value) from hh.texts where brand = p_brand), '{}'),
    'hamstere', coalesce((select jsonb_agg(jsonb_build_object(
        'id', h.id, 'navn', h.name, 'innebygd', h.built_in, 'bilde', case when h.image_path is not null then '/bilder/' || h.image_path end,
        'utklipp', case when h.cut_path is not null then '/bilder/' || h.cut_path end,
        'mage', h.belly, 'bred', h.width, 'farge', h.tint, 'tekst', coalesce(h.texts -> p_brand, '{}')) order by h.sort, h.name)
      from hh.hamsters h where h.active), '[]'),
    'laget', coalesce((select jsonb_agg(x order by (x ->> 'nr')::int desc) from (
      select jsonb_build_object('nr', m.no, 'navn', m.name, 'bilde', '/bilder/' || m.image_path, 'hamster', m.hamster_id) x
      from hh.made m where m.published and m.image_path is not null order by m.no desc limit 24) q), '[]'))
$$;

create or replace function hh.create_order(p jsonb) returns jsonb language plpgsql as $$
declare
  o hh.orders; h hh.hamsters; u hh.uploads; s jsonb;
  pr jsonb := hh.setting('priser');
  dager int := (hh.setting('levering') ->> 'virkedager')::int;
  aktiv boolean; v_prove boolean; v_hash text;      -- v_prove: prøvebestilling, også når den betales i testmiljøet til Vipps
  ref uuid := (p ->> 'klientRef')::uuid;
  v_side text := p ->> 'side';
  v_emb text := hh.line(p ->> 'brodering');
  v_type text := coalesce(p #>> '{hilsen,type}', 'tekst');
  v_tekst text := hh.lines(p #>> '{hilsen,tekst}');
  v_vis boolean := coalesce((p #>> '{hilsen,visAvsender}')::boolean, false);
  v_avs text := left(hh.line(p #>> '{hilsen,avsender}'), 60);
  v_navn text := hh.line(p #>> '{mottaker,navn}');
  v_spor boolean := p #>> '{mottaker,modus}' = 'spor';
  v_mobil text := right(regexp_replace(coalesce(p #>> '{mottaker,mobil}', ''), '\D', '', 'g'), 8);
  v_adr text := hh.line(p #>> '{mottaker,adresse}');
  v_zip text := hh.line(p #>> '{mottaker,postnr}');
  v_city text := hh.line(p #>> '{mottaker,sted}');
  v_epost text := lower(hh.line(p ->> 'epost'));
  v_size bigint; v_mime text; v_sum int;
begin
  if ref is null then perform hh.fail('ugyldig', 'Bestillingen mangler noe. Last siden på nytt og prøv igjen.'); end if;
  perform pg_advisory_xact_lock(hashtextextended(ref::text, 0));
  select s1.aktiv, not s1.aktiv or s1.prove into aktiv, v_prove from hh.pay_setting() s1;
  if aktiv then perform hh.pay_check(p ->> 'betalingsmiljo'); end if;
  v_hash := hh.sha((p - 'klientRef' - 'betalingsmiljo')::text);      -- regnes ut også når betaling er av: den forrige kan være betalt før det
  select * into o from hh.orders where client_ref = ref for update;
  if found then
    if o.payment <> 'venter' and (o.content_hash is null or o.content_hash = v_hash) then return hh.receipt(o); end if;
    if o.payment <> 'venter' then perform hh.fail('alt_betalt', 'Den forrige bestillingen din er betalt, og kvitteringen er sendt på e-post. Er dette en ny hamster, trykker du en gang til.'); end if;
    if aktiv and o.cancelled_at is null and o.content_hash = v_hash and o.is_test = v_prove then return hh.receipt(o) || '{"ubetalt": true}'; end if;
    perform hh.draft_drop(o.id);      -- ubetalt og endret: bare et utkast. Den nye tar plassen.
  end if;

  s := hh.shop_state();
  if not (s ->> 'apen')::boolean then perform hh.fail('stengt', s ->> 'melding'); end if;
  if v_side is null or v_side not in ('varm', 'frekk') then perform hh.fail('ugyldig', 'Bestillingen mangler noe. Last siden på nytt og prøv igjen.'); end if;
  select * into h from hh.hamsters where id = p ->> 'hamster' and active;
  if not found then perform hh.fail('hamster', 'Den hamsteren er ikke å få akkurat nå. Velg en annen.', 'hamster'); end if;
  if char_length(v_emb) > 80 then perform hh.fail('for_langt', 'Det er for mange tegn på magen.', 'brodering'); end if;
  if v_type not in ('tekst', 'lyd', 'video') then perform hh.fail('ugyldig', 'Vi kjenner ikke igjen hilsenen.', 'hilsen'); end if;
  if char_length(v_tekst) > 2000 then perform hh.fail('for_langt', 'Hilsenen er for lang.', 'hilsen'); end if;
  if v_vis and v_avs = '' then perform hh.fail('mangler', 'Skriv navnet mottakeren skal få se, eller velg å holde det hemmelig.', 'avsender'); end if;
  if v_navn = '' or char_length(v_navn) > 80 then perform hh.fail('mangler', 'Hvem skal få hamsteren? Skriv navnet.', 'navn'); end if;
  if v_epost !~ '^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$' or char_length(v_epost) > 200 then
    perform hh.fail('mangler', 'Skriv e-postadressen din, så du får kvittering.', 'epost'); end if;
  if v_spor then
    if v_mobil !~ '^[49]\d{7}$' then perform hh.fail('mangler', 'Skriv et norsk mobilnummer med åtte sifre.', 'mobil'); end if;
  else
    if v_adr = '' or char_length(v_adr) > 120 then perform hh.fail('mangler', 'Vi trenger en gateadresse å sende den til.', 'adresse'); end if;
    if v_zip !~ '^\d{4}$' then perform hh.fail('mangler', 'Postnummeret skal ha fire sifre.', 'postnr'); end if;
    if v_city = '' or char_length(v_city) > 60 then perform hh.fail('mangler', 'Skriv poststedet.', 'sted'); end if;
  end if;

  -- Prisen bestemmes her. Har den endret seg mens kunden handlet, må kunden se den nye først.
  v_sum := (pr ->> 'hamster')::int + case when v_emb <> '' then (pr ->> 'brodering')::int else 0 end + (pr ->> 'frakt')::int;
  if (p ->> 'visteSum')::int is distinct from v_sum then
    perform hh.fail('pris_endret', 'Prisen er endret til ' || v_sum || ' kr. Se over, og trykk en gang til.', v_sum::text); end if;

  if v_type <> 'tekst' then
    select * into u from hh.uploads where id = (p #>> '{hilsen,opplasting}')::uuid and kind = v_type and order_id is null for update;
    if found then
      select (metadata ->> 'size')::bigint, metadata ->> 'mimetype' into v_size, v_mime
        from storage.objects where bucket_id = 'hilsener' and name = u.path;
    end if;
    if coalesce(v_size, 0) = 0 then
      perform hh.fail('opplasting', case v_type when 'lyd' then 'Lyden kom ikke frem. Prøv en gang til.' else 'Videoen kom ikke frem. Prøv en gang til.' end, 'hilsen'); end if;
    if v_size > (case v_type when 'lyd' then 10485760 else 52428800 end) then perform hh.fail('for_stor', 'Filen er for stor.', 'hilsen'); end if;
  end if;

  insert into hh.orders (no, client_ref, brand, is_test, hamster_id, embroidery, price_hamster, price_embroidery, price_shipping, payment,
      buyer_email, buyer_token, recipient_name, recipient_phone, address, zip, city, address_token, address_at, ship_days, due_date, content_hash)
    values (case when not v_prove then 'HH-' || nextval('hh.order_no_seq') else 'TEST-' || nextval('hh.test_no_seq') end,
      ref, v_side, v_prove, h.id, v_emb, (pr ->> 'hamster')::int, case when v_emb <> '' then (pr ->> 'brodering')::int else 0 end, (pr ->> 'frakt')::int,
      case when aktiv then 'venter' else 'test' end,
      v_epost, hh.new_token(), v_navn, case when v_spor then v_mobil end,
      case when not v_spor then v_adr end, case when not v_spor then v_zip end, case when not v_spor then v_city end,
      case when v_spor then hh.new_token() end, case when not v_spor then now() end,
      dager, case when not v_spor then hh.add_workdays(hh.today(), dager) end, case when aktiv then v_hash end)
    returning * into o;
  insert into hh.greetings (order_id, token, kind, body, media_path, media_type, reveal_sender, sender_name)
    values (o.id, hh.new_token(), v_type, case when v_type = 'tekst' then v_tekst else '' end, u.path, v_mime, v_vis, case when v_vis then v_avs else '' end);
  if u.id is not null then update hh.uploads set order_id = o.id where id = u.id; end if;

  perform hh.log(o.id, null, 'bestilt', case when v_side = 'frekk' then 'Bestilt på den frekke nettsiden' else 'Bestilt på den varme nettsiden' end);
  if not aktiv then      -- med ekte betaling sendes meldingene først når betalingen er bekreftet
    perform hh.queue_message(o, 'bekreftelse');
    if v_spor then perform hh.queue_message(o, 'spor_adresse'); end if;
  end if;
  return hh.receipt(o) || case when aktiv then '{"ubetalt": true}'::jsonb else '{}' end;
end $$;

-- «Pakket» og «Sendt» stopper når pengene er gitt tilbake, eller er på vei tilbake.
create or replace function hh.a_steg(p_staff uuid, p jsonb, p_rolle text) returns jsonb language plpgsql as $$
declare v_id text; o hh.orders; s text := p ->> 'steg'; angre boolean := coalesce((p ->> 'angre')::boolean, false); t timestamptz; ut jsonb := '[]'; navn text; v_spor text;
begin
  if s is null or s not in ('sjekk', 'hekle', 'brodere', 'pakke', 'sende') then perform hh.fail('ugyldig', 'Ukjent steg.'); end if;
  if p_rolle = 'hekler' and s not in ('hekle', 'brodere') then perform hh.fail('ingen_tilgang', 'Det steget gjør noen andre.'); end if;
  navn := (jsonb_build_object('sjekk', 'Ordene er sjekket', 'hekle', 'Ferdig heklet', 'brodere', 'Ferdig brodert', 'pakke', 'Pakket', 'sende', 'Sendt')) ->> s;
  t := case when angre then null else now() end;
  for v_id in select jsonb_array_elements_text(p -> 'ids') loop
    select * into o from hh.orders where id::text = v_id for update;
    if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
    if o.cancelled_at is not null then perform hh.fail('avbestilt', o.no || ' er avbestilt.'); end if;
    if o.payment = 'venter' then perform hh.fail('ikke_betalt', o.no || ' er ikke betalt ennå.'); end if;
    if not angre and s in ('pakke', 'sende') and (o.payment = 'refundert' or exists (select 1 from hh.payment_jobs j join hh.payments b on b.id = j.payment_id where b.ref = o.payment_ref and j.kind = 'slipp' and j.done_at is null)) then
      perform hh.fail('refundert', o.no || ' er betalt tilbake til kunden og skal ikke sendes. Avbestill den, så er den borte herfra.'); end if;
    if o.shipped_at is not null and s <> 'sende' then perform hh.fail('sendt', o.no || ' er allerede sendt.'); end if;
    if not angre and s in ('pakke', 'sende') and o.hold is not null then perform hh.fail('vent', o.no || ' står på vent: ' || o.hold); end if;
    if not angre and s = 'pakke' and (o.made_at is null or (o.embroidery <> '' and o.stitched_at is null)) then
      perform hh.fail('rekkefolge', o.no || ' er ikke ferdig ' || case when o.made_at is null then 'heklet' else 'brodert' end || ' ennå.'); end if;
    if not angre and s = 'sende' then
      if o.address is null then perform hh.fail('mangler_adresse', o.no || ' mangler adresse.'); end if;
      if o.packed_at is null then perform hh.fail('rekkefolge', o.no || ' er ikke pakket ennå.'); end if;
      if (select reported_at is not null and hidden_at is null from hh.greetings where order_id = o.id) then perform hh.fail('meldt', o.no || ' har en hilsen som er meldt. Se på den først.'); end if;
    end if;
    v_spor := nullif(upper(regexp_replace(coalesce(p ->> 'sporing', ''), '[^A-Za-z0-9]', '', 'g')), '');
    update hh.orders set
      checked_at = case when s = 'sjekk' then t else checked_at end,
      made_at = case when s = 'hekle' then t else made_at end,
      stitched_at = case when s = 'brodere' then t else stitched_at end,
      packed_at = case when s = 'pakke' then t else packed_at end,
      shipped_at = case when s = 'sende' then t else shipped_at end,
      tracking = case when s = 'sende' and not angre then coalesce(v_spor, tracking) else tracking end
      where id = o.id returning * into o;
    perform hh.log(o.id, p_staff, 'steg', case when angre then 'Angret: ' || lower(navn) else navn || case when s = 'sende' and o.tracking is not null then ' (' || o.tracking || ')' else '' end end);
    if s = 'sende' then
      if angre then delete from hh.messages where order_id = o.id and kind = 'sendt' and status = 'klar';
      elsif not exists (select 1 from hh.messages where order_id = o.id and kind = 'sendt') then perform hh.queue_message(o, 'sendt'); end if;
    end if;
    ut := ut || jsonb_build_array(hh.order_brief(o, p_rolle = 'hekler'));
  end loop;
  return jsonb_build_object('ordrer', ut);
end $$;

-- Kroner som er betalt tilbake, er ikke omsetning.
create or replace function hh.a_tall(p jsonb) returns jsonb language sql stable as $$
  with inn as (select coalesce((p ->> 'prove')::boolean, false) prove, date_trunc('week', now() at time zone 'Europe/Oslo') uke),
    o as (select x.*, (x.created_at at time zone 'Europe/Oslo') lokal from hh.orders x, inn where x.is_test = inn.prove and x.payment <> 'venter'),
    ok as (select * from o where cancelled_at is null)
  select jsonb_build_object(
    'bestillinger', (select count(*) from ok), 'sum', (select coalesce(sum(price_total) filter (where payment <> 'refundert'), 0) from ok), 'avbestilt', (select count(*) from o where cancelled_at is not null),
    'sendt', (select count(*) from ok where shipped_at is not null),
    'snittDager', (select round(avg(extract(epoch from shipped_at - coalesce(address_at, created_at)) / 86400)::numeric, 1) from ok where shipped_at is not null),
    'forSent', (select count(*) from ok where shipped_at is not null and (shipped_at at time zone 'Europe/Oslo')::date > due_date),
    'medOrd', (select count(*) from ok where embroidery <> ''),
    'sider', (select jsonb_build_object('varm', count(*) filter (where brand = 'varm'), 'frekk', count(*) filter (where brand = 'frekk')) from ok),
    'hilsener', (select jsonb_build_object('tekst', count(*) filter (where g.kind = 'tekst'), 'lyd', count(*) filter (where g.kind = 'lyd'), 'video', count(*) filter (where g.kind = 'video'), 'apnet', count(*) filter (where g.opened_at is not null)) from ok join hh.greetings g on g.order_id = ok.id),
    'hamstere', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'navn', h.name, 'antall', q.n) order by q.n desc) from (select hamster_id, count(*) n from ok group by 1) q join hh.hamsters h on h.id = q.hamster_id), '[]'),
    'uker', (select jsonb_agg(jsonb_build_object('uke', extract(week from u)::int, 'fra', u::date, 'bestillinger', (select count(*) from ok where date_trunc('week', lokal) = u), 'sum', (select coalesce(sum(price_total) filter (where payment <> 'refundert'), 0) from ok where date_trunc('week', lokal) = u)) order by u)
      from inn, generate_series(inn.uke - interval '11 weeks', inn.uke, interval '1 week') u),
    'harEkte', exists (select 1 from hh.orders where not is_test))
$$;

-- Det kjøperen får vite om pengene sine. Serveren gjør «ubetalt» om til «uavklart» når Vipps ikke svarer på et åpent forsøk.
create function hh.payment_buyer(o hh.orders) returns jsonb language sql stable as $$
  select jsonb_build_object('status', case
      when o.payment = 'venter' and o.cancelled_at is null then 'ubetalt'
      when o.payment = 'venter' then coalesce((select case when sum(authorized - cancelled - refunded) > 0 then 'slippes' else 'sluppet' end from hh.payments where order_id = o.id having sum(authorized) > 0), 'aldri')
      when o.payment = 'refundert' then case when b.refunded > 0 then 'tilbake' else 'sluppet' end
      when o.cancelled_at is not null or exists (select 1 from hh.payment_jobs j where j.payment_id = b.id and j.kind = 'slipp' and j.done_at is null) then case when b.captured > 0 then 'paa_vei' else 'slippes' end
      when b.captured > 0 then 'trukket' else 'reservert' end,
    'dato', (coalesce(b.returned_at, b.captured_at) at time zone 'Europe/Oslo')::date)
  from (select 1) en left join hh.payments b on b.ref = o.payment_ref
$$;
create or replace function hh.buyer_view(p_token text) returns jsonb language plpgsql stable as $$
declare o hh.orders; h hh.hamsters; m hh.made; st text; laast boolean; egen boolean;
begin
  select * into o from hh.orders where buyer_token = p_token;
  if not found then return null; end if;
  select * into h from hh.hamsters where id = o.hamster_id;
  select * into m from hh.made where order_id = o.id;
  st := hh.stage(o);
  laast := o.cancelled_at is not null or o.shipped_at is not null or o.packed_at is not null;
  egen := o.address_token is null;      -- kjøperen skrev adressen selv da den ble bestilt
  return jsonb_build_object('nr', o.no, 'side', o.brand, 'prove', o.is_test, 'bestilt', o.created_at,
    'steg', st, 'gjort', jsonb_build_object('sjekk', o.checked_at, 'hekle', o.made_at, 'brodere', o.stitched_at, 'pakke', o.packed_at, 'sende', o.shipped_at),
    'hamster', jsonb_build_object('id', h.id, 'navn', h.name, 'bilde', hh.image_url(h)), 'dittBilde', case when m.image_path is not null then '/bilder/' || m.image_path end,
    'brodering', o.embroidery, 'mottaker', o.recipient_name,
    'adresse', case when egen then o.address end, 'postnr', case when egen then o.zip end, 'sted', case when egen then o.city end, 'venterAdresse', o.address is null,
    'adresseNokkel', case when o.address is null then o.address_token end,
    'frist', o.due_date, 'sum', o.price_total, 'sporing', o.tracking,
    'kanEndreOrd', not laast and o.embroidery <> '' and o.stitched_at is null,
    'kanEndreAdresse', not laast,
    'kanAvbestille', not laast and o.stitched_at is null)
    || case when o.payment = 'test' then '{}' else jsonb_build_object('betaling', hh.payment_buyer(o)) end;
end $$;
create function hh.payment_refs(p_nokkel text) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(b.ref), '[]') from hh.payments b join hh.orders o on o.id = b.order_id where o.buyer_token = p_nokkel and o.payment = 'venter' and b.state = 'CREATED'
$$;

-- {{betaling}} i kvitteringen. Tom når det ikke er betalt noe, så prøvebestillingene får samme e-post som før.
create or replace function hh.fill(p_text text, o hh.orders) returns text language plpgsql stable as $$
declare t text := p_text; h text := (select name from hh.hamsters where id = o.hamster_id);
  -- Det kunden har skrevet skal aldri kunne bli til et felt.
  navn text := replace(o.recipient_name, '{{', ''); ord text := replace(o.embroidery, '{{', '');
  spor text := case when o.tracking is not null then 'Følg pakken her: https://sporing.posten.no/sporing/' || o.tracking else '' end;
begin
  t := replace(t, '{{mottaker}}', navn);
  t := replace(t, '{{fornavn}}', split_part(navn, ' ', 1));
  t := replace(t, '{{ordre}}', o.no);
  t := replace(t, '{{hamster}}', h);
  t := replace(t, '{{ord}}', case when ord <> '' then 'På magen står det «' || ord || '».' else 'Magen er uten ord.' end);
  t := replace(t, '{{sum}}', o.price_total || ' kr');
  t := replace(t, '{{betaling}}', case when o.payment <> 'betalt' then '' when exists (select 1 from hh.payments where ref = o.payment_ref and captured > 0) then 'Betalt med Vipps.' else 'Beløpet er reservert i Vipps, og trekkes når hamsteren er sendt.' end);
  t := replace(t, '{{sendes}}', case when o.due_date is not null then 'Den sendes senest ' || hh.norsk_dato(o.due_date) || '.'
    else 'Vi spør ' || split_part(navn, ' ', 1) || ' om adressen. Pakken sendes innen ' || o.ship_days || ' virkedager etter at vi har fått den.' end);
  t := replace(t, '{{sporing}}', spor);
  if position('{{adresselenke}}' in t) > 0 then t := replace(t, '{{adresselenke}}', hh.page_url(o.brand, 'adresse', coalesce(o.address_token, ''))); end if;
  if position('{{bestillingslenke}}' in t) > 0 then t := replace(t, '{{bestillingslenke}}', hh.page_url(o.brand, 'bestilling', o.buyer_token)); end if;
  return btrim(regexp_replace(t, E'\n{3,}', E'\n\n', 'g'));
end $$;
update hh.templates set body = replace(body, 'Pris: {{sum}}, alt inkludert.', E'Pris: {{sum}}, alt inkludert.\n{{betaling}}'), orig_body = replace(orig_body, 'Pris: {{sum}}, alt inkludert.', E'Pris: {{sum}}, alt inkludert.\n{{betaling}}')
  where kind = 'bekreftelse';

-- En jobb som skulle vært gjort for over en time siden. Den faste jobben går hvert tiende minutt, så da er det noe galt med den eller med nøklene.
create function hh.job_late(j hh.payment_jobs) returns boolean language sql stable as $$
  select j.done_at is null and j.next_at < now() - interval '1 hour' and (j.taken_at is null or j.taken_at < now() - interval '1 hour')
$$;
-- Det med penger som har stoppet og må ses på. stille: ingen har engang prøvd.
create function hh.payment_stop() returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(x.r order by x.nr), '[]') from (
    select o.no nr, jsonb_build_object('id', o.id, 'nr', o.no, 'type', j.kind, 'feil', j.error, 'stille', hh.job_late(j)) r
      from hh.payment_jobs j join hh.payments b on b.id = j.payment_id join hh.orders o on o.id = b.order_id where j.done_at is null and (j.error is not null or hh.job_late(j))
    union all select '', jsonb_build_object('id', null, 'nr', '', 'type', 'jobb', 'feil', null) from hh.payment_hook k, hh.pay_setting() s
      where s.aktiv and greatest(hh.job_seen(), k.created_at) < now() - interval '2 hours'
    union all select o.no, jsonb_build_object('id', o.id, 'nr', o.no, 'type', 'borte', 'feil', null)
      from hh.orders o where o.payment = 'refundert' and o.cancelled_at is null and o.shipped_at is null
    union all select o.no, jsonb_build_object('id', o.id, 'nr', o.no, 'type', 'gammel', 'feil', null)
      from hh.orders o join hh.payments b on b.ref = o.payment_ref where o.payment = 'betalt' and o.cancelled_at is null and o.shipped_at is null and b.captured = 0 and b.authorized_at < now() - interval '5 days') x
$$;
create or replace function hh.a_idag(p_rolle text) returns jsonb language plpgsql stable as $$
declare skjul boolean := p_rolle = 'hekler'; r jsonb;
begin
  select jsonb_build_object(
    'ordrer', coalesce((select jsonb_agg(hh.order_brief(o, skjul) order by o.hold is not null, o.due_date nulls last, o.created_at)
      from hh.orders o where o.shipped_at is null and o.cancelled_at is null and o.payment <> 'venter' and (not skjul or hh.stage(o) in ('hekle', 'brodere'))), '[]'),
    'hylla', coalesce((select jsonb_agg(hh.made_json(m) order by m.no) from hh.made m where m.order_id is null), '[]'),
    'idag', hh.today(), 'erVirkedag', hh.is_workday(hh.today())) into r;
  if skjul then return r; end if;
  return r || jsonb_build_object(
    'meldinger', coalesce((select jsonb_agg(hh.message_json(m) order by m.created_at) from hh.messages m where m.status = 'klar'), '[]'),
    'meldt', coalesce((select jsonb_agg(hh.order_brief(o)) from hh.orders o join hh.greetings g on g.order_id = o.id where g.reported_at is not null and g.hidden_at is null), '[]'),
    'butikk', hh.shop_state(), 'betalingStopp', hh.payment_stop(),
    'sendtUka', (select count(*) from hh.orders where shipped_at >= date_trunc('week', now() at time zone 'Europe/Oslo') at time zone 'Europe/Oslo'),
    'nyeUka', (select count(*) from hh.orders where cancelled_at is null and payment <> 'venter' and created_at >= date_trunc('week', now() at time zone 'Europe/Oslo') at time zone 'Europe/Oslo'));
end $$;

create or replace function hh.order_match(o hh.orders, f text, q text) returns boolean language sql stable as $$
  select case f when 'alle' then true when 'aktive' then o.shipped_at is null and o.cancelled_at is null and o.payment <> 'venter'
      when 'vent' then o.hold is not null and o.payment <> 'venter' and o.shipped_at is null and o.cancelled_at is null
      when 'adresse' then o.address is null and o.payment <> 'venter' and o.shipped_at is null and o.cancelled_at is null
      when 'avbestilt' then o.cancelled_at is not null and o.payment <> 'venter'      -- det kunden aldri betalte, er ikke en avbestilling
      else hh.stage(o) = f end
    and (q = '' or position(lower(q) in lower(concat_ws(' ', o.no, o.recipient_name, o.buyer_email, o.embroidery, o.city, o.tracking))) > 0)
$$;

-- ---------- Betaling i verkstedet ----------
create function hh.company_missing() returns text[] language sql stable as $$
  select coalesce(array_agg(x.navn order by x.nr), '{}') from (values (1, 'navn', 'firmanavnet'), (2, 'orgnr', 'organisasjonsnummeret'), (3, 'adresse', 'adressen'), (4, 'postnr', 'postnummeret'), (5, 'sted', 'stedet'),
    (6, 'telefon', 'telefonnummeret'), (7, 'epost', 'e-postadressen')) x(nr, felt, navn) where coalesce(hh.setting('firma') ->> x.felt, '') = ''
$$;
create function hh.payment_missing(p_miljo text, p_server jsonb) returns jsonb language plpgsql stable as $$
declare k hh.payment_hook; m text[] := '{}';
begin
  if not coalesce((p_server ->> 'klar')::boolean, false) then m := m || 'nøklene fra Vipps'::text; end if;
  select * into k from hh.payment_hook;
  if k.miljo is distinct from p_miljo or k.msn_hash is distinct from hh.sha(p_server ->> 'msn') then m := m || 'å koble til Vipps'::text; end if;
  if p_miljo = 'drift' then
    m := m || hh.company_missing();
    if not coalesce((p_server ->> 'epost')::boolean, false) then m := m || 'e-post som går av seg selv'::text; end if;
    if k.one and coalesce(hh.job_seen(), '-infinity') < now() - interval '2 hours' then m := m || 'at den faste jobben har meldt seg'::text; end if;
  end if;
  return to_jsonb(m);
end $$;

create function hh.payment_status(p_server jsonb) returns jsonb language plpgsql stable as $$
declare s record; m text := p_server ->> 'miljo'; k hh.payment_hook; mangler jsonb := hh.payment_missing(m, p_server);
begin
  select * into s from hh.pay_setting(); select * into k from hh.payment_hook;
  return jsonb_build_object('aktiv', s.aktiv, 'prove', s.prove, 'miljo', m, 'nokler', p_server -> 'nokler', 'miljoGyldig', p_server -> 'miljoGyldig', 'klar', p_server -> 'klar', 'epost', p_server -> 'epost',
    'passer', not s.aktiv or (coalesce((p_server ->> 'klar')::boolean, false) and s.prove = (m = 'test')),
    'koblet', case when k.miljo = m and k.msn_hash = hh.sha(p_server ->> 'msn') then k.created_at end,
    'jobb', hh.job_seen(),
    -- gjort når én betaling i samme miljø er både trukket og betalt tilbake. Hvilken bestilling det var, er ikke eierens oppskrift.
    'provekjop', (select min(b.returned_at) from hh.payments b where b.is_test = (m = 'test') and b.captured > 0 and b.refunded >= b.captured),
    'mangler', mangler, 'firmaMangler', to_jsonb(hh.company_missing()), 'stopp', hh.payment_stop());
end $$;

create function hh.payment_order(p_id text) returns jsonb language plpgsql stable as $$
declare o hh.orders; b hh.payments;
begin
  select * into o from hh.orders where id::text = p_id or no = upper(p_id);
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
  select * into b from hh.payments where ref = o.payment_ref;
  return jsonb_build_object('id', o.id, 'betaling', o.payment, 'prove', o.is_test, 'sum', o.price_total, 'ref', o.payment_ref, 'psp', b.psp_ref,
    'reservert', b.authorized_at, 'dager', floor(extract(epoch from now() - b.authorized_at) / 86400)::int, 'trukket', b.captured_at, 'tilbake', b.returned_at, 'bleTrukket', b.captured > 0,
    'jobber', coalesce((select jsonb_agg(jsonb_build_object('type', j.kind, 'feil', j.error, 'stille', hh.job_late(j), 'neste', j.next_at, 'ekstra', x.ref is distinct from o.payment_ref) order by j.created_at)
      from hh.payment_jobs j join hh.payments x on x.id = j.payment_id where x.order_id = o.id and j.done_at is null), '[]'),
    'kanTilbake', o.payment = 'betalt' and o.shipped_at is not null and not exists (select 1 from hh.payment_jobs j where j.payment_id = b.id and j.kind = 'slipp' and j.done_at is null));
end $$;

-- Egen inngang for handlingene som begynner på «betaling». p_server kommer fra serverfunksjonen, aldri fra nettleseren.
create function hh.payment_admin(p_token text, p_handling text, p jsonb, p_server jsonb) returns jsonb language plpgsql as $$
declare u uuid := hh.session_user(p_token); rolle text; m text := p_server ->> 'miljo'; mangler jsonb; o hh.orders; b hh.payments;
begin
  if u is null then perform hh.fail('logg_inn', 'Du er logget ut. Logg inn igjen.'); end if;
  select s.role into rolle from hh.staff s where s.user_id = u and s.active;
  if rolle is null or rolle = 'hekler' then perform hh.fail('ingen_tilgang', 'Det har du ikke tilgang til.'); end if;
  if rolle <> 'eier' and p_handling not in ('betaling_ordre', 'betaling_igjen') then perform hh.fail('ingen_tilgang', 'Det er det bare eieren som kan gjøre.'); end if;

  case p_handling
    when 'betaling' then return hh.payment_status(p_server);
    when 'betaling_koble' then      -- selve tilkoblingen gjør serveren, etter at vi har sett hvem som spør
      if not coalesce((p_server ->> 'klar')::boolean, false) then perform hh.fail('mangler', 'Legg inn de fire nøklene hos Supabase først.'); end if;
      return hh.payment_status(p_server);
    when 'betaling_paa' then
      mangler := hh.payment_missing(m, p_server);
      if jsonb_array_length(mangler) > 0 then perform hh.fail('mangler', 'Dette mangler før betaling kan slås på: ' || (select string_agg(x, ', ') from jsonb_array_elements_text(mangler) x) || '.'); end if;
      if m = 'drift' and coalesce(p ->> 'bekreft', '') <> 'ekte penger' then perform hh.fail('bekreft', 'Bekreft at det skal trekkes ekte penger fra nå av.'); end if;
      if m = 'drift' and not coalesce((p ->> 'vilkar')::boolean, false) then perform hh.fail('bekreft', 'Vilkårene og personvernsiden må være ferdige først.', 'vilkar'); end if;
      if m = 'drift' then      -- det som står igjen fra prøvingen, kan ikke gjøres ferdig med driftsnøklene
        delete from hh.payment_jobs j using hh.payments x where x.id = j.payment_id and x.is_test and j.done_at is null;
        update hh.payments set state = 'EXPIRED' where is_test and state in ('NY', 'CREATED');
      end if;
      insert into hh.settings (key, value, updated_by) values ('betaling', jsonb_build_object('aktiv', true, 'prove', m = 'test'), u)
        on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = u;
      return hh.payment_status(p_server);
    when 'betaling_av' then
      insert into hh.settings (key, value, updated_by) values ('betaling', '{"aktiv": false}', u) on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = u;
      return hh.payment_status(p_server);
    when 'betaling_ordre' then return hh.payment_order(p ->> 'id');
    when 'betaling_tilbake' then
      select * into o from hh.orders where id::text = p ->> 'id' for update;
      if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
      if o.payment <> 'betalt' then perform hh.fail('refundert', case when o.payment = 'refundert' then 'Pengene er alt gitt tilbake.' else 'Denne er ikke betalt.' end); end if;
      if o.shipped_at is null then perform hh.fail('rekkefolge', 'Den er ikke sendt ennå. Avbestill den, så slippes pengene av seg selv.'); end if;
      select * into b from hh.payments where ref = o.payment_ref;
      if exists (select 1 from hh.payment_jobs where payment_id = b.id and kind = 'trekk' and taken_at >= now() - interval '2 minutes' and done_at is null) then perform hh.fail('vent', 'Pengene trekkes akkurat nå. Prøv igjen om et minutt.'); end if;
      delete from hh.payment_jobs where payment_id = b.id and kind = 'trekk' and done_at is null;
      perform hh.job_add(b.id, 'slipp');
      perform hh.log(o.id, u, 'betaling', 'Ba om at pengene betales tilbake');
      return hh.payment_order(o.id::text);
    when 'betaling_igjen' then
      update hh.payment_jobs j set next_at = least(next_at, now()) from hh.payments x where x.id = j.payment_id and x.order_id::text = p ->> 'id' and j.done_at is null and (j.taken_at is null or j.taken_at < now() - interval '2 minutes');
      return hh.payment_order(p ->> 'id');
    else perform hh.fail('ugyldig', 'Ukjent handling.');
  end case;
  return null;
end $$;

revoke execute on all functions in schema hh from public;
