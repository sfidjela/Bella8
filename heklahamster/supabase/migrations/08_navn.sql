-- Kjøperen skriver alltid navnet sitt, og bare vi får se det. Bestemt av eieren 23. desember 2026.
-- Dette er ikke navnet mottakeren får se. Det står i hh.greetings.sender_name, og der bestemmer kjøperen selv.
-- buyer_name vises bare i Verkstedet, og aldri til den som hekler. Det skal ikke i kvitteringen, i meldinger, på kjøperens side eller på lappene.
-- Alle låsene tas med en gang, så den som åpner en hilsen akkurat da, og denne endringen, ikke blir stående og vente på hverandre. Er noe i veien i mer enn tre sekunder, stopper den uten å ha endret noe.
do $$ begin set local lock_timeout = '3s'; lock table hh.greetings, hh.orders, hh.hamsters in access exclusive mode; end $$;
alter table hh.orders add column if not exists buyer_name text not null default '' check (char_length(buyer_name) <= 80);      -- tom på bestillinger fra før vi spurte

-- Som i 02, med navnet til kjøperen.
create or replace function hh.create_order(p jsonb) returns jsonb language plpgsql as $$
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
  v_kjoper text := hh.line(p ->> 'kjoper');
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
  if p ->> 'kjoper' is null then perform hh.fail('ugyldig', 'Bestillingen mangler noe. Last siden på nytt og prøv igjen.'); end if;      -- en fane fra før feltet kom
  if v_kjoper = '' then perform hh.fail('mangler', 'Skriv navnet ditt. Bare vi får se det.', 'kjoper'); end if;
  if position(' ' in v_kjoper) = 0 then perform hh.fail('mangler', 'Skriv både fornavn og etternavn.', 'kjoper'); end if;
  if char_length(v_kjoper) > 80 then perform hh.fail('for_langt', 'Navnet ditt er for langt. Det er plass til 80 tegn.', 'kjoper'); end if;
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
      buyer_name, buyer_email, buyer_token, recipient_name, recipient_phone, address, zip, city, address_token, address_at, ship_days, due_date)
    values (case when aktiv then 'HH-' || nextval('hh.order_no_seq') else 'TEST-' || nextval('hh.test_no_seq') end,
      ref, v_side, not aktiv, h.id, v_emb, (pr ->> 'hamster')::int, case when v_emb <> '' then (pr ->> 'brodering')::int else 0 end, (pr ->> 'frakt')::int,
      case when aktiv then 'venter' else 'test' end,
      v_kjoper, v_epost, hh.new_token(), v_navn, case when v_spor then v_mobil end,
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

-- ---------- Verkstedet ----------
-- Som i 06.
create or replace function hh.order_brief(o hh.orders, p_skjul boolean default false) returns jsonb language sql stable as $$
  select jsonb_build_object(
      'id', o.id, 'nr', o.no, 'rev', o.rev, 'side', o.brand, 'prove', o.is_test, 'bestilt', o.created_at,
      'hamster', (select jsonb_build_object('id', h.id, 'navn', h.name, 'bilde', hh.image_url(h)) from hh.hamsters h where h.id = o.hamster_id),
      'brodering', o.embroidery, 'hilsenType', g.kind,
      'steg', hh.stage(o), 'frist', o.due_date, 'dagerIgjen', o.due_date - hh.today(), 'vent', o.hold, 'harAdresse', o.address is not null,
      'gjort', jsonb_build_object('sjekk', o.checked_at, 'hekle', o.made_at, 'brodere', o.stitched_at, 'pakke', o.packed_at, 'sende', o.shipped_at),
      'skrevetUt', o.printed_at,
      'lappGammel', o.printed_at is null and exists (select 1 from hh.events e where e.order_id = o.id and e.kind = 'utskrift'),      -- det finnes en lapp på papir, men den viser ikke det som gjelder nå
      'notat', (select jsonb_build_object('tekst', e.text, 'hvem', (select name from hh.staff where user_id = e.staff_id), 'tid', e.at) from hh.events e where e.order_id = o.id and e.kind = 'notat' order by e.id desc limit 1),
      'paaHylla', case when o.cancelled_at is not null then (select m.no from hh.made m where m.from_order = o.id and m.order_id is null order by m.no desc limit 1) end,
      'tildelt', (select jsonb_build_object('id', s.user_id, 'navn', s.name) from hh.staff s where s.user_id = o.assigned_to),
      'laget', (select jsonb_build_object('id', m.id, 'nr', m.no, 'navn', m.name, 'bilde', case when m.image_path is not null then '/bilder/' || m.image_path end) from hh.made m where m.order_id = o.id),
      'meldt', g.reported_at is not null and g.hidden_at is null)
    || case when p_skjul then '{}'::jsonb else jsonb_build_object('mottaker', o.recipient_name, 'sted', o.city, 'kjoper', o.buyer_name, 'epost', o.buyer_email,
      'sum', o.price_total, 'betaling', o.payment, 'sporing', o.tracking,
      -- når mottakeren sist ble spurt om adressen, og om en slik melding ligger klar
      'adresseSpurt', (select max(m.sent_at) from hh.messages m where m.order_id = o.id and m.kind in ('spor_adresse', 'purring_adresse') and m.status = 'sendt'),
      'adresseMeldingKlar', exists (select 1 from hh.messages m where m.order_id = o.id and m.kind in ('spor_adresse', 'purring_adresse') and m.status = 'klar')) end
  from hh.greetings g where g.order_id = o.id
$$;
-- Som i 03. Ringer noen og sier hva de heter, skal bestillingen kunne finnes.
create or replace function hh.order_match(o hh.orders, f text, q text) returns boolean language sql stable as $$
  select case f when 'alle' then true when 'aktive' then o.shipped_at is null and o.cancelled_at is null
      when 'vent' then o.hold is not null and o.shipped_at is null and o.cancelled_at is null
      when 'adresse' then o.address is null and o.shipped_at is null and o.cancelled_at is null
      else hh.stage(o) = f end
    and (q = '' or position(lower(q) in lower(concat_ws(' ', o.no, o.recipient_name, o.buyer_name, o.buyer_email, o.embroidery, o.city, o.tracking))) > 0)
$$;
-- Som i 06. Det som er slettet, kan ikke skrives inn igjen fra en gammel fane.
create or replace function hh.a_ordre_endre(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare o hh.orders; gml hh.orders; t text; endret text[] := '{}'; ny_adresse boolean;
begin
  select * into o from hh.orders where id::text = p ->> 'id' for update;
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
  if o.address = 'slettet' then perform hh.fail('slettet', 'Alt om kjøperen og mottakeren er slettet, så ' || o.no || ' kan ikke endres.'); end if;
  if o.cancelled_at is not null then perform hh.fail('avbestilt', 'Bestillingen er avbestilt.'); end if;
  if o.shipped_at is not null and p ?| array['mottaker', 'mobil', 'adresse', 'brodering', 'hamster', 'frist', 'vent'] then perform hh.fail('sendt', o.no || ' er allerede sendt, så dette kan ikke endres.'); end if;
  if p ?| array['mottaker', 'adresse', 'brodering', 'hamster'] then perform hh.check_rev(o, p); end if;
  gml := o;
  if p ? 'mottaker' then t := hh.line(p ->> 'mottaker'); if t = '' or char_length(t) > 80 then perform hh.fail('mangler', 'Skriv navnet til mottakeren.', 'mottaker'); end if;
    if t <> o.recipient_name then o.recipient_name := t; endret := endret || 'navnet på mottakeren'::text; end if; end if;
  if p ? 'mobil' then t := right(regexp_replace(coalesce(p ->> 'mobil', ''), '\D', '', 'g'), 8); if t <> '' and t !~ '^[49]\d{7}$' then perform hh.fail('mangler', 'Skriv et norsk mobilnummer.', 'mobil'); end if;
    if nullif(t, '') is distinct from o.recipient_phone then o.recipient_phone := nullif(t, ''); endret := endret || 'mobilnummeret'::text; end if; end if;
  if p ? 'kjoper' then t := hh.line(p ->> 'kjoper');
    if t = '' and not coalesce((p ->> 'angre')::boolean, false) or char_length(t) > 80 then perform hh.fail('mangler', 'Skriv navnet til kjøperen.', 'kjoper'); end if;      -- «Angre» kan sette tilbake et navn som aldri var skrevet
    if t <> o.buyer_name then o.buyer_name := t; endret := endret || 'navnet på kjøperen'::text; end if; end if;
  if p ? 'epost' then t := lower(hh.line(p ->> 'epost')); if t !~ '^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$' then perform hh.fail('mangler', 'Skriv en e-postadresse.', 'epost'); end if;
    if t <> o.buyer_email then o.buyer_email := t; endret := endret || 'e-posten'::text; end if; end if;
  if p ? 'adresse' then
    if hh.line(p ->> 'adresse') = '' then perform hh.fail('mangler', 'Skriv gateadressen.', 'adresse'); end if;
    if hh.line(p ->> 'postnr') !~ '^\d{4}$' then perform hh.fail('mangler', 'Fire sifre.', 'postnr'); end if;
    if hh.line(p ->> 'sted') = '' then perform hh.fail('mangler', 'Skriv poststedet.', 'sted'); end if;
    if (left(hh.line(p ->> 'adresse'), 120), hh.line(p ->> 'postnr'), left(hh.line(p ->> 'sted'), 60)) is distinct from (o.address, o.zip, o.city) then
      o.address := left(hh.line(p ->> 'adresse'), 120); o.zip := hh.line(p ->> 'postnr'); o.city := left(hh.line(p ->> 'sted'), 60);
      if o.address_at is null then o.address_at := now(); o.due_date := hh.add_workdays(hh.today(), o.ship_days); end if;
      endret := endret || 'adressen'::text;
      update hh.messages set status = 'droppet' where order_id = o.id and kind in ('spor_adresse', 'purring_adresse') and status = 'klar';
    end if; end if;
  ny_adresse := (o.recipient_name, o.address, o.zip, o.city) is distinct from (gml.recipient_name, gml.address, gml.zip, gml.city);
  if ny_adresse then      -- lappen på pakken gjelder ikke lenger
    o.printed_at := null;
    if o.packed_at is not null then o.packed_at := null; endret := endret || 'så den må pakkes på nytt'::text; end if;
  end if;
  if p ? 'brodering' then t := hh.line(p ->> 'brodering'); if char_length(t) > 80 then perform hh.fail('for_langt', 'Det er for mange tegn på magen.', 'brodering'); end if;
    if t <> o.embroidery then endret := endret || ('ordene fra «' || o.embroidery || '» til «' || t || '»'); o.embroidery := t; o.stitched_at := null; o.packed_at := null; o.printed_at := null; end if; end if;
  if p ? 'hamster' then if not exists (select 1 from hh.hamsters where id = p ->> 'hamster') then perform hh.fail('hamster', 'Ukjent hamster.', 'hamster'); end if;
    if p ->> 'hamster' <> o.hamster_id then
      perform hh.shelve(o, p_staff);      -- den som alt er heklet, er av feil slag nå
      o.hamster_id := p ->> 'hamster'; o.printed_at := null; o.made_at := null; o.stitched_at := null; o.packed_at := null;
      endret := endret || ('hamsteren til ' || (select name from hh.hamsters where id = o.hamster_id)); end if; end if;
  if p ? 'frist' and (p ->> 'frist')::date is distinct from o.due_date then
    o.due_date := (p ->> 'frist')::date;
    if not coalesce((p ->> 'angre')::boolean, false) then
      if o.due_date < hh.today() then perform hh.fail('ugyldig', 'Den dagen er passert.', 'frist'); end if;
      if not hh.is_workday(o.due_date) then perform hh.fail('ugyldig', 'Posten er stengt den dagen. Velg en virkedag.', 'frist'); end if; end if;
    endret := endret || ('fristen til ' || coalesce(hh.norsk_dato(o.due_date), 'ingen')); end if;
  if p ? 'sporing' then o.tracking := nullif(upper(regexp_replace(coalesce(p ->> 'sporing', ''), '[^A-Za-z0-9]', '', 'g')), ''); endret := endret || 'sporingsnummeret'::text; end if;
  if p ? 'tildelt' then o.assigned_to := nullif(p ->> 'tildelt', '')::uuid; endret := endret || 'hvem som lager den'::text; end if;
  if p ? 'vent' then t := nullif(left(hh.line(p ->> 'vent'), 200), '');
    if t is distinct from o.hold then o.hold := t; perform hh.log(o.id, p_staff, 'vent', case when t is null then 'Ikke lenger på vent' else 'På vent: ' || t end); end if; end if;
  -- «Angre» rett etterpå: er det bare denne endringen som er gjort siden utskriften, gjelder lappene igjen.
  if coalesce((p ->> 'angre')::boolean, false) and p ?| array['mottaker', 'adresse', 'brodering', 'hamster'] and (select count(*) from hh.events e where e.order_id = o.id
    and e.kind in ('endret', 'adresse') and e.at > (select max(at) from hh.events where order_id = o.id and kind = 'utskrift')) = 1 then o.printed_at := now(); end if;
  update hh.orders set recipient_name = o.recipient_name, recipient_phone = o.recipient_phone, buyer_name = o.buyer_name, buyer_email = o.buyer_email, address = o.address, zip = o.zip, city = o.city,
    address_at = o.address_at, due_date = o.due_date, embroidery = o.embroidery, made_at = o.made_at, stitched_at = o.stitched_at, packed_at = o.packed_at, printed_at = o.printed_at, hamster_id = o.hamster_id,
    tracking = o.tracking, assigned_to = o.assigned_to, hold = o.hold where id = o.id;
  if cardinality(endret) > 0 then perform hh.log(o.id, p_staff, 'endret', 'Endret ' || array_to_string(endret, ', ') || case when ny_adresse then hh.old_address(gml) else '' end); end if;
  if o.hamster_id <> gml.hamster_id then perform hh.unshelve(o.id, p_staff); end if;      -- byttet tilbake: den første ligger der kanskje fortsatt
  perform hh.refresh_messages(o.id);
  return hh.a_ordre(jsonb_build_object('id', o.id), 'eier');
end $$;

-- ---------- Sletting ----------
-- Som i 07.
create or replace function hh.forget_person(ids uuid[]) returns void language plpgsql as $$
begin
  update hh.orders set recipient_name = 'Slettet', recipient_phone = null, address = 'slettet', zip = null, city = null, address_token = null, buyer_name = '', buyer_email = 'slettet', cancel_reason = null, hold = null, tracking = null where id = any(ids);
  delete from hh.messages where order_id = any(ids);
  delete from hh.events where order_id = any(ids) and kind in ('endret', 'notat', 'vent', 'adresse');
  update hh.events set text = 'Avbestilt' where order_id = any(ids) and kind = 'avbestilt' and text like 'Avbestilt: %';
  update hh.events set text = case when text like 'Sporingsnummeret er %' then 'Sporingsnummeret er skrevet inn' else regexp_replace(text, ' \([^()]*\)$', '') end where order_id = any(ids) and kind = 'steg';
end $$;

revoke execute on all functions in schema hh from public;
