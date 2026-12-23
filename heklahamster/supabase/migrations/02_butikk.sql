-- Det nettsidene bruker: innhold, bestilling, hilsen, adresse og «min bestilling».
-- Funksjonene kalles bare av serverfunksjonen «api».

-- Feil kunden skal kunne lese. hint = kode, detail = hvilket felt det gjelder.
create function hh.fail(p_kode text, p_melding text, p_felt text default '') returns void
language plpgsql as $$ begin
  raise exception using errcode = 'P0001', message = p_melding, detail = p_felt, hint = p_kode;
end $$;

create function hh.setting(p_key text) returns jsonb language sql stable as $$
  select value from hh.settings where key = p_key
$$;

create function hh.new_token() returns text language sql volatile as $$
  select encode(extensions.gen_random_bytes(16), 'hex')
$$;

-- Én linje uten styretegn og uten tegn som snur leseretningen.
create function hh.line(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(coalesce(t, ''), '[\u202A-\u202E\u2066-\u2069]', '', 'g'), '[[:cntrl:]\s]+', ' ', 'g'))
$$;
-- Flere linjer: beholder linjeskift.
create function hh.lines(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(replace(coalesce(t, ''), E'\r', ''), '[\u0001-\u0009\u000B-\u001F\u007F\u202A-\u202E\u2066-\u2069]', '', 'g'))
$$;

create function hh.today() returns date language sql stable as $$ select (now() at time zone 'Europe/Oslo')::date $$;

create function hh.easter(y int) returns date language plpgsql immutable as $$
declare a int := y % 19; b int := y / 100; c int := y % 100; d int := b / 4; e int := b % 4; f int := (b + 8) / 25;
  g int := (b - f + 1) / 3; h int := (19 * a + b - d - g + 15) % 30; i int := c / 4; k int := c % 4;
  l int := (32 + 2 * e + 2 * i - h - k) % 7; m int := (a + 11 * h + 22 * l) / 451;
begin return make_date(y, (h + l - 7 * m + 114) / 31, (h + l - 7 * m + 114) % 31 + 1); end $$;

-- Virkedag: ikke lørdag, søndag eller rød dag. Julaften og nyttårsaften regnes heller ikke.
create function hh.is_workday(d date) returns boolean language plpgsql immutable as $$
declare p date := hh.easter(extract(year from d)::int); md text := to_char(d, 'MM-DD');
begin
  return extract(isodow from d) < 6
    and md not in ('01-01', '05-01', '05-17', '12-24', '12-25', '12-26', '12-31')
    and d not in (p - 3, p - 2, p + 1, p + 39, p + 50);
end $$;

create function hh.add_workdays(d date, n int) returns date language plpgsql immutable as $$
declare r date := d; i int := 0;
begin
  while i < n loop r := r + 1; if hh.is_workday(r) then i := i + 1; end if; end loop;
  return r;
end $$;

create function hh.norsk_dato(d date) returns text language sql immutable as $$
  select (array['mandag','tirsdag','onsdag','torsdag','fredag','lørdag','søndag'])[extract(isodow from d)::int] || ' '
    || extract(day from d)::int || '. '
    || (array['januar','februar','mars','april','mai','juni','juli','august','september','oktober','november','desember'])[extract(month from d)::int]
$$;

-- Bremse. Svarer nei når nøkkelen har brukt opp forsøkene sine i dette tidsvinduet.
create function hh.hit(p_key text, p_max int, p_seconds int) returns boolean language plpgsql as $$
declare w timestamptz := to_timestamp(floor(extract(epoch from clock_timestamp()) / p_seconds) * p_seconds); c int;
begin
  insert into hh.hits (key, win) values (p_key, w)
    on conflict (key, win) do update set n = hh.hits.n + 1 returning n into c;
  return c <= p_max;
end $$;

create function hh.log(p_order uuid, p_staff uuid, p_kind text, p_text text default '') returns void language sql as $$
  insert into hh.events (order_id, staff_id, kind, text) values (p_order, p_staff, p_kind, p_text)
$$;

-- Hvor bestillingen er nå: det første som ikke er gjort.
create function hh.stage(o hh.orders) returns text language sql immutable as $$
  select case
    when o.cancelled_at is not null then 'avbestilt'
    when o.shipped_at is not null then 'sendt'
    when o.payment = 'venter' then 'venter_betaling'
    when o.checked_at is null then 'sjekk'
    when o.made_at is null then 'hekle'
    when o.embroidery <> '' and o.stitched_at is null then 'brodere'
    when o.packed_at is null then 'pakke'
    else 'sende' end
$$;

create function hh.image_url(h hh.hamsters) returns text language sql immutable as $$
  select case when h.image_path is not null then '/bilder/' || h.image_path when h.built_in then '/assets/' || h.id || '.webp' end
$$;

create function hh.page_url(p_brand text, p_page text, p_token text) returns text language sql stable as $$
  select rtrim(hh.setting('nettsted') #>> '{}', '/') || case when p_brand = 'frekk' then '/frekk/' else '/' end || p_page || '.html#' || p_token
$$;

-- Er butikken åpen? Den stenger av seg selv når det er nok å gjøre (butikk.maks).
create function hh.shop_state() returns jsonb language plpgsql stable as $$
declare s jsonb := hh.setting('butikk'); n int; m int := nullif(s ->> 'maks', '')::int;
begin
  if not coalesce((s ->> 'apen')::boolean, true) then
    return jsonb_build_object('apen', false, 'melding', coalesce(nullif(s ->> 'melding', ''), 'Vi tar en liten pause. Kom gjerne tilbake om noen dager.'));
  end if;
  if m is not null then
    select count(*) into n from hh.orders where shipped_at is null and cancelled_at is null and not is_test;
    if n >= m then
      return jsonb_build_object('apen', false, 'melding', 'Vi har mer enn nok å hekle akkurat nå. Kom gjerne tilbake om noen dager.');
    end if;
  end if;
  return jsonb_build_object('apen', true, 'melding', '');
end $$;

-- Alt nettsiden trenger for å tegne seg selv.
create function hh.public_content(p_brand text) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'side', p_brand,
    'priser', hh.setting('priser'),
    'levering', hh.setting('levering') || jsonb_build_object('senest', hh.add_workdays(hh.today(), (hh.setting('levering') ->> 'virkedager')::int)),
    'storrelseCm', hh.setting('storrelse_cm'),
    'butikk', hh.shop_state(),
    'betaling', jsonb_build_object('aktiv', coalesce((hh.setting('betaling') ->> 'aktiv')::boolean, false)),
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

-- ---------- Meldinger ----------
create function hh.fill(p_text text, o hh.orders) returns text language plpgsql stable as $$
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
  t := replace(t, '{{sendes}}', case when o.due_date is not null then 'Den sendes senest ' || hh.norsk_dato(o.due_date) || '.'
    else 'Vi spør ' || split_part(navn, ' ', 1) || ' om adressen. Pakken sendes innen ' || o.ship_days || ' virkedager etter at vi har fått den.' end);
  t := replace(t, '{{sporing}}', spor);
  if position('{{adresselenke}}' in t) > 0 then t := replace(t, '{{adresselenke}}', hh.page_url(o.brand, 'adresse', coalesce(o.address_token, ''))); end if;
  if position('{{bestillingslenke}}' in t) > 0 then t := replace(t, '{{bestillingslenke}}', hh.page_url(o.brand, 'bestilling', o.buyer_token)); end if;
  return btrim(regexp_replace(t, E'\n{3,}', E'\n\n', 'g'));
end $$;

-- Teksten i en melding, slik den skal se ut akkurat nå.
create function hh.message_text(m hh.templates, o hh.orders) returns text language sql stable as $$
  select case when o.is_test and m.channel = 'epost' then E'Dette er en prøvebestilling. Ingen penger er trukket, og ingen hamster blir sendt.\n\n' else '' end || hh.fill(m.body, o)
$$;
create function hh.message_to(m hh.templates, o hh.orders) returns text language sql immutable as $$
  select nullif(case m.channel when 'sms' then o.recipient_phone else o.buyer_email end, '')
$$;
create function hh.queue_message(o hh.orders, p_kind text) returns uuid language plpgsql as $$
declare m hh.templates; v uuid;
begin
  select * into m from hh.templates where kind = p_kind and brand = o.brand;
  if not found or hh.message_to(m, o) is null then return null; end if;
  insert into hh.messages (order_id, kind, channel, recipient, subject, body)
    values (o.id, p_kind, m.channel, hh.message_to(m, o), hh.fill(m.subject, o), hh.message_text(m, o)) returning id into v;
  return v;
end $$;
-- Meldinger som ligger klare, men ikke er sendt, skal alltid si det som gjelder nå.
create function hh.refresh_messages(p_order uuid default null, p_kind text default null, p_brand text default null) returns void language sql as $$
  update hh.messages x set recipient = coalesce(hh.message_to(m, o), x.recipient), subject = hh.fill(m.subject, o), body = hh.message_text(m, o)
  from hh.orders o, hh.templates m
  where x.status = 'klar' and x.order_id = o.id and m.kind = x.kind and m.brand = o.brand
    and (p_order is null or o.id = p_order) and (p_kind is null or m.kind = p_kind) and (p_brand is null or m.brand = p_brand)
$$;

-- ---------- Bestille ----------
create function hh.receipt(o hh.orders) returns jsonb language sql stable as $$
  select jsonb_build_object('nr', o.no, 'side', o.brand, 'prove', o.is_test, 'opprettet', o.created_at, 'hamster', o.hamster_id, 'brodering', o.embroidery,
    'pris', jsonb_build_object('hamster', o.price_hamster, 'brodering', o.price_embroidery, 'frakt', o.price_shipping, 'sum', o.price_total),
    'mottaker', jsonb_build_object('navn', o.recipient_name, 'mobil', o.recipient_phone), 'frist', o.due_date,
    'hilsenNokkel', g.token, 'adresseNokkel', o.address_token, 'bestillingNokkel', o.buyer_token,
    'hilsen', jsonb_build_object('type', g.kind, 'tekst', g.body, 'visAvsender', g.reveal_sender, 'avsender', g.sender_name))
  from hh.greetings g where g.order_id = o.id
$$;

create function hh.create_order(p jsonb) returns jsonb language plpgsql as $$
declare
  o hh.orders; h hh.hamsters; u hh.uploads; s jsonb;
  pr jsonb := hh.setting('priser');
  dager int := (hh.setting('levering') ->> 'virkedager')::int;
  aktiv boolean := coalesce((hh.setting('betaling') ->> 'aktiv')::boolean, false);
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
  select * into o from hh.orders where client_ref = ref;
  if found then return hh.receipt(o); end if;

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
      buyer_email, buyer_token, recipient_name, recipient_phone, address, zip, city, address_token, address_at, ship_days, due_date)
    values (case when aktiv then 'HH-' || nextval('hh.order_no_seq') else 'TEST-' || nextval('hh.test_no_seq') end,
      ref, v_side, not aktiv, h.id, v_emb, (pr ->> 'hamster')::int, case when v_emb <> '' then (pr ->> 'brodering')::int else 0 end, (pr ->> 'frakt')::int,
      case when aktiv then 'venter' else 'test' end,
      v_epost, hh.new_token(), v_navn, case when v_spor then v_mobil end,
      case when not v_spor then v_adr end, case when not v_spor then v_zip end, case when not v_spor then v_city end,
      case when v_spor then hh.new_token() end, case when not v_spor then now() end,
      dager, case when not v_spor then hh.add_workdays(hh.today(), dager) end)
    returning * into o;
  insert into hh.greetings (order_id, token, kind, body, media_path, media_type, reveal_sender, sender_name)
    values (o.id, hh.new_token(), v_type, case when v_type = 'tekst' then v_tekst else '' end, u.path, v_mime, v_vis, case when v_vis then v_avs else '' end);
  if u.id is not null then update hh.uploads set order_id = o.id where id = u.id; end if;

  perform hh.log(o.id, null, 'bestilt', case when v_side = 'frekk' then 'Bestilt på den frekke nettsiden' else 'Bestilt på den varme nettsiden' end);
  if not aktiv then      -- med ekte betaling sendes meldingene først når betalingen er bekreftet
    perform hh.queue_message(o, 'bekreftelse');
    if v_spor then perform hh.queue_message(o, 'spor_adresse'); end if;
  end if;
  return hh.receipt(o);
end $$;

-- ---------- Mottakeren åpner hilsenen ----------
create function hh.open_greeting(p_token text) returns jsonb language plpgsql as $$
declare g hh.greetings; o hh.orders; h hh.hamsters;
begin
  if p_token !~ '^[0-9a-f]{32}$' then return null; end if;
  select * into g from hh.greetings where token = p_token and hidden_at is null;
  if not found then return null; end if;
  select * into o from hh.orders where id = g.order_id;
  if o.cancelled_at is not null or o.payment = 'venter' then return null; end if;
  if o.shipped_at is not null and g.opened_at is null then
    update hh.greetings set opened_at = now() where order_id = o.id;
    perform hh.log(o.id, null, 'apnet', 'Hilsenen er åpnet for første gang');
  end if;
  select * into h from hh.hamsters where id = o.hamster_id;
  -- Aldri adresse, e-post eller ordrenummer her.
  return jsonb_build_object('side', o.brand, 'hamster', h.id, 'hamsterNavn', h.name, 'bilde', hh.image_url(h), 'brodering', o.embroidery,
    'type', g.kind, 'tekst', g.body, 'mediePath', g.media_path, 'medieType', g.media_type,
    'visAvsender', g.reveal_sender, 'avsender', case when g.reveal_sender then g.sender_name else '' end, 'meldt', g.reported_at is not null);
end $$;

create function hh.report_greeting(p_token text, p_grunn text) returns boolean language plpgsql as $$
declare v uuid;
begin
  update hh.greetings set reported_at = coalesce(reported_at, now()), report_reason = left(hh.lines(p_grunn), 500)
    where token = p_token returning order_id into v;
  if v is null then return false; end if;
  perform hh.log(v, null, 'meldt', 'Mottakeren har meldt fra om hilsenen');
  return true;
end $$;

-- ---------- Mottakeren skriver adressen selv. Siden får bare fornavnet. ----------
create function hh.address_request(p_token text) returns jsonb language sql stable as $$
  select jsonb_build_object('fornavn', split_part(recipient_name, ' ', 1), 'ferdig', address is not null)
  from hh.orders where address_token = p_token and cancelled_at is null
$$;

create function hh.save_address(p_token text, p jsonb) returns boolean language plpgsql as $$
declare o hh.orders; v_adr text := hh.line(p ->> 'adresse'); v_zip text := hh.line(p ->> 'postnr'); v_city text := hh.line(p ->> 'sted');
begin
  select * into o from hh.orders where address_token = p_token and cancelled_at is null for update;
  if not found then perform hh.fail('lenke', 'Denne lenken virker ikke lenger.'); end if;
  if o.address is not null then return true; end if;
  if v_adr = '' or char_length(v_adr) > 120 then perform hh.fail('mangler', 'Skriv gateadressen.', 'adresse'); end if;
  if v_zip !~ '^\d{4}$' then perform hh.fail('mangler', 'Fire sifre.', 'postnr'); end if;
  if v_city = '' or char_length(v_city) > 60 then perform hh.fail('mangler', 'Skriv poststedet.', 'sted'); end if;
  update hh.orders set address = v_adr, zip = v_zip, city = v_city, address_at = now(), due_date = hh.add_workdays(hh.today(), ship_days) where id = o.id;
  update hh.messages set status = 'droppet' where order_id = o.id and kind in ('spor_adresse', 'purring_adresse') and status = 'klar';
  perform hh.refresh_messages(o.id);
  perform hh.log(o.id, null, 'adresse', 'Mottakeren har skrevet adressen sin');
  return true;
end $$;

-- ---------- Kjøperen følger med og retter opp ----------
create function hh.buyer_view(p_token text) returns jsonb language plpgsql stable as $$
declare o hh.orders; h hh.hamsters; m hh.made; st text; laast boolean;
begin
  select * into o from hh.orders where buyer_token = p_token;
  if not found then return null; end if;
  select * into h from hh.hamsters where id = o.hamster_id;
  select * into m from hh.made where order_id = o.id;
  st := hh.stage(o);
  laast := o.cancelled_at is not null or o.shipped_at is not null or o.packed_at is not null;
  return jsonb_build_object('nr', o.no, 'side', o.brand, 'prove', o.is_test, 'bestilt', o.created_at,
    'steg', st, 'gjort', jsonb_build_object('sjekk', o.checked_at, 'hekle', o.made_at, 'brodere', o.stitched_at, 'pakke', o.packed_at, 'sende', o.shipped_at),
    'hamster', jsonb_build_object('id', h.id, 'navn', h.name, 'bilde', hh.image_url(h)), 'dittBilde', case when m.image_path is not null then '/bilder/' || m.image_path end,
    'brodering', o.embroidery, 'mottaker', o.recipient_name, 'adresse', o.address, 'postnr', o.zip, 'sted', o.city, 'venterAdresse', o.address is null,
    'adresseNokkel', case when o.address is null then o.address_token end,
    'frist', o.due_date, 'sum', o.price_total, 'sporing', o.tracking,
    'kanEndreOrd', not laast and o.embroidery <> '' and o.stitched_at is null,
    'kanEndreAdresse', not laast,
    'kanAvbestille', not laast and o.stitched_at is null);
end $$;

create function hh.buyer_change(p_token text, p jsonb) returns jsonb language plpgsql as $$
declare o hh.orders; v jsonb := hh.buyer_view(p_token); t text;
begin
  select * into o from hh.orders where buyer_token = p_token for update;
  if not found then perform hh.fail('lenke', 'Denne lenken virker ikke.'); end if;
  v := hh.buyer_view(p_token);
  if p ? 'brodering' then
    if not (v ->> 'kanEndreOrd')::boolean then perform hh.fail('for_sent', 'Vi har allerede begynt å brodere, så ordene kan ikke endres.', 'brodering'); end if;
    t := hh.line(p ->> 'brodering');
    if t = '' then perform hh.fail('mangler', 'Skriv minst ett tegn.', 'brodering'); end if;
    if char_length(t) > 80 then perform hh.fail('for_langt', 'Det er for mange tegn på magen.', 'brodering'); end if;
    update hh.orders set embroidery = t, checked_at = null where id = o.id;
    perform hh.log(o.id, null, 'endret', 'Kjøperen endret ordene fra «' || o.embroidery || '» til «' || t || '»');
  end if;
  if p ? 'adresse' then
    if not (v ->> 'kanEndreAdresse')::boolean then perform hh.fail('for_sent', 'Pakken er allerede klar, så adressen kan ikke endres her. Skriv til oss.', 'adresse'); end if;
    if hh.line(p ->> 'navn') = '' then perform hh.fail('mangler', 'Skriv navnet.', 'navn'); end if;
    if hh.line(p ->> 'adresse') = '' then perform hh.fail('mangler', 'Skriv gateadressen.', 'adresse'); end if;
    if hh.line(p ->> 'postnr') !~ '^\d{4}$' then perform hh.fail('mangler', 'Fire sifre.', 'postnr'); end if;
    if hh.line(p ->> 'sted') = '' then perform hh.fail('mangler', 'Skriv poststedet.', 'sted'); end if;
    update hh.orders set recipient_name = left(hh.line(p ->> 'navn'), 80), address = left(hh.line(p ->> 'adresse'), 120), zip = hh.line(p ->> 'postnr'), city = left(hh.line(p ->> 'sted'), 60),
      address_at = coalesce(address_at, now()), due_date = coalesce(due_date, hh.add_workdays(hh.today(), ship_days)), printed_at = null where id = o.id;
    update hh.messages set status = 'droppet' where order_id = o.id and kind in ('spor_adresse', 'purring_adresse') and status = 'klar';
    perform hh.log(o.id, null, 'endret', 'Kjøperen endret adressen');
  end if;
  if (p ->> 'avbestill')::boolean then
    if not (v ->> 'kanAvbestille')::boolean then perform hh.fail('for_sent', 'Vi har kommet for langt til at den kan avbestilles her. Skriv til oss.'); end if;
    update hh.orders set cancelled_at = now(), cancel_reason = 'Avbestilt av kjøperen' where id = o.id returning * into o;
    update hh.made set order_id = null where order_id = o.id;
    update hh.messages set status = 'droppet', error = 'avbestilt' where order_id = o.id and status = 'klar';
    perform hh.log(o.id, null, 'avbestilt', 'Avbestilt av kjøperen');
    perform hh.queue_message(o, 'avbestilt');
  end if;
  perform hh.refresh_messages(o.id);
  return hh.buyer_view(p_token);
end $$;
