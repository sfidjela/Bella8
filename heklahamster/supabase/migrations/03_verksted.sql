-- Verkstedet: alt de som jobber her kan gjøre. Én inngang, hh.admin(), som sjekker hvem som spør og hva de har lov til.

-- p_skjul: den som hekler trenger ikke navn, adresse, e-post eller pris, og får det heller ikke.
create function hh.order_brief(o hh.orders, p_skjul boolean default false) returns jsonb language sql stable as $$
  select jsonb_build_object(
      'id', o.id, 'nr', o.no, 'side', o.brand, 'prove', o.is_test, 'bestilt', o.created_at,
      'hamster', (select jsonb_build_object('id', h.id, 'navn', h.name, 'bilde', hh.image_url(h)) from hh.hamsters h where h.id = o.hamster_id),
      'brodering', o.embroidery, 'hilsenType', g.kind,
      'steg', hh.stage(o), 'frist', o.due_date, 'dagerIgjen', o.due_date - hh.today(), 'vent', o.hold, 'harAdresse', o.address is not null,
      'gjort', jsonb_build_object('sjekk', o.checked_at, 'hekle', o.made_at, 'brodere', o.stitched_at, 'pakke', o.packed_at, 'sende', o.shipped_at),
      'skrevetUt', o.printed_at,
      'tildelt', (select jsonb_build_object('id', s.user_id, 'navn', s.name) from hh.staff s where s.user_id = o.assigned_to),
      'laget', (select jsonb_build_object('id', m.id, 'nr', m.no, 'navn', m.name, 'bilde', case when m.image_path is not null then '/bilder/' || m.image_path end) from hh.made m where m.order_id = o.id),
      'meldt', g.reported_at is not null and g.hidden_at is null)
    || case when p_skjul then '{}'::jsonb else jsonb_build_object('mottaker', o.recipient_name, 'sted', o.city, 'epost', o.buyer_email,
      'sum', o.price_total, 'betaling', o.payment, 'sporing', o.tracking,
      -- når mottakeren sist ble spurt om adressen, og om en slik melding ligger klar
      'adresseSpurt', (select max(m.sent_at) from hh.messages m where m.order_id = o.id and m.kind in ('spor_adresse', 'purring_adresse') and m.status = 'sendt'),
      'adresseMeldingKlar', exists (select 1 from hh.messages m where m.order_id = o.id and m.kind in ('spor_adresse', 'purring_adresse') and m.status = 'klar')) end
  from hh.greetings g where g.order_id = o.id
$$;

create function hh.made_json(m hh.made) returns jsonb language sql stable as $$
  select jsonb_build_object('id', m.id, 'nr', m.no, 'hamster', m.hamster_id, 'hamsterNavn', (select name from hh.hamsters where id = m.hamster_id),
    'navn', m.name, 'lagetAv', m.maker, 'notat', m.note, 'bildePath', m.image_path, 'bilde', case when m.image_path is not null then '/bilder/' || m.image_path end,
    'publisert', m.published, 'ordre', (select jsonb_build_object('id', o.id, 'nr', o.no, 'steg', hh.stage(o)) from hh.orders o where o.id = m.order_id), 'laget', m.created_at)
$$;

create function hh.message_json(m hh.messages) returns jsonb language sql stable as $$
  select jsonb_build_object('id', m.id, 'type', m.kind, 'kanal', m.channel, 'til', m.recipient, 'emne', m.subject, 'tekst', m.body, 'status', m.status,
    'laget', m.created_at, 'sendt', m.sent_at, 'auto', m.auto, 'feil', m.error, 'ordre', (select jsonb_build_object('id', o.id, 'nr', o.no, 'side', o.brand, 'mottaker', o.recipient_name, 'prove', o.is_test) from hh.orders o where o.id = m.order_id))
$$;

create function hh.a_idag(p_rolle text) returns jsonb language plpgsql stable as $$
declare skjul boolean := p_rolle = 'hekler'; r jsonb;
begin
  select jsonb_build_object(
    'ordrer', coalesce((select jsonb_agg(hh.order_brief(o, skjul) order by o.hold is not null, o.due_date nulls last, o.created_at)
      from hh.orders o where o.shipped_at is null and o.cancelled_at is null and (not skjul or hh.stage(o) in ('hekle', 'brodere'))), '[]'),
    'hylla', coalesce((select jsonb_agg(hh.made_json(m) order by m.no) from hh.made m where m.order_id is null), '[]'),
    'idag', hh.today(), 'erVirkedag', hh.is_workday(hh.today())) into r;
  if skjul then return r; end if;
  return r || jsonb_build_object(
    'meldinger', coalesce((select jsonb_agg(hh.message_json(m) order by m.created_at) from hh.messages m where m.status = 'klar'), '[]'),
    'meldt', coalesce((select jsonb_agg(hh.order_brief(o)) from hh.orders o join hh.greetings g on g.order_id = o.id where g.reported_at is not null and g.hidden_at is null), '[]'),
    'butikk', hh.shop_state(),
    'sendtUka', (select count(*) from hh.orders where shipped_at >= date_trunc('week', now() at time zone 'Europe/Oslo') at time zone 'Europe/Oslo'),
    'nyeUka', (select count(*) from hh.orders where cancelled_at is null and created_at >= date_trunc('week', now() at time zone 'Europe/Oslo') at time zone 'Europe/Oslo'));
end $$;

create function hh.order_match(o hh.orders, f text, q text) returns boolean language sql stable as $$
  select case f when 'alle' then true when 'aktive' then o.shipped_at is null and o.cancelled_at is null
      when 'vent' then o.hold is not null and o.shipped_at is null and o.cancelled_at is null
      when 'adresse' then o.address is null and o.shipped_at is null and o.cancelled_at is null
      else hh.stage(o) = f end
    and (q = '' or position(lower(q) in lower(concat_ws(' ', o.no, o.recipient_name, o.buyer_email, o.embroidery, o.city, o.tracking))) > 0)
$$;
create function hh.a_ordrer(p jsonb) returns jsonb language sql stable as $$
  with inn as (select coalesce(p ->> 'filter', 'aktive') f, hh.line(p ->> 'sok') q, greatest(coalesce((p ->> 'fra')::int, 0), 0) fra,
      least(greatest(coalesce((p ->> 'antall')::int, 50), 1), 200) antall),
    treff as (select o from hh.orders o, inn where hh.order_match(o, inn.f, inn.q))
  select jsonb_build_object('antall', (select count(*) from treff),
    'ordrer', coalesce((select jsonb_agg(hh.order_brief(x.o)) from (select o from treff order by (o).created_at desc offset (select fra from inn) limit (select antall from inn)) x), '[]'))
$$;

create function hh.a_ordre(p jsonb, p_rolle text) returns jsonb language plpgsql stable as $$
declare o hh.orders; g hh.greetings; skjul boolean := p_rolle = 'hekler';
begin
  select * into o from hh.orders where id::text = p ->> 'id' or no = upper(p ->> 'id');
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
  if skjul then
    return hh.order_brief(o, true) || jsonb_build_object('logg', coalesce((select jsonb_agg(jsonb_build_object('tid', e.at, 'type', e.kind, 'tekst', e.text,
      'hvem', (select name from hh.staff where user_id = e.staff_id)) order by e.at desc, e.id desc) from hh.events e where e.order_id = o.id and e.kind in ('steg', 'notat')), '[]'));
  end if;
  select * into g from hh.greetings where order_id = o.id;
  return hh.order_brief(o) || jsonb_build_object(
    'adresse', o.address, 'postnr', o.zip, 'mobil', o.recipient_phone, 'spurteMottaker', o.address_token is not null, 'adresseFikk', o.address_at,
    'adresseLenke', case when o.address is null and o.address_token is not null then hh.page_url(o.brand, 'adresse', o.address_token) end,
    'bestillingLenke', hh.page_url(o.brand, 'bestilling', o.buyer_token),
    'priser', jsonb_build_object('hamster', o.price_hamster, 'brodering', o.price_embroidery, 'frakt', o.price_shipping, 'sum', o.price_total),
    'avbestiltGrunn', o.cancel_reason, 'avbestilt', o.cancelled_at, 'sendt', o.shipped_at,
    'hilsen', jsonb_build_object('type', g.kind, 'tegn', char_length(g.body), 'visAvsender', g.reveal_sender, 'apnet', g.opened_at, 'meldt', g.reported_at, 'meldtGrunn', g.report_reason, 'skjult', g.hidden_at),
    'meldinger', coalesce((select jsonb_agg(hh.message_json(m) order by m.created_at desc) from hh.messages m where m.order_id = o.id), '[]'),
    'logg', coalesce((select jsonb_agg(jsonb_build_object('tid', e.at, 'type', e.kind, 'tekst', e.text, 'hvem', (select name from hh.staff where user_id = e.staff_id)) order by e.at desc, e.id desc)
      from hh.events e where e.order_id = o.id), '[]'));
end $$;

-- Ett steg ferdig (eller angret) for én eller mange bestillinger.
create function hh.a_steg(p_staff uuid, p jsonb, p_rolle text) returns jsonb language plpgsql as $$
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

create function hh.a_ordre_endre(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare o hh.orders; t text; endret text[] := '{}';
begin
  select * into o from hh.orders where id::text = p ->> 'id' for update;
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
  if o.cancelled_at is not null then perform hh.fail('avbestilt', 'Bestillingen er avbestilt.'); end if;
  if p ? 'mottaker' then t := hh.line(p ->> 'mottaker'); if t = '' or char_length(t) > 80 then perform hh.fail('mangler', 'Skriv navnet til mottakeren.', 'mottaker'); end if;
    if t <> o.recipient_name then o.recipient_name := t; endret := endret || 'navnet'::text; end if; end if;
  if p ? 'mobil' then t := right(regexp_replace(coalesce(p ->> 'mobil', ''), '\D', '', 'g'), 8); if t <> '' and t !~ '^[49]\d{7}$' then perform hh.fail('mangler', 'Skriv et norsk mobilnummer.', 'mobil'); end if;
    if nullif(t, '') is distinct from o.recipient_phone then o.recipient_phone := nullif(t, ''); endret := endret || 'mobilnummeret'::text; end if; end if;
  if p ? 'epost' then t := lower(hh.line(p ->> 'epost')); if t !~ '^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$' then perform hh.fail('mangler', 'Skriv en e-postadresse.', 'epost'); end if;
    if t <> o.buyer_email then o.buyer_email := t; endret := endret || 'e-posten'::text; end if; end if;
  if p ? 'adresse' then
    if hh.line(p ->> 'adresse') = '' then perform hh.fail('mangler', 'Skriv gateadressen.', 'adresse'); end if;
    if hh.line(p ->> 'postnr') !~ '^\d{4}$' then perform hh.fail('mangler', 'Fire sifre.', 'postnr'); end if;
    if hh.line(p ->> 'sted') = '' then perform hh.fail('mangler', 'Skriv poststedet.', 'sted'); end if;
    if (left(hh.line(p ->> 'adresse'), 120), hh.line(p ->> 'postnr'), left(hh.line(p ->> 'sted'), 60)) is distinct from (o.address, o.zip, o.city) then
      o.address := left(hh.line(p ->> 'adresse'), 120); o.zip := hh.line(p ->> 'postnr'); o.city := left(hh.line(p ->> 'sted'), 60);
      if o.address_at is null then o.address_at := now(); o.due_date := hh.add_workdays(hh.today(), o.ship_days); end if;
      o.printed_at := null; endret := endret || 'adressen'::text;
      update hh.messages set status = 'droppet' where order_id = o.id and kind in ('spor_adresse', 'purring_adresse') and status = 'klar';
    end if; end if;
  if p ? 'brodering' then t := hh.line(p ->> 'brodering'); if char_length(t) > 80 then perform hh.fail('for_langt', 'Det er for mange tegn på magen.', 'brodering'); end if;
    if t <> o.embroidery then endret := endret || ('ordene fra «' || o.embroidery || '» til «' || t || '»'); o.embroidery := t; o.stitched_at := null; o.packed_at := null; o.printed_at := null; end if; end if;
  if p ? 'hamster' then if not exists (select 1 from hh.hamsters where id = p ->> 'hamster') then perform hh.fail('hamster', 'Ukjent hamster.', 'hamster'); end if;
    if p ->> 'hamster' <> o.hamster_id then o.hamster_id := p ->> 'hamster'; o.printed_at := null; endret := endret || 'hamsteren'::text; end if; end if;
  if p ? 'frist' then o.due_date := (p ->> 'frist')::date; endret := endret || ('fristen til ' || coalesce(hh.norsk_dato(o.due_date), 'ingen')); end if;
  if p ? 'sporing' then o.tracking := nullif(upper(regexp_replace(coalesce(p ->> 'sporing', ''), '[^A-Za-z0-9]', '', 'g')), ''); endret := endret || 'sporingsnummeret'::text; end if;
  if p ? 'tildelt' then o.assigned_to := nullif(p ->> 'tildelt', '')::uuid; endret := endret || 'hvem som lager den'::text; end if;
  if p ? 'vent' then t := nullif(left(hh.line(p ->> 'vent'), 200), '');
    if t is distinct from o.hold then o.hold := t; perform hh.log(o.id, p_staff, 'vent', case when t is null then 'Ikke lenger på vent' else 'På vent: ' || t end); end if; end if;
  update hh.orders set recipient_name = o.recipient_name, recipient_phone = o.recipient_phone, buyer_email = o.buyer_email, address = o.address, zip = o.zip, city = o.city,
    address_at = o.address_at, due_date = o.due_date, embroidery = o.embroidery, stitched_at = o.stitched_at, packed_at = o.packed_at, printed_at = o.printed_at, hamster_id = o.hamster_id,
    tracking = o.tracking, assigned_to = o.assigned_to, hold = o.hold where id = o.id;
  if cardinality(endret) > 0 then perform hh.log(o.id, p_staff, 'endret', 'Endret ' || array_to_string(endret, ', ')); end if;
  perform hh.refresh_messages(o.id);
  return hh.a_ordre(jsonb_build_object('id', o.id), 'eier');
end $$;

create function hh.a_avbestill(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare o hh.orders;
begin
  select * into o from hh.orders where id::text = p ->> 'id' for update;
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
  if coalesce((p ->> 'angre')::boolean, false) then
    update hh.orders set cancelled_at = null, cancel_reason = null where id = o.id;
    delete from hh.messages where order_id = o.id and kind = 'avbestilt' and status = 'klar';
    update hh.messages set status = 'klar', error = null where order_id = o.id and status = 'droppet' and error = 'avbestilt';
    perform hh.refresh_messages(o.id);
    perform hh.log(o.id, p_staff, 'gjenopprettet', 'Tatt opp igjen');
  else
    if o.shipped_at is not null then perform hh.fail('sendt', 'Den er allerede sendt og kan ikke avbestilles.'); end if;
    if o.cancelled_at is null then
      update hh.orders set cancelled_at = now(), cancel_reason = left(hh.line(p ->> 'grunn'), 200) where id = o.id returning * into o;
      update hh.made set order_id = null where order_id = o.id;
      update hh.messages set status = 'droppet', error = 'avbestilt' where order_id = o.id and status = 'klar';
      perform hh.log(o.id, p_staff, 'avbestilt', 'Avbestilt' || case when coalesce(o.cancel_reason, '') <> '' then ': ' || o.cancel_reason else '' end);
      perform hh.queue_message(o, 'avbestilt');
    end if;
  end if;
  return hh.a_ordre(jsonb_build_object('id', o.id), 'eier');
end $$;

-- Det som skal på papir. Her, og bare her, får verkstedet lenken i QR-koden.
-- Forhåndsvisning merker ingenting. «skrevetUt» sendes først når utskriften er gjort.
create function hh.a_lapper(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare r jsonb; v uuid;
begin
  if coalesce((p ->> 'skrevetUt')::boolean, false) then
    for v in select id from hh.orders where id in (select x::uuid from jsonb_array_elements_text(p -> 'ids') x) loop
      update hh.orders set printed_at = now() where id = v; perform hh.log(v, p_staff, 'utskrift', 'Skrevet ut');
    end loop;
  end if;
  select coalesce(jsonb_agg(hh.order_brief(o) || jsonb_build_object('adresse', o.address, 'postnr', o.zip, 'mobil', o.recipient_phone, 'hilsenLenke', hh.page_url(o.brand, 'hilsen', g.token)) order by o.due_date nulls last, o.created_at), '[]')
    into r from hh.orders o join hh.greetings g on g.order_id = o.id where o.id in (select x::uuid from jsonb_array_elements_text(p -> 'ids') x);
  return jsonb_build_object('lapper', r);
end $$;

-- Skannet QR-kode, lenke eller ordrenummer → bestillingen. Hilsenen åpnes ikke.
create function hh.a_finn(p jsonb) returns jsonb language plpgsql stable as $$
declare t text := hh.line(p ->> 'tekst'); tok text := substring(lower(t) from '[0-9a-f]{32}'); o hh.orders; hva text;
begin
  if tok is not null then
    select x.* into o from hh.orders x join hh.greetings g on g.order_id = x.id where g.token = tok; if found then hva := 'hilsen'; end if;
    if hva is null then select * into o from hh.orders where address_token = tok or buyer_token = tok; if found then hva := 'lenke'; end if; end if;
  end if;
  if hva is null then
    select * into o from hh.orders where no = upper(coalesce(substring(upper(t) from '(?:HH|TEST)-\d+'), t)) or no in ('HH-' || t, 'TEST-' || t) order by is_test limit 1;
    if found then hva := 'nummer'; end if;
  end if;
  if hva is null then perform hh.fail('finnes_ikke', 'Fant ingen bestilling med den koden.'); end if;
  return jsonb_build_object('id', o.id, 'nr', o.no, 'steg', hh.stage(o), 'treff', hva);
end $$;

-- ---------- Hamstere ----------
create function hh.hamster_json(h hh.hamsters) returns jsonb language sql stable as $$
  select jsonb_build_object('id', h.id, 'navn', h.name, 'rekkefolge', h.sort, 'aktiv', h.active, 'innebygd', h.built_in, 'bildePath', h.image_path, 'utklippPath', h.cut_path,
    'bilde', hh.image_url(h), 'utklipp', case when h.cut_path is not null then '/bilder/' || h.cut_path end, 'mage', h.belly, 'bred', h.width, 'farge', h.tint, 'tekster', h.texts,
    'bestilt', (select count(*) from hh.orders where hamster_id = h.id and cancelled_at is null))
$$;

create function hh.a_hamster_lagre(p jsonb) returns jsonb language plpgsql as $$
declare h hh.hamsters; v_id text := p ->> 'id'; v_navn text := hh.line(p ->> 'navn'); b jsonb := p -> 'mage'; ny boolean := v_id is null;
begin
  if ny then
    if v_navn = '' then perform hh.fail('mangler', 'Gi hamsteren et navn.', 'navn'); end if;
    v_id := left(trim(both '-' from regexp_replace(replace(replace(replace(lower(v_navn), 'æ', 'ae'), 'ø', 'o'), 'å', 'a'), '[^a-z0-9]+', '-', 'g')), 24);
    if char_length(v_id) < 2 then v_id := 'hamster'; end if;
    while exists (select 1 from hh.hamsters where id = v_id) loop v_id := left(v_id, 24) || '-' || (floor(random() * 900) + 100)::int; end loop;
    insert into hh.hamsters (id, name, active, sort) values (v_id, v_navn, false, (select coalesce(max(sort), 0) + 10 from hh.hamsters));
  end if;
  select * into h from hh.hamsters where id = v_id for update;
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den hamsteren.'); end if;
  if p ? 'navn' then if v_navn = '' or char_length(v_navn) > 40 then perform hh.fail('mangler', 'Navnet må ha mellom 2 og 40 tegn.', 'navn'); end if; h.name := v_navn; end if;
  if p ? 'bildePath' then h.image_path := nullif(p ->> 'bildePath', ''); end if;
  if p ? 'utklippPath' then h.cut_path := nullif(p ->> 'utklippPath', ''); end if;
  if b is not null and jsonb_typeof(b) = 'object' then
    if not ((b ->> 'x')::numeric between 0 and 100 and (b ->> 'y')::numeric between 0 and 100 and (b ->> 'w')::numeric between 10 and 90) then perform hh.fail('ugyldig', 'Lappen må ligge på bildet.', 'mage'); end if;
    h.belly := jsonb_build_object('x', round((b ->> 'x')::numeric, 1), 'y', round((b ->> 'y')::numeric, 1), 'w', round((b ->> 'w')::numeric, 1)); end if;
  if p ? 'bred' then h.width := (p ->> 'bred')::numeric; end if;
  if p ? 'farge' then h.tint := p ->> 'farge'; end if;
  if p ? 'tekster' then h.texts := jsonb_build_object(
    'varm', jsonb_strip_nulls(jsonb_build_object('line', nullif(left(hh.line(p #>> '{tekster,varm,line}'), 120), ''))),
    'frekk', jsonb_strip_nulls(jsonb_build_object('line', nullif(left(hh.line(p #>> '{tekster,frekk,line}'), 120), ''), 'mark', nullif(left(hh.line(p #>> '{tekster,frekk,mark}'), 120), ''), 'alibi', nullif(left(hh.line(p #>> '{tekster,frekk,alibi}'), 120), '')))); end if;
  if p ? 'aktiv' then h.active := (p ->> 'aktiv')::boolean; end if;
  if h.active and h.image_path is null and not h.built_in then perform hh.fail('mangler', 'Legg inn et bilde før hamsteren vises i butikken.', 'bilde'); end if;
  if not h.active and not exists (select 1 from hh.hamsters where active and id <> h.id) then perform hh.fail('siste', 'Det må være minst én hamster å velge i butikken.'); end if;
  update hh.hamsters set name = h.name, image_path = h.image_path, cut_path = h.cut_path, belly = h.belly, width = h.width, tint = h.tint, texts = h.texts, active = h.active, updated_at = now()
    where id = h.id returning * into h;
  return hh.hamster_json(h);
end $$;

create function hh.a_laget_lagre(p_staff uuid, p jsonb, p_rolle text) returns jsonb language plpgsql as $$
declare m hh.made; o hh.orders;
begin
  if coalesce(p ->> 'id', '') = '' then insert into hh.made (created_by) values (p_staff) returning * into m;
  else select * into m from hh.made where id::text = p ->> 'id' for update; if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den hamsteren.'); end if; end if;
  if p ? 'hamster' then m.hamster_id := nullif(p ->> 'hamster', ''); end if;
  if p ? 'navn' then m.name := left(hh.line(p ->> 'navn'), 40); end if;
  if p ? 'lagetAv' then m.maker := left(hh.line(p ->> 'lagetAv'), 40); end if;
  if p ? 'notat' then m.note := left(hh.lines(p ->> 'notat'), 500); end if;
  if p ? 'bildePath' then m.image_path := nullif(p ->> 'bildePath', ''); end if;
  if p ? 'publisert' then
    if p_rolle = 'hekler' and (p ->> 'publisert')::boolean then perform hh.fail('ingen_tilgang', 'Verkstedet bestemmer hva som vises på nettsiden.'); end if;
    m.published := (p ->> 'publisert')::boolean; end if;
  if m.published and m.image_path is null then perform hh.fail('mangler', 'Legg inn et bilde før den vises på nettsiden.', 'bilde'); end if;
  if p ? 'ordre' then
    if coalesce(p ->> 'ordre', '') = '' then
      if m.order_id is not null then
        select * into o from hh.orders where id = m.order_id for update;
        if o.shipped_at is not null then perform hh.fail('sendt', 'Den er allerede sendt.'); end if;
        if o.packed_at is not null then perform hh.fail('rekkefolge', o.no || ' er pakket. Angre pakkingen først.'); end if;
        update hh.orders set made_at = null where id = o.id;      -- uten hamster er den ikke ferdig heklet
        perform hh.log(o.id, p_staff, 'hylla', 'Hamster nr. ' || m.no || ' er lagt tilbake på hylla');
      end if;
      m.order_id := null;
    else
      select * into o from hh.orders where id::text = p ->> 'ordre' for update;
      if not found or o.cancelled_at is not null or o.shipped_at is not null then perform hh.fail('finnes_ikke', 'Den bestillingen kan ikke få en hamster nå.'); end if;
      update hh.made set order_id = null where order_id = o.id and id <> m.id;
      m.order_id := o.id;
      if o.made_at is null then update hh.orders set made_at = now() where id = o.id; end if;
      perform hh.log(o.id, p_staff, 'hylla', 'Fikk hamster nr. ' || m.no || ' fra hylla');
    end if; end if;
  update hh.made set hamster_id = m.hamster_id, name = m.name, maker = m.maker, note = m.note, image_path = m.image_path, published = m.published, order_id = m.order_id where id = m.id returning * into m;
  return hh.made_json(m);
end $$;

-- ---------- Innstillinger, tekster og folk ----------
create function hh.a_innstilling_lagre(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare k text := p ->> 'nokkel'; v jsonb := p -> 'verdi'; r jsonb; x text;
begin
  case k
    when 'priser' then
      if not ((v ->> 'hamster') ~ '^\d{1,5}$' and (v ->> 'brodering') ~ '^\d{1,5}$' and (v ->> 'frakt') ~ '^\d{1,4}$') or (v ->> 'hamster')::int < 1 then perform hh.fail('ugyldig', 'Skriv prisene som hele kroner.', 'priser'); end if;
      r := jsonb_build_object('hamster', (v ->> 'hamster')::int, 'brodering', (v ->> 'brodering')::int, 'frakt', (v ->> 'frakt')::int);
    when 'levering' then
      if (v ->> 'virkedager') !~ '^\d{1,2}$' or (v ->> 'virkedager')::int < 1 then perform hh.fail('ugyldig', 'Skriv antall virkedager.', 'virkedager'); end if;
      r := jsonb_build_object('virkedager', (v ->> 'virkedager')::int);
    when 'butikk' then
      if coalesce(v ->> 'maks', '') <> '' and (v ->> 'maks') !~ '^\d{1,4}$' then perform hh.fail('ugyldig', 'Skriv et helt tall, eller la feltet stå tomt.', 'maks'); end if;
      r := jsonb_build_object('apen', coalesce((v ->> 'apen')::boolean, true), 'melding', left(hh.line(v ->> 'melding'), 200), 'maks', nullif(v ->> 'maks', '')::int);
    when 'firma' then
      x := regexp_replace(coalesce(v ->> 'orgnr', ''), '\s', '', 'g');
      if x <> '' and x !~ '^\d{9}$' then perform hh.fail('ugyldig', 'Organisasjonsnummeret har ni sifre.', 'orgnr'); end if;
      r := jsonb_build_object('navn', left(hh.line(v ->> 'navn'), 80), 'orgnr', x, 'mva', coalesce((v ->> 'mva')::boolean, false), 'adresse', left(hh.line(v ->> 'adresse'), 120), 'postnr', left(hh.line(v ->> 'postnr'), 4),
        'sted', left(hh.line(v ->> 'sted'), 60), 'epost', left(hh.line(v ->> 'epost'), 120), 'telefon', left(hh.line(v ->> 'telefon'), 30));
    when 'forslag_varm', 'forslag_frekk' then
      select coalesce(jsonb_agg(hh.line(e)), '[]') into r from jsonb_array_elements_text(v) e where hh.line(e) <> '';
      if jsonb_array_length(r) not between 1 and 12 then perform hh.fail('ugyldig', 'Skriv mellom ett og tolv forslag.', k); end if;
      if exists (select 1 from jsonb_array_elements_text(r) e where char_length(e) > 20) then perform hh.fail('for_langt', 'Hvert forslag kan ha 20 tegn.', k); end if;
    when 'storrelse_cm' then
      if (v #>> '{}') !~ '^\d{1,2}$' then perform hh.fail('ugyldig', 'Skriv høyden i hele centimeter.', k); end if; r := to_jsonb((v #>> '{}')::int);
    when 'lagring' then
      r := jsonb_build_object('adresseDager', nullif(v ->> 'adresseDager', '')::int, 'hilsenDager', nullif(v ->> 'hilsenDager', '')::int);
      if (r ->> 'adresseDager')::int < 14 or (r ->> 'hilsenDager')::int < 30 then perform hh.fail('ugyldig', 'Adresser må lagres i minst 14 dager og hilsener i minst 30.', k); end if;
    when 'betaling' then perform hh.fail('ingen_tilgang', 'Betaling slås på når avtalen er på plass og prøvekjøpet er godkjent.');
    else perform hh.fail('ugyldig', 'Ukjent innstilling.');
  end case;
  insert into hh.settings (key, value, updated_by) values (k, r, p_staff) on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = p_staff;
  return r;
end $$;

create function hh.a_tekst_lagre(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare e record; v_side text := p ->> 'side';
begin
  if v_side is null or v_side not in ('varm', 'frekk') then perform hh.fail('ugyldig', 'Velg hvilken nettside.'); end if;
  for e in select key, value #>> '{}' as v from jsonb_each(p -> 'tekster') loop
    if e.v is null then delete from hh.texts where brand = v_side and key = e.key;
    else
      if char_length(e.v) > 2000 then perform hh.fail('for_langt', 'Teksten er for lang.', e.key); end if;
      if hh.lines(e.v) = '' then perform hh.fail('mangler', 'Teksten kan ikke være tom. Velg «Tilbake til originalen» hvis du angrer.', e.key); end if;
      insert into hh.texts (brand, key, value, updated_by) values (v_side, e.key, hh.lines(e.v), p_staff) on conflict (brand, key) do update set value = excluded.value, updated_at = now(), updated_by = p_staff;
    end if;
  end loop;
  return coalesce((select jsonb_object_agg(key, value) from hh.texts where brand = v_side), '{}');
end $$;

create function hh.a_folk() returns jsonb language sql stable as $$
  select jsonb_build_object(
    'folk', coalesce((select jsonb_agg(jsonb_build_object('id', user_id, 'navn', name, 'epost', email, 'rolle', role, 'aktiv', active, 'sistInne', seen_at) order by active desc, created_at) from hh.staff), '[]'),
    'invitasjoner', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'navn', coalesce(s.name, i.name), 'rolle', i.role, 'nyttPassord', i.user_id is not null, 'utloper', i.expires_at) order by i.created_at desc)
      from hh.invites i left join hh.staff s on s.user_id = i.user_id where i.used_at is null and i.expires_at > now()), '[]'))
$$;

create function hh.a_inviter(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare kode text := hh.new_token(); s hh.staff; v_navn text := left(hh.line(p ->> 'navn'), 60); v_rolle text := p ->> 'rolle';
begin
  if coalesce(p ->> 'bruker', '') <> '' then
    select * into s from hh.staff where user_id::text = p ->> 'bruker'; if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den personen.'); end if;
    v_navn := s.name; v_rolle := s.role;
  elsif v_navn = '' then perform hh.fail('mangler', 'Skriv navnet.', 'navn'); end if;
  if v_rolle is null or v_rolle not in ('eier', 'verksted', 'hekler') then perform hh.fail('ugyldig', 'Velg hva personen skal gjøre.', 'rolle'); end if;
  insert into hh.invites (code_hash, name, role, user_id, created_by, expires_at)
    values (encode(extensions.digest(kode, 'sha256'), 'hex'), v_navn, v_rolle, s.user_id, p_staff, now() + interval '7 days');
  return jsonb_build_object('kode', kode, 'lenke', rtrim(hh.setting('nettsted') #>> '{}', '/') || '/verksted/#inviter=' || kode, 'navn', v_navn, 'rolle', v_rolle);
end $$;

create function hh.a_folk_endre(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare s hh.staff;
begin
  if p ? 'slettInvitasjon' then delete from hh.invites where id::text = p ->> 'slettInvitasjon' and used_at is null; return hh.a_folk(); end if;
  select * into s from hh.staff where user_id::text = p ->> 'id' for update; if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den personen.'); end if;
  if p ? 'navn' then s.name := left(hh.line(p ->> 'navn'), 60); if s.name = '' then perform hh.fail('mangler', 'Skriv navnet.', 'navn'); end if; end if;
  if p ? 'rolle' then if p ->> 'rolle' not in ('eier', 'verksted', 'hekler') then perform hh.fail('ugyldig', 'Velg hva personen skal gjøre.', 'rolle'); end if; s.role := p ->> 'rolle'; end if;
  if p ? 'aktiv' then s.active := (p ->> 'aktiv')::boolean; end if;
  if (s.role <> 'eier' or not s.active) and not exists (select 1 from hh.staff where role = 'eier' and active and user_id <> s.user_id) then
    perform hh.fail('siste', 'Det må alltid være minst én eier.'); end if;
  update hh.staff set name = s.name, role = s.role, active = s.active where user_id = s.user_id;
  return hh.a_folk();
end $$;

-- ---------- Tall ----------
create function hh.a_tall(p jsonb) returns jsonb language sql stable as $$
  with inn as (select coalesce((p ->> 'prove')::boolean, false) prove, date_trunc('week', now() at time zone 'Europe/Oslo') uke),
    o as (select x.*, (x.created_at at time zone 'Europe/Oslo') lokal from hh.orders x, inn where x.is_test = inn.prove and x.payment <> 'venter'),
    ok as (select * from o where cancelled_at is null)
  select jsonb_build_object(
    'bestillinger', (select count(*) from ok), 'sum', (select coalesce(sum(price_total), 0) from ok), 'avbestilt', (select count(*) from o where cancelled_at is not null),
    'sendt', (select count(*) from ok where shipped_at is not null),
    'snittDager', (select round(avg(extract(epoch from shipped_at - coalesce(address_at, created_at)) / 86400)::numeric, 1) from ok where shipped_at is not null),
    'forSent', (select count(*) from ok where shipped_at is not null and (shipped_at at time zone 'Europe/Oslo')::date > due_date),
    'medOrd', (select count(*) from ok where embroidery <> ''),
    'sider', (select jsonb_build_object('varm', count(*) filter (where brand = 'varm'), 'frekk', count(*) filter (where brand = 'frekk')) from ok),
    'hilsener', (select jsonb_build_object('tekst', count(*) filter (where g.kind = 'tekst'), 'lyd', count(*) filter (where g.kind = 'lyd'), 'video', count(*) filter (where g.kind = 'video'), 'apnet', count(*) filter (where g.opened_at is not null)) from ok join hh.greetings g on g.order_id = ok.id),
    'hamstere', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'navn', h.name, 'antall', q.n) order by q.n desc) from (select hamster_id, count(*) n from ok group by 1) q join hh.hamsters h on h.id = q.hamster_id), '[]'),
    'uker', (select jsonb_agg(jsonb_build_object('uke', extract(week from u)::int, 'fra', u::date, 'bestillinger', (select count(*) from ok where date_trunc('week', lokal) = u), 'sum', (select coalesce(sum(price_total), 0) from ok where date_trunc('week', lokal) = u)) order by u)
      from inn, generate_series(inn.uke - interval '11 weeks', inn.uke, interval '1 week') u),
    'harEkte', exists (select 1 from hh.orders where not is_test))
$$;

create function hh.a_eksport(p jsonb) returns jsonb language sql stable as $$
  select jsonb_build_object('rader', coalesce(jsonb_agg(jsonb_build_object('nr', no, 'dato', (created_at at time zone 'Europe/Oslo')::date, 'side', brand, 'type', (select name from hh.hamsters where id = hamster_id), 'hamster', price_hamster, 'brodering', price_embroidery, 'frakt', price_shipping,
      'sum', price_total, 'betaling', payment, 'betalingsref', payment_ref, 'sendt', (shipped_at at time zone 'Europe/Oslo')::date, 'avbestilt', (cancelled_at at time zone 'Europe/Oslo')::date) order by created_at), '[]'))
  from hh.orders where is_test = coalesce((p ->> 'prove')::boolean, false) and payment <> 'venter'
    and (created_at at time zone 'Europe/Oslo')::date between coalesce((p ->> 'fra')::date, '2000-01-01') and coalesce((p ->> 'til')::date, '2100-01-01')
$$;

-- ---------- Rydding ----------
-- Svarer med filene som skal slettes fra lagringen.
create function hh.tidy() returns jsonb language plpgsql as $$
declare filer text[]; d int; h int; mer text[];
begin
  with bort as (delete from hh.uploads where order_id is null and created_at < now() - interval '1 day' returning path) select array_agg(path) into filer from bort;
  delete from hh.hits where win < now() - interval '2 days';
  delete from hh.signup_ok where until < now();
  delete from hh.invites where expires_at < now() - interval '30 days';
  d := (hh.setting('lagring') ->> 'adresseDager')::int; h := (hh.setting('lagring') ->> 'hilsenDager')::int;
  if d is not null then
    update hh.orders set recipient_name = 'Slettet', recipient_phone = null, address = 'slettet', address_token = null where address is distinct from 'slettet' and coalesce(shipped_at, cancelled_at) < now() - make_interval(days => d);
    delete from hh.messages m using hh.orders o where m.order_id = o.id and coalesce(o.shipped_at, o.cancelled_at) < now() - make_interval(days => d);
  end if;
  if h is not null then
    with g as (select g.order_id, g.media_path from hh.greetings g join hh.orders o on o.id = g.order_id where g.hidden_at is null and coalesce(o.shipped_at, o.cancelled_at) < now() - make_interval(days => h)),
      bort as (update hh.greetings x set body = '', sender_name = '', reveal_sender = false, media_path = null, hidden_at = now() from g where x.order_id = g.order_id returning g.media_path)
      select array_agg(media_path) filter (where media_path is not null) into mer from bort;
  end if;
  return jsonb_build_object('slettFiler', to_jsonb(coalesce(filer, '{}') || coalesce(mer, '{}')));
end $$;

-- ---------- Innganger for innlogging ----------
create function hh.staff_by_user(p_user uuid) returns jsonb language plpgsql as $$
declare s hh.staff;
begin
  update hh.staff set seen_at = now() where user_id = p_user and active returning * into s;
  if not found then return null; end if;
  return jsonb_build_object('id', s.user_id, 'navn', s.name, 'epost', s.email, 'rolle', s.role);
end $$;

create function hh.invite_find(p_kode text) returns hh.invites language sql stable as $$
  select * from hh.invites where code_hash = encode(extensions.digest(coalesce(p_kode, ''), 'sha256'), 'hex') and used_at is null and expires_at > now()
$$;
create function hh.invite_check(p_kode text) returns jsonb language plpgsql stable as $$
declare i hh.invites := hh.invite_find(p_kode);
begin
  if i.id is null then perform hh.fail('lenke', 'Lenken er brukt eller utløpt. Be om en ny.'); end if;
  return jsonb_build_object('navn', i.name, 'rolle', i.role, 'nyttPassord', i.user_id is not null, 'epost', (select email from hh.staff where user_id = i.user_id));
end $$;
create function hh.invite_begin(p_kode text, p_epost text) returns jsonb language plpgsql as $$
declare i hh.invites := hh.invite_find(p_kode); v_epost text := lower(hh.line(p_epost));
begin
  if i.id is null then perform hh.fail('lenke', 'Lenken er brukt eller utløpt. Be om en ny.'); end if;
  if i.user_id is not null then return jsonb_build_object('bruker', i.user_id, 'epost', (select email from hh.staff where user_id = i.user_id)); end if;
  if v_epost !~ '^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$' then perform hh.fail('mangler', 'Skriv en e-postadresse.', 'epost'); end if;
  if exists (select 1 from hh.staff where email = v_epost) then perform hh.fail('finnes', 'Den e-postadressen er allerede i bruk her.', 'epost'); end if;
  insert into hh.signup_ok (email, until) values (v_epost, now() + interval '2 minutes') on conflict (email) do update set until = excluded.until;
  return jsonb_build_object('epost', v_epost);
end $$;
create function hh.invite_finish(p_kode text, p_user uuid, p_navn text, p_epost text) returns boolean language plpgsql as $$
declare i hh.invites;
begin
  select * into i from hh.invites where id = (hh.invite_find(p_kode)).id for update;
  if i.id is null or i.used_at is not null then perform hh.fail('lenke', 'Lenken er brukt eller utløpt. Be om en ny.'); end if;
  if i.user_id is null then
    insert into hh.staff (user_id, name, email, role) values (p_user, coalesce(nullif(left(hh.line(p_navn), 60), ''), i.name), lower(hh.line(p_epost)), i.role);
  end if;
  delete from hh.sessions where user_id = p_user;
  update hh.invites set used_at = now() where id = i.id;
  delete from hh.signup_ok where email = lower(hh.line(p_epost));
  return true;
end $$;

-- Ingen kan registrere seg selv. Bare den som bruker en gyldig invitasjon slipper gjennom.
create function hh.guard_signup() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from hh.signup_ok where email = lower(new.email) and until > now()) then
    raise exception 'Registrering er stengt'; end if;
  return new;
end $$;
create trigger hh_guard_signup before insert on auth.users for each row execute function hh.guard_signup();

-- ---------- Den ene inngangen ----------
create function hh.admin(p_staff uuid, p_handling text, p jsonb) returns jsonb language plpgsql as $$
declare rolle text; filer jsonb; m hh.messages; g hh.greetings; r jsonb;
begin
  select s.role into rolle from hh.staff s where s.user_id = p_staff and s.active;
  if not found then perform hh.fail('ingen_tilgang', 'Du har ikke tilgang lenger.'); end if;
  if rolle = 'hekler' and p_handling not in ('idag', 'ordre', 'steg', 'notat', 'laget', 'laget_lagre', 'finn', 'hamstere') then
    perform hh.fail('ingen_tilgang', 'Det har du ikke tilgang til.'); end if;
  if rolle <> 'eier' and p_handling in ('innstilling_lagre', 'tekst_lagre', 'mal_lagre', 'folk', 'inviter', 'folk_endre', 'tall', 'eksport', 'rydd_prove', 'hilsen_vis', 'hilsen_skjul') then
    perform hh.fail('ingen_tilgang', 'Det er det bare eieren som kan gjøre.'); end if;

  case p_handling
    when 'idag' then return hh.a_idag(rolle);
    when 'ordrer' then return hh.a_ordrer(p);
    when 'ordre' then return hh.a_ordre(p, rolle);
    when 'steg' then return hh.a_steg(p_staff, p, rolle);
    when 'ordre_endre' then return hh.a_ordre_endre(p_staff, p);
    when 'avbestill' then return hh.a_avbestill(p_staff, p);
    when 'lapper' then return hh.a_lapper(p_staff, p);
    when 'finn' then return hh.a_finn(p);
    when 'notat' then
      if hh.lines(p ->> 'tekst') = '' then perform hh.fail('mangler', 'Skriv noe først.', 'tekst'); end if;
      perform hh.log((p ->> 'id')::uuid, p_staff, 'notat', left(hh.lines(p ->> 'tekst'), 1000));
      return hh.a_ordre(p, rolle);

    when 'meldinger' then return jsonb_build_object('meldinger', coalesce((select jsonb_agg(hh.message_json(x) order by x.created_at desc) from (select * from hh.messages where p ->> 'status' is null or status = p ->> 'status' order by created_at desc limit 200) x), '[]'));
    when 'melding' then
      if p ->> 'status' not in ('klar', 'sendt', 'droppet') then perform hh.fail('ugyldig', 'Ukjent status.'); end if;
      update hh.messages set status = p ->> 'status', sent_at = case when p ->> 'status' = 'sendt' then now() end, sent_by = p_staff where id = (p ->> 'id')::uuid returning * into m;
      if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den meldingen.'); end if;
      if m.status = 'sendt' then perform hh.log(m.order_id, p_staff, 'melding', case m.channel when 'sms' then 'SMS sendt til mottakeren' else 'E-post sendt til kjøperen' end); end if;
      return hh.message_json(m);
    when 'melding_ny' then
      declare o hh.orders; v uuid; begin
        select * into o from hh.orders where id = (p ->> 'id')::uuid;
        v := hh.queue_message(o, p ->> 'type');
        if v is null then perform hh.fail('ugyldig', 'Vi har ingen å sende den meldingen til.'); end if;
        return (select hh.message_json(x) from hh.messages x where x.id = v);
      end;
    when 'maler' then return jsonb_build_object('maler', (select jsonb_agg(jsonb_build_object('type', kind, 'side', brand, 'kanal', channel, 'emne', subject, 'tekst', body, 'originalEmne', orig_subject, 'originalTekst', orig_body) order by kind, brand) from hh.templates));
    when 'mal_lagre' then
      if hh.lines(p ->> 'tekst') = '' then perform hh.fail('mangler', 'Meldingen kan ikke være tom.', 'tekst'); end if;
      update hh.templates set subject = left(hh.line(p ->> 'emne'), 150), body = left(hh.lines(p ->> 'tekst'), 3000) where kind = p ->> 'type' and brand = p ->> 'side';
      perform hh.refresh_messages(null, p ->> 'type', p ->> 'side');
      return hh.admin(p_staff, 'maler', '{}');

    when 'hamstere' then return jsonb_build_object('hamstere', (select jsonb_agg(hh.hamster_json(h) order by h.sort, h.name) from hh.hamsters h));
    when 'hamster_lagre' then return hh.a_hamster_lagre(p);
    when 'hamster_rekkefolge' then
      update hh.hamsters h set sort = q.n * 10 from (select e.v, e.n from jsonb_array_elements_text(p -> 'ids') with ordinality e(v, n)) q where h.id = q.v;
      return hh.admin(p_staff, 'hamstere', '{}');
    when 'hamster_slett' then
      if exists (select 1 from hh.hamsters where id = p ->> 'id' and built_in) or exists (select 1 from hh.orders where hamster_id = p ->> 'id') then
        perform hh.fail('i_bruk', 'Den er brukt i en bestilling og kan ikke slettes. Du kan skjule den i butikken.'); end if;
      delete from hh.hamsters where id = p ->> 'id';
      return hh.admin(p_staff, 'hamstere', '{}');
    when 'laget' then return jsonb_build_object('laget', coalesce((select jsonb_agg(hh.made_json(x) order by x.no desc) from hh.made x), '[]'));
    when 'laget_lagre' then return hh.a_laget_lagre(p_staff, p, rolle);
    when 'laget_slett' then
      if exists (select 1 from hh.made where id = (p ->> 'id')::uuid and order_id is not null) then perform hh.fail('i_bruk', 'Den hører til en bestilling. Legg den tilbake på hylla først.'); end if;
      delete from hh.made where id = (p ->> 'id')::uuid;
      return hh.admin(p_staff, 'laget', '{}');

    when 'innstillinger' then return (select jsonb_object_agg(key, value) from hh.settings where key not in ('dor', 'rydd'));
    when 'innstilling_lagre' then return hh.a_innstilling_lagre(p_staff, p);
    when 'tekster' then return jsonb_build_object('varm', coalesce((select jsonb_object_agg(key, value) from hh.texts where brand = 'varm'), '{}'), 'frekk', coalesce((select jsonb_object_agg(key, value) from hh.texts where brand = 'frekk'), '{}'));
    when 'tekst_lagre' then return hh.a_tekst_lagre(p_staff, p);

    when 'folk' then return hh.a_folk();
    when 'inviter' then return hh.a_inviter(p_staff, p);
    when 'folk_endre' then return hh.a_folk_endre(p_staff, p);
    when 'tall' then return hh.a_tall(p);
    when 'eksport' then return hh.a_eksport(p);

    when 'hilsen_vis' then      -- bare når noen har meldt fra, og det blir stående i loggen
      select * into g from hh.greetings where order_id = (p ->> 'id')::uuid;
      if g.reported_at is null then perform hh.fail('ingen_tilgang', 'Hilsener er private. De kan bare åpnes her når noen har meldt fra.'); end if;
      perform hh.log(g.order_id, p_staff, 'hilsen', 'Åpnet den meldte hilsenen');
      return jsonb_build_object('type', g.kind, 'tekst', g.body, 'mediePath', g.media_path, 'medieType', g.media_type, 'avsender', g.sender_name, 'grunn', g.report_reason);
    when 'hilsen_skjul' then
      update hh.greetings set hidden_at = case when (p ->> 'skjul')::boolean then now() end, reported_at = case when (p ->> 'skjul')::boolean then reported_at end where order_id = (p ->> 'id')::uuid;
      perform hh.log((p ->> 'id')::uuid, p_staff, 'hilsen', case when (p ->> 'skjul')::boolean then 'Hilsenen er tatt bort' else 'Hilsenen er sett på og beholdt' end);
      return hh.a_ordre(p, rolle);
    when 'rydd_prove' then
      select coalesce(jsonb_agg(u.path), '[]') into filer from hh.uploads u join hh.orders o on o.id = u.order_id where o.is_test;
      delete from hh.uploads u using hh.orders o where o.id = u.order_id and o.is_test;
      with bort as (delete from hh.orders where is_test returning 1) select jsonb_build_object('slettet', count(*), 'slettFiler', filer) into r from bort;
      return r;
    else perform hh.fail('ugyldig', 'Ukjent handling.');
  end case;
  return null;
end $$;

revoke execute on all functions in schema hh from public;
