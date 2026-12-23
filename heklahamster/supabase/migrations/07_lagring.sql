-- Hvor lenge vi lagrer, bestemt av eieren 23. desember 2026: ett år for både adresser og hilsener, regnet fra pakken er sendt eller bestillingen er avbestilt.
-- Så lenge noen kan åpne en hilsen, må vi vite hvem som sendte den. Derfor lar ikke Verkstedet noen velge en kortere tid for adressene enn for hilsenene.
update hh.settings set value = '{"adresseDager": 365, "hilsenDager": 365}'
  where key = 'lagring' and value ->> 'adresseDager' is null and value ->> 'hilsenDager' is null;

-- Nettsidene får vite tiden herfra, så det kunden leser, alltid er det samme som nattjobben gjør. Ellers som i 02.
create or replace function hh.public_content(p_brand text) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'side', p_brand,
    'priser', hh.setting('priser'),
    'levering', hh.setting('levering') || jsonb_build_object('senest', hh.add_workdays(hh.today(), (hh.setting('levering') ->> 'virkedager')::int)),
    'storrelseCm', hh.setting('storrelse_cm'),
    'butikk', hh.shop_state(),
    'betaling', jsonb_build_object('aktiv', coalesce((hh.setting('betaling') ->> 'aktiv')::boolean, false)),
    'firma', hh.setting('firma'),
    'lagring', hh.setting('lagring'),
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

-- Adressene må ligge minst like lenge som hilsenene, også når noen lagrer fra en gammel fane.
create or replace function hh.settings_check() returns trigger language plpgsql as $$
begin
  if new.value ->> 'adresseDager' is not null and coalesce((new.value ->> 'hilsenDager')::int > (new.value ->> 'adresseDager')::int, true) then
    perform hh.fail('ugyldig', 'Adressene må lagres minst like lenge som hilsenene. Ellers vet vi ikke hvem som sendte en hilsen noen klager på.', 'lagring'); end if;
  return new;
end $$;
drop trigger if exists settings_check on hh.settings;
create trigger settings_check before insert or update of value on hh.settings for each row when (new.key = 'lagring') execute function hh.settings_check();

-- ---------- Angrerett ----------
-- Skriver kunden ordene selv, lages hamsteren bare til dem, og angreretten gjelder ikke. Et av forslagene i butikken kan alle velge, så da gjelder den.
create or replace function hh.our_words(p_ord text, p_side text) returns boolean language sql stable as $$
  select exists (select 1 from jsonb_array_elements_text(coalesce(hh.setting('forslag_' || p_side), '[]')) f where lower(hh.line(f)) = lower(hh.line(p_ord)))
$$;
alter table hh.orders add column if not exists own_words boolean not null default false;      -- bestemmes når ordene skrives. Forslagene i butikken kan byttes siden
alter table hh.orders add column if not exists words_deleted_at timestamptz;
alter table hh.greetings add column if not exists deleted_at timestamptz;                     -- innholdet er slettet for godt. hidden_at alene kan angres
create or replace function hh.orders_own_words() returns trigger language plpgsql as $$
begin
  if new.words_deleted_at is not null or (tg_op = 'UPDATE' and new.embroidery is not distinct from old.embroidery) then return new; end if;
  new.own_words := new.embroidery <> '' and not hh.our_words(new.embroidery, new.brand);
  return new;
end $$;
drop trigger if exists orders_own_words on hh.orders;
create trigger orders_own_words before insert or update of embroidery on hh.orders for each row execute function hh.orders_own_words();
update hh.orders set own_words = true where embroidery <> '' and not hh.our_words(embroidery, brand);

-- Loven krever at kunden får dette i selve kvitteringen, ikke bare på nettsiden. Står under teksten eieren kan endre, så det aldri blir borte.
create or replace function hh.deal_text(o hh.orders) returns text language sql stable as $$
  select E'\n\nDette gjelder for kjøpet\n\n'
    || case when coalesce(f.v ->> 'navn', '') = '' then '' else 'Selger: ' || concat_ws(', ', f.v ->> 'navn', 'org.nr. ' || nullif(f.v ->> 'orgnr', ''), nullif(f.v ->> 'adresse', ''),
        nullif(btrim(concat(f.v ->> 'postnr', ' ', f.v ->> 'sted')), ''), nullif(f.v ->> 'epost', ''), 'telefon ' || nullif(f.v ->> 'telefon', '')) || E'\n\n' end
    || case when o.own_words then 'Angrerett: Ordene på magen er dine egne, så hamsteren lages bare til dere. Da gjelder ikke angreretten. Du kan endre ordene eller avbestille helt til de er brodert.'
      else 'Angrerett: Du har 14 dagers angrerett. Skriv til oss senest 14 dager etter at du eller mottakeren fikk pakken, med egne ord eller med skjemaet nederst. Send hamsteren tilbake innen 14 dager etter det. Vi betaler returen, og du får igjen alt du har betalt. Skriver du egne ord på magen senere, gjelder ikke angreretten lenger.' end
    || E'\n\nEr noe galt? Skriv til oss så snart du kan. Er det en feil ved hamsteren, kan du klage etter forbrukerkjøpsloven. Blir vi ikke enige, kan Forbrukertilsynet hjelpe.'
    || E'\n\nAlle vilkårene: ' || rtrim(hh.setting('nettsted') #>> '{}', '/') || '/vilkar.html' || case when o.brand = 'frekk' then '?frekk' else '' end
    || case when o.own_words then '' else E'\n\nAngreskjema\nFyll ut og send det til oss bare hvis du vil angre på kjøpet. Du trenger ikke bruke det.\n\nJeg går fra avtalen om kjøp av: '
      || (select name from hh.hamsters where id = o.hamster_id) || ', bestilling ' || o.no || E'\nMottatt (dato):\nNavn:\nAdresse:\nDato:' end
  from (select coalesce(hh.setting('firma'), '{}') v) f
$$;
create or replace function hh.message_text(m hh.templates, o hh.orders) returns text language sql stable as $$
  select case when not o.is_test then '' when m.channel = 'epost' then E'Dette er en prøvebestilling. Ingen penger er trukket, og ingen hamster blir sendt.\n\n' else 'Prøve: ' end || hh.fill(m.body, o)
    || case when m.kind = 'bekreftelse' then hh.deal_text(o) else '' end
$$;
select hh.refresh_messages(null, 'bekreftelse');

-- Kjøperen og Verkstedet får vite om angreretten gjelder, og hva som er slettet. Ellers som i 06 og 03.
create or replace function hh.buyer_view(p_token text) returns jsonb language plpgsql stable as $$
declare o hh.orders; h hh.hamsters; m hh.made; g hh.greetings; st text; laast boolean; egen boolean; borte boolean;
begin
  select * into o from hh.orders where buyer_token = p_token;
  if not found then return null; end if;
  borte := o.address = 'slettet';       -- fristen for å lagre navn og adresse er ute
  select * into h from hh.hamsters where id = o.hamster_id;
  select * into m from hh.made where order_id = o.id;
  select * into g from hh.greetings where order_id = o.id;
  st := hh.stage(o);
  laast := o.cancelled_at is not null or o.shipped_at is not null or o.packed_at is not null;
  egen := o.address_token is null and not coalesce(borte, false);      -- kjøperen skrev adressen selv da den ble bestilt
  return jsonb_build_object('nr', o.no, 'side', o.brand, 'prove', o.is_test, 'bestilt', o.created_at,
    'steg', st, 'gjort', jsonb_build_object('sjekk', o.checked_at, 'hekle', o.made_at, 'brodere', o.stitched_at, 'pakke', o.packed_at, 'sende', o.shipped_at),
    'hamster', jsonb_build_object('id', h.id, 'navn', h.name, 'bilde', hh.image_url(h)), 'dittBilde', case when m.image_path is not null then '/bilder/' || m.image_path end,
    'brodering', o.embroidery, 'egneOrd', o.own_words, 'ordSlettet', o.words_deleted_at is not null, 'hilsenSlettet', g.deleted_at is not null, 'mottaker', case when borte then '' else o.recipient_name end, 'slettet', coalesce(borte, false),
    'adresse', case when egen then o.address end, 'postnr', case when egen then o.zip end, 'sted', case when egen then o.city end, 'venterAdresse', o.address is null,
    'adresseNokkel', case when o.address is null then o.address_token end,
    'frist', o.due_date, 'sum', o.price_total, 'sporing', o.tracking,
    'hilsen', case when g.hidden_at is not null or g.kind = 'tekst' and g.body = '' then '' else g.kind end,      -- bare hva slags den er, aldri hva som står der
    -- En tom mage kan få ord så lenge ordene ikke koster ekstra.
    'kanEndreOrd', not laast and o.stitched_at is null and (o.embroidery <> '' or coalesce((hh.setting('priser') ->> 'brodering')::int, 0) = 0),
    'kanEndreAdresse', not laast or (o.address is null and o.cancelled_at is null and o.shipped_at is null),
    'kanAvbestille', not laast and o.stitched_at is null);
end $$;
create or replace function hh.a_ordre(p jsonb, p_rolle text) returns jsonb language plpgsql stable as $$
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
    'hilsen', jsonb_build_object('type', g.kind, 'tegn', char_length(g.body), 'visAvsender', g.reveal_sender, 'apnet', g.opened_at, 'meldt', g.reported_at, 'meldtGrunn', g.report_reason, 'skjult', g.hidden_at, 'slettet', g.deleted_at),
    'egneOrd', o.own_words, 'ordSlettet', o.words_deleted_at is not null, 'slettet', coalesce(o.address = 'slettet', false),
    'meldinger', coalesce((select jsonb_agg(hh.message_json(m) order by m.created_at desc) from hh.messages m where m.order_id = o.id), '[]'),
    'logg', coalesce((select jsonb_agg(jsonb_build_object('tid', e.at, 'type', e.kind, 'tekst', e.text, 'hvem', (select name from hh.staff where user_id = e.staff_id)) order by e.at desc, e.id desc)
      from hh.events e where e.order_id = o.id), '[]'));
end $$;

-- ---------- Sletting ----------
-- Hilsenen, og ordene på magen hvis p_ord. Svarer med filene som skal slettes. Etterpå virker ikke koden rundt halsen, og hilsenen kan ikke legges tilbake.
create or replace function hh.forget_greeting(ids uuid[], p_ord boolean) returns text[] language plpgsql as $$
declare filer text[];
begin
  select array_agg(media_path) into filer from hh.greetings where order_id = any(ids) and media_path is not null;
  -- Sletter en eier hilsenen fordi mottakeren ba om det, blir det mottakeren skrev stående til resten slettes. Ellers kan vi ikke svare dem.
  update hh.greetings set body = '', sender_name = '', reveal_sender = false, media_path = null, opened_at = null, report_reason = case when p_ord then null else report_reason end,
    hidden_at = coalesce(hidden_at, now()), deleted_at = coalesce(deleted_at, now()) where order_id = any(ids);
  delete from hh.events where order_id = any(ids) and kind = 'apnet';
  if p_ord then
    -- Ordene står også i meldingene, i loggen og på en hamster som gikk innom hylla. Står den der fortsatt, skal ingen tro at magen er bar.
    update hh.made m set words = case when m.order_id is null then 'Ordene er slettet' else '' end from hh.orders x
      where x.id = any(ids) and x.id = coalesce(m.order_id, m.from_order) and m.words not in ('', 'Ordene er slettet') and (m.order_id is not null or not (hh.our_words(m.words, 'varm') or hh.our_words(m.words, 'frekk')));
    delete from hh.messages where order_id = any(ids);
    delete from hh.events where order_id = any(ids) and kind = 'endret';
    update hh.orders set words_deleted_at = coalesce(words_deleted_at, now()), embroidery = '' where id = any(ids);
  end if;
  return coalesce(filer, '{}');
end $$;
-- Alt annet som kan knyttes til en person. Ordrenummer, dato, beløp og steg blir stående, for regnskapet og tallene.
create or replace function hh.forget_person(ids uuid[]) returns void language plpgsql as $$
begin
  update hh.orders set recipient_name = 'Slettet', recipient_phone = null, address = 'slettet', zip = null, city = null, address_token = null, buyer_email = 'slettet', cancel_reason = null, hold = null, tracking = null where id = any(ids);
  delete from hh.messages where order_id = any(ids);
  delete from hh.events where order_id = any(ids) and kind in ('endret', 'notat', 'vent', 'adresse');
  update hh.events set text = 'Avbestilt' where order_id = any(ids) and kind = 'avbestilt' and text like 'Avbestilt: %';
  update hh.events set text = case when text like 'Sporingsnummeret er %' then 'Sporingsnummeret er skrevet inn' else regexp_replace(text, ' \([^()]*\)$', '') end where order_id = any(ids) and kind = 'steg';
end $$;

-- Hver natt. Tiden regnes fra pakken ble sendt eller bestillingen avbestilt. Ble den aldri noen av delene, avbestilles den når det er gått et år, og alt slettes med en gang.
-- En klage ingen har tatt stilling til, holder alt om den bestillingen til en eier har sett på den.
-- Svarer med filene som skal slettes. Kom vi ikke til filene en natt, står de på listen neste natt også.
create or replace function hh.tidy() returns jsonb language plpgsql as $$
declare filer text[]; mer text[]; los text[]; ids uuid[]; gamle uuid[] := '{}'; x hh.orders;
  d int := (hh.setting('lagring') ->> 'adresseDager')::int; h int := (hh.setting('lagring') ->> 'hilsenDager')::int;
begin
  with bort as (delete from hh.uploads where order_id is null and created_at < now() - interval '1 day' returning path) select array_agg(path) into filer from bort;
  delete from hh.hits where win < now() - interval '2 days';
  delete from hh.signup_ok where until < now();
  delete from hh.invites where expires_at < now() - interval '30 days';
  delete from hh.sessions where expires_at < now();
  if d is not null then
    for x in select * from hh.orders where shipped_at is null and cancelled_at is null and created_at < now() - make_interval(days => greatest(d, h, 365)) for update loop
      perform hh.shelve(x, null);
      update hh.orders set cancelled_at = now() where id = x.id;
      update hh.messages set status = 'droppet', error = 'avbestilt' where order_id = x.id and status = 'klar';
      perform hh.log(x.id, null, 'avbestilt', 'Avbestilt av seg selv. Den ble aldri sendt');
      gamle := gamle || x.id;
    end loop;
  end if;
  if h is not null then
    select array_agg(o.id) into ids from hh.orders o join hh.greetings g on g.order_id = o.id
      where (o.id = any(gamle) or coalesce(o.shipped_at, o.cancelled_at) < now() - make_interval(days => h))
        and (g.deleted_at is null or o.words_deleted_at is null) and (g.reported_at is null or g.hidden_at is not null);
    mer := hh.forget_greeting(ids, true);
  end if;
  if d is not null then
    select array_agg(o.id) into ids from hh.orders o join hh.greetings g on g.order_id = o.id
      where (o.id = any(gamle) or coalesce(o.shipped_at, o.cancelled_at) < now() - make_interval(days => d))
        and o.address is distinct from 'slettet' and (g.reported_at is null or g.hidden_at is not null);
    perform hh.forget_person(ids);
  end if;
  select array_agg(s.name) into los from storage.objects s where s.bucket_id = 'hilsener' and s.created_at < now() - interval '1 day'
    and not exists (select 1 from hh.greetings g where g.media_path = s.name) and not exists (select 1 from hh.uploads u where u.path = s.name and u.order_id is null);
  return jsonb_build_object('slettFiler', coalesce((select jsonb_agg(distinct f) from unnest(coalesce(filer, '{}') || coalesce(mer, '{}') || coalesce(los, '{}')) f), '[]'));
end $$;

-- Når noen ber om å få noe slettet før tiden. Bare eieren, og det kan ikke angres.
create or replace function hh.a_ordre_slett(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare o hh.orders; filer text[];
begin
  select * into o from hh.orders where id::text = p ->> 'id' for update;
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
  if p ->> 'hva' = 'hilsen' then
    filer := hh.forget_greeting(array[o.id], false);
    perform hh.log(o.id, p_staff, 'slettet', 'Hilsenen er slettet for godt');
  elsif p ->> 'hva' = 'alt' then
    if o.shipped_at is null and o.cancelled_at is null then perform hh.fail('rekkefolge', o.no || ' er verken sendt eller avbestilt. Avbestill den først.'); end if;
    filer := hh.forget_greeting(array[o.id], true);
    perform hh.forget_person(array[o.id]);
    perform hh.log(o.id, p_staff, 'slettet', 'Alt om kjøperen og mottakeren er slettet');
  else perform hh.fail('ugyldig', 'Ukjent sletting.'); end if;
  return hh.a_ordre(p, 'eier') || jsonb_build_object('slettFiler', to_jsonb(filer));
end $$;

-- En gammel fane kan ikke klage på en hilsen som er borte.
create or replace function hh.report_greeting(p_token text, p_grunn text) returns boolean language plpgsql as $$
declare v uuid;
begin
  update hh.greetings set reported_at = coalesce(reported_at, now()), report_reason = left(hh.lines(p_grunn), 500)
    where token = p_token and hidden_at is null returning order_id into v;
  if v is null then return false; end if;
  perform hh.log(v, null, 'meldt', 'Mottakeren har meldt fra om hilsenen');
  return true;
end $$;

-- Den ene inngangen, som i 06, med sletting.
create or replace function hh.admin(p_staff uuid, p_handling text, p jsonb) returns jsonb language plpgsql as $$
declare rolle text; filer jsonb; g hh.greetings; r jsonb;
begin
  select s.role into rolle from hh.staff s where s.user_id = p_staff and s.active;
  if not found then perform hh.fail('ingen_tilgang', 'Du har ikke tilgang lenger.'); end if;
  if rolle = 'hekler' and p_handling not in ('idag', 'ordre', 'steg', 'notat', 'laget', 'laget_lagre', 'laget_slett', 'finn', 'hamstere') then
    perform hh.fail('ingen_tilgang', 'Det har du ikke tilgang til.'); end if;
  if rolle <> 'eier' and p_handling in ('innstilling_lagre', 'tekst_lagre', 'mal_lagre', 'folk', 'inviter', 'folk_endre', 'tall', 'eksport', 'rydd_prove', 'hilsen_vis', 'hilsen_skjul', 'ordre_slett') then
    perform hh.fail('ingen_tilgang', 'Det er det bare eieren som kan gjøre.'); end if;

  case p_handling
    when 'idag' then return hh.a_idag(rolle);
    when 'ordrer' then return hh.a_ordrer(p);
    when 'ordre' then return hh.a_ordre(p, rolle);
    when 'steg' then return hh.a_steg(p_staff, p, rolle);
    when 'ordre_endre' then return hh.a_ordre_endre(p_staff, p);
    when 'avbestill' then return hh.a_avbestill(p_staff, p);
    when 'ordre_slett' then return hh.a_ordre_slett(p_staff, p);
    when 'lapper' then return hh.a_lapper(p_staff, p);
    when 'finn' then return hh.a_finn(p || jsonb_build_object('tekst', hh.order_no(hh.line(p ->> 'tekst'))));
    when 'notat' then
      if hh.lines(p ->> 'tekst') = '' then perform hh.fail('mangler', 'Skriv noe først.', 'tekst'); end if;
      perform 1 from hh.orders where id = (p ->> 'id')::uuid for update;
      -- Det samme notatet to ganger på rad er et trykk som kom frem to ganger.
      if not exists (select 1 from hh.events where order_id = (p ->> 'id')::uuid and kind = 'notat' and staff_id = p_staff and text = left(hh.lines(p ->> 'tekst'), 1000) and at > now() - interval '10 minutes') then
        perform hh.log((p ->> 'id')::uuid, p_staff, 'notat', left(hh.lines(p ->> 'tekst'), 1000)); end if;
      return hh.a_ordre(p, rolle);

    when 'meldinger' then return hh.a_meldinger(p);
    when 'melding' then return hh.a_melding(p_staff, p);
    when 'melding_ny' then return hh.a_melding_ny(p);
    when 'maler' then return jsonb_build_object('maler', (select jsonb_agg(jsonb_build_object('type', kind, 'side', brand, 'kanal', channel, 'emne', subject, 'tekst', body, 'originalEmne', orig_subject, 'originalTekst', orig_body) order by kind, brand) from hh.templates));
    when 'mal_lagre' then perform hh.a_mal_lagre(p); return hh.admin(p_staff, 'maler', '{}');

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
      if rolle = 'hekler' and not exists (select 1 from hh.made where id = (p ->> 'id')::uuid and created_by = p_staff and created_at > now() - interval '1 day') then
        perform hh.fail('ingen_tilgang', 'Du kan bare slette det du selv har lagt inn i dag.'); end if;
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
      if g.deleted_at is not null then perform hh.fail('slettet', 'Hilsenen er slettet for godt.'); end if;
      perform hh.log(g.order_id, p_staff, 'hilsen', 'Åpnet den meldte hilsenen');
      return jsonb_build_object('type', g.kind, 'tekst', g.body, 'mediePath', g.media_path, 'medieType', g.media_type, 'avsender', g.sender_name, 'grunn', g.report_reason);
    when 'hilsen_skjul' then
      if exists (select 1 from hh.greetings where order_id = (p ->> 'id')::uuid and deleted_at is not null) then perform hh.fail('slettet', 'Hilsenen er slettet for godt og kan ikke legges tilbake.'); end if;
      -- «Angre» setter den tilbake slik den var: fortsatt meldt, til noen har sett på den og bestemt seg.
      update hh.greetings set hidden_at = case when (p ->> 'skjul')::boolean then now() end,
        reported_at = case when coalesce((p ->> 'skjul')::boolean, false) or coalesce((p ->> 'tilbake')::boolean, false) then reported_at end where order_id = (p ->> 'id')::uuid;
      perform hh.log((p ->> 'id')::uuid, p_staff, 'hilsen', case when (p ->> 'skjul')::boolean then 'Hilsenen er tatt bort' when (p ->> 'tilbake')::boolean then 'Hilsenen er lagt tilbake. Den er fortsatt meldt' else 'Hilsenen er sett på og beholdt' end);
      return hh.a_ordre(p, rolle);
    when 'rydd_prove' then
      select coalesce(jsonb_agg(u.path), '[]') into filer from hh.uploads u join hh.orders o on o.id = u.order_id where o.is_test;
      delete from hh.uploads u using hh.orders o where o.id = u.order_id and o.is_test;
      -- Hamstere systemet selv la på hylla da en prøvebestilling ble stoppet, finnes ikke på ordentlig.
      delete from hh.made m using hh.orders o where o.id = m.from_order and o.is_test and m.created_by is null and m.image_path is null
        and (m.order_id is null or exists (select 1 from hh.orders x where x.id = m.order_id and x.is_test));
      with bort as (delete from hh.orders where is_test returning 1) select jsonb_build_object('slettet', count(*), 'slettFiler', filer) into r from bort;
      return r;
    else perform hh.fail('ugyldig', 'Ukjent handling.');
  end case;
  return null;
end $$;

revoke execute on all functions in schema hh from public;
