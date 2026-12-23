-- Ett ferdig ark til den som hekler, og en merkelapp som sjekkes to ganger. 23. desember 2026.
--
-- Fire steg, og hvert av dem slutter med noe man gjør, ikke med en knapp man må huske:
--   sjekk  «Gjør klar»  Ordene er lest, og arket er skrevet ut. På arket står hamsteren, ordene, oppskriften og merkelappen.
--   hekle  «Lages»      Slutter når merkelappen er skannet, og den som har hamsteren i hånden, har svart riktig på hvilken det er og hva som står på magen.
--   pakke  «Pakk»       Slutter når lappen er skannet og svart riktig på én gang til, og nummeret på adresselappen er det samme.
--   sende  «Send»
--
-- Hvor en bestilling er, regnes ut av det som er på papir og det som er sjekket, og aldri av et flagg noen må huske å fjerne.
-- Endres hamsteren eller ordene, stemmer ikke arket og lappen lenger, og bestillingen er tilbake på «Gjør klar» av seg selv. Settes de tilbake, stemmer alt igjen.

-- Alle låsene tas med en gang, så den som åpner en hilsen akkurat da, og denne endringen, ikke blir stående og vente på hverandre. Er noe i veien i mer enn tre sekunder, stopper den uten å ha endret noe.
do $$ begin set local lock_timeout = '3s'; lock table hh.greetings, hh.orders, hh.hamsters in access exclusive mode; end $$;
alter table hh.orders add column if not exists sheet_code text;             -- hva det siste arket viste, se hh.sheet_for()
alter table hh.orders add column if not exists tag_ok_code text;            -- hva merkelappen viste da den ble skannet og alt stemte
alter table hh.orders add column if not exists tag_ok_at timestamptz;
alter table hh.orders add column if not exists tag_wrong_at timestamptz;    -- den ble skannet, og stemte ikke. Tom igjen når den stemmer
-- Merkelappen har sin egen nøkkel. Til pakken er lukket, viser den bare arbeidet. Etterpå åpner den hilsenen. Lenken kjøperen får, er en annen.
alter table hh.greetings add column if not exists tag_token text not null default hh.new_token();
create unique index if not exists greetings_tag on hh.greetings (tag_token);
alter table hh.hamsters add column if not exists recipe text not null default '' check (char_length(recipe) <= 6000);      -- oppskriften på arket

-- Som i 02. Svarene fra merkelappen kommer gjerne mange på en gang fra det samme nettet, og 30 på ti minutter er for lite for et verksted.
create or replace function hh.hit(p_key text, p_max int, p_seconds int) returns boolean language plpgsql as $$
declare w timestamptz := to_timestamp(floor(extract(epoch from clock_timestamp()) / p_seconds) * p_seconds); c int;
begin
  insert into hh.hits (key, win) values (p_key, w)
    on conflict (key, win) do update set n = hh.hits.n + 1 returning n into c;
  return c <= case when p_key like 'skriv:%' then greatest(p_max, 300) else p_max end;
end $$;

-- ---------- Hvor den er ----------
-- Seks tegn for hvilken hamster det er og hva som skal stå på magen. De står på arket og bakerst i koden på merkelappen.
create or replace function hh.sheet_for(o hh.orders) returns text language sql immutable as $$ select left(md5(o.hamster_id || '|' || o.embroidery), 6) $$;
create or replace function hh.sheet_ok(o hh.orders) returns boolean language sql immutable as $$ select o.sheet_code is not distinct from hh.sheet_for(o) $$;
create or replace function hh.tag_ok(o hh.orders) returns boolean language sql immutable as $$ select o.tag_ok_code is not distinct from hh.sheet_for(o) $$;
create or replace function hh.stage(o hh.orders) returns text language sql immutable as $$
  select case
    when o.cancelled_at is not null then 'avbestilt'
    when o.shipped_at is not null then 'sendt'
    when o.payment = 'venter' then 'venter_betaling'
    when o.packed_at is not null then 'sende'
    when not hh.sheet_ok(o) then 'sjekk'
    when not hh.tag_ok(o) then 'hekle'
    else 'pakke' end
$$;
create or replace function hh.done_json(o hh.orders) returns jsonb language sql immutable as $$
  select jsonb_build_object('sjekk', case when hh.sheet_ok(o) or o.shipped_at is not null then o.checked_at end, 'hekle', case when hh.tag_ok(o) or o.shipped_at is not null then o.tag_ok_at end, 'pakke', o.packed_at, 'sende', o.shipped_at)
$$;
-- Det finnes en adresselapp på papir, men navnet eller adressen er endret etterpå.
create or replace function hh.label_old(o hh.orders) returns boolean language sql stable as $$
  select o.printed_at is null and exists (select 1 from hh.events e where e.order_id = o.id and e.kind = 'utskrift')
$$;
-- Kontrolltallet på adresselappen: fire sifre som følger navnet og adressen. En gammel lapp, og lappen til en annen, har andre sifre enn den som gjelder.
create or replace function hh.label_code(o hh.orders) returns text language sql stable as $$
  select lpad((('x' || left(md5(concat_ws('|', 'adresselapp', o.id, o.recipient_name, o.address, o.zip, o.city)), 8))::bit(32)::bigint % 10000)::text, 4, '0')
$$;
-- Siste dag hamsteren må være ferdig for å rekke å bli pakket og sendt. Aldri en dag som er passert.
create or replace function hh.done_by(o hh.orders) returns date language plpgsql stable as $$
declare d date := o.due_date - 1;
begin
  if d is null then return null; end if;
  while not hh.is_workday(d) loop d := d - 1; end loop;
  return greatest(d, hh.today());
end $$;

-- Som i 06, og her blir det som er laget, sett på med nye øyne når ordene er andre.
create or replace function hh.orders_rev() returns trigger language plpgsql as $$
begin
  if (new.recipient_name, new.address, new.zip, new.city, new.embroidery, new.hamster_id) is distinct from (old.recipient_name, old.address, old.zip, old.city, old.embroidery, old.hamster_id) then
    new.rev := old.rev + 1; end if;
  if (new.embroidery, new.hamster_id) is distinct from (old.embroidery, old.hamster_id) and new.words_deleted_at is null then
    new.stitched_at := case when new.made_at is not null and new.embroidery <> '' and hh.tag_ok(new) then new.tag_ok_at end;
    new.tag_wrong_at := null;
  end if;
  if new.made_at is null then new.tag_ok_code := null; new.tag_ok_at := null; end if;      -- uten hamster er det ingenting lappen kan stemme med
  if new.words_deleted_at is not null then new.sheet_code := null; new.tag_ok_code := null; end if;      -- kodene er regnet ut av ordene, og skal bort sammen med dem
  return new;
end $$;

-- ---------- Merkelappen ----------
-- Koden er nøkkelen (32 tegn) og hh.sheet_for() (6 tegn) slik den var da arket ble skrevet ut.
create or replace function hh.tag_state(o hh.orders, p_code text) returns text language sql immutable as $$
  select case
    when o.cancelled_at is not null then 'avbestilt'
    when right(p_code, 6) <> hh.sheet_for(o) then 'gammel'
    when o.packed_at is not null or o.shipped_at is not null then 'pakket'
    when o.hold is not null then 'vent'
    when hh.tag_ok(o) and o.tag_wrong_at is null then 'ferdig'      -- stemte den ikke sist, må den sjekkes på nytt
    else 'lages' end
$$;
-- Tre hamstere og tre tekster å velge mellom, i fast rekkefølge. De som ikke er riktige, er helst av samme slag som de andre som lages nå, for det er de som kan være byttet om.
-- Ordene er bare forslag fra butikken, og aldri noe andre kunder har skrevet.
-- Ett av de gale svarene er de riktige ordene med én bokstav byttet ut. Da må den som svarer, lese hver bokstav, og «Takk, Anna» blir ikke tatt for «Takk, Anne».
-- Det lages av ordene selv, så ingen får se hva andre kunder har skrevet. Tomt når det ikke er noe å bytte.
create or replace function hh.almost(p_ord text, p_seed text) returns text language sql immutable as $$
  select overlay(p_ord placing translate(substr(p_ord, i, 1), 'aeiouyæøåbdfgkmnprtvlAEIOUYÆØÅBDFGKMNPRTVL0123456789', 'eaeaoieoaptvkgnmbldfrEAEAOIEOAPTVKGNMBLDFR1032547698') from i for 1)
  from generate_series(1, char_length(p_ord)) i where substr(p_ord, i, 1) ~ '[aeiouyæøåbdfgkmnprtvlAEIOUYÆØÅBDFGKMNPRTVL0-9]' order by md5(p_seed || i) limit 1
$$;
create or replace function hh.tag_choices(o hh.orders, p_seed text) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'hamstere', (select jsonb_agg(jsonb_build_object('id', x.id, 'navn', x.name, 'bilde', x.bilde) order by md5('plass' || p_seed || x.id)) from (
      select h.id, h.name, hh.image_url(h) bilde from hh.hamsters h where h.id = o.hamster_id
      union all
      (select h.id, h.name, hh.image_url(h) from hh.hamsters h where h.id <> o.hamster_id and hh.image_url(h) is not null
        order by exists (select 1 from hh.orders y where y.hamster_id = h.id and y.shipped_at is null and y.cancelled_at is null) desc, h.active desc, md5(p_seed || h.id) limit 2)) x),
    'ord', coalesce((select jsonb_agg(x.t order by md5('plass' || p_seed || x.t)) from (
      select o.embroidery t where o.embroidery <> ''
      union
      select hh.almost(o.embroidery, p_seed) where hh.almost(o.embroidery, p_seed) <> ''
      union
      (select f from (select f, min(n) n from (select jsonb_array_elements_text(coalesce(hh.setting('forslag_' || o.brand), '[]')) f, 1 n
          union all select unnest(array['Glad i deg', 'Takk for alt', 'Heia deg', 'Hei på deg']), 2) s group by f) y      -- de fire er til hvis eieren har få forslag
        where lower(hh.line(f)) <> lower(o.embroidery) order by n, md5(p_seed || f) limit case when o.embroidery = '' then 3 when hh.almost(o.embroidery, p_seed) is null then 2 else 1 end)) x), '[]'))
$$;
-- Det den som hekler, får se: hamsteren, ordene, dagen og oppskriften. Aldri hvem den er til, hvem den er fra, eller hva hilsenen sier.
create or replace function hh.tag_json(o hh.orders, p_state text, p_seed text) returns jsonb language sql stable as $$
  select jsonb_build_object('nr', o.no, 'side', o.brand, 'prove', o.is_test, 'tilstand', p_state)
    || case when p_state not in ('lages', 'ferdig', 'vent') then '{}'::jsonb else jsonb_build_object(
      'hamster', jsonb_build_object('id', h.id, 'navn', h.name, 'bilde', hh.image_url(h)), 'brodering', o.embroidery, 'erHeklet', o.made_at is not null, 'ferdigSenest', hh.done_by(o), 'oppskrift', h.recipe,
      'laget', (select jsonb_build_object('nr', m.no, 'ord', m.words, 'bilde', case when m.image_path is not null then '/bilder/' || m.image_path end) from hh.made m where m.order_id = o.id),
      'valg', case when p_state <> 'vent' then hh.tag_choices(o, p_seed) end) end
  from hh.hamsters h where h.id = o.hamster_id
$$;
-- Hva som er galt med svaret: «hamster», «ord», begge eller ingen.
create or replace function hh.tag_wrong(o hh.orders, p jsonb) returns text[] language sql immutable as $$
  select array_remove(array[case when p ->> 'hamster' is distinct from o.hamster_id then 'hamster' end, case when p ->> 'ord' is distinct from o.embroidery then 'ord' end], null)
$$;
-- Lappen er skannet, og noen har svart. Stemmer alt, er hamsteren ferdig. Stemmer det ikke, står det i loggen og øverst på «I dag» til den stemmer.
create or replace function hh.tag_answer(p_id uuid, p jsonb, p_staff uuid) returns jsonb language plpgsql as $$
declare o hh.orders; galt text[]; pakkes boolean := coalesce((p ->> 'pakke')::boolean, false);
begin
  select * into o from hh.orders where id = p_id for update;
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
  if o.cancelled_at is not null then perform hh.fail('avbestilt', o.no || ' er avbestilt.'); end if;
  if o.payment = 'venter' then perform hh.fail('ikke_betalt', o.no || ' er ikke betalt ennå.'); end if;
  if o.shipped_at is not null then perform hh.fail('sendt', o.no || ' er allerede sendt.'); end if;
  if o.packed_at is not null then perform hh.fail('rekkefolge', o.no || ' er alt pakket.'); end if;
  if coalesce((p ->> 'angre')::boolean, false) then
    if hh.tag_ok(o) then
      -- En hamster fra hylla er fortsatt heklet, og det er også en som var heklet før den ble skannet denne gangen. Ellers er den det ikke likevel.
      update hh.orders x set tag_ok_code = null, tag_ok_at = null, made_at = case when m.id is not null or x.made_at < x.tag_ok_at then x.made_at end, stitched_at = case when m.words <> '' then x.stitched_at end
        from (select 1) en left join hh.made m on m.order_id = o.id where x.id = o.id;
      perform hh.log(o.id, p_staff, 'lapp', 'Angret: hamsteren er ikke ferdig likevel');
    end if;
    return '{"angret": true}';
  end if;
  if o.hold is not null then perform hh.fail('vent', case when p_staff is null then 'Vent med denne. Spør den som ga deg arket.' else o.no || ' står på vent: ' || o.hold end); end if;
  galt := hh.tag_wrong(o, coalesce(p -> 'svar', '{}'));
  if galt <> '{}' then
    update hh.orders set tag_wrong_at = now() where id = o.id;
    perform hh.log(o.id, p_staff, 'lapp', 'Lappen stemte ikke' || case when pakkes then ' da den skulle pakkes' else ' da den ble skannet' end || ': '
      || case when cardinality(galt) = 2 then 'verken hamsteren eller ordene var riktige' when galt[1] = 'hamster' then 'det var en annen hamster' else 'ordene på magen var andre' end);
  elsif not hh.tag_ok(o) then
    update hh.orders set tag_ok_code = hh.sheet_for(o), tag_ok_at = now(), tag_wrong_at = null, made_at = coalesce(made_at, now()), stitched_at = case when embroidery <> '' then coalesce(stitched_at, now()) end,
      sheet_code = hh.sheet_for(o), checked_at = coalesce(checked_at, now()) where id = o.id;      -- lappen finnes på papir, så arket er skrevet ut
    perform hh.log(o.id, p_staff, 'lapp', 'Ferdig laget. Lappen er skannet, og alt stemmer');
  elsif o.tag_wrong_at is not null then
    update hh.orders set tag_wrong_at = null where id = o.id;
    perform hh.log(o.id, p_staff, 'lapp', 'Lappen er skannet på nytt, og nå stemmer alt');
  end if;
  return jsonb_build_object('stemmer', galt = '{}', 'galt', to_jsonb(galt));
end $$;
-- Det samme for den som har arket, men ikke er logget inn. Koden på lappen er nøkkelen, og den kan bare dette.
create or replace function hh.tag_reply(p_code text, p jsonb) returns jsonb language plpgsql as $$
declare g hh.greetings; o hh.orders; st text; r jsonb := '{}';
begin
  if p_code !~ '^[0-9a-f]{38}$' then perform hh.fail('lenke', 'Denne koden virker ikke. Skann den en gang til.'); end if;
  select * into g from hh.greetings where tag_token = left(p_code, 32);
  if not found then perform hh.fail('lenke', 'Denne koden virker ikke. Skann den en gang til.'); end if;
  select * into o from hh.orders where id = g.order_id for update;
  if p ? 'gave' then
    -- Pakken er sendt uten at noen har sagt fra i Verkstedet, eller mobilen har skannet lappen før. Den som har fått hamsteren, skal ikke møte en hekleoppskrift av den grunn.
    -- Postnummeret står på esken, og den som hekler, har aldri sett det. Et navn holder ikke, for det står ofte på magen.
    if o.cancelled_at is not null or o.payment = 'venter' or g.hidden_at is not null then return '{"gave": false}'; end if;
    if not hh.hit('gave:' || o.id, 5, 86400) then return '{"gave": false, "forMange": true}'; end if;
    if coalesce(o.zip, '') !~ '^\d{4}$' or btrim(coalesce(p ->> 'gave', '')) <> o.zip then return '{"gave": false}'; end if;
    delete from hh.hits where key = 'gave:' || o.id;      -- bare feil teller
    perform hh.log(o.id, null, 'apnet', 'Mottakeren har hamsteren og åpnet hilsenen' || case when o.packed_at is null and o.shipped_at is null then '. Den var ikke merket som pakket' else '' end);
    return jsonb_build_object('gave', true, 'side', o.brand, 'nokkel', g.token);
  end if;
  st := hh.tag_state(o, p_code);
  if st in ('lages', 'ferdig') then r := hh.tag_answer(o.id, p, null); select * into o from hh.orders where id = o.id; st := hh.tag_state(o, p_code); end if;      -- ellers sier tilstanden hva som er i veien
  return r || jsonb_build_object('lapp', hh.tag_json(o, st, o.id || 'a'));
end $$;

-- Som i 02. Merkelappen viser arbeidet til pakken er lukket, og hilsenen etterpå. Med «.lapp» bakerst spør siden i Verkstedet, og den får aldri hilsenen.
create or replace function hh.open_greeting(p_token text) returns jsonb language plpgsql as $$
declare g hh.greetings; o hh.orders; h hh.hamsters; v_lapp boolean := p_token ~ '^[0-9a-f]{38}(\.lapp)?$';
begin
  if not v_lapp and p_token !~ '^[0-9a-f]{32}$' then return null; end if;
  select * into g from hh.greetings where case when v_lapp then tag_token = left(p_token, 32) else token = p_token end;
  if not found then return null; end if;
  select * into o from hh.orders where id = g.order_id;
  if o.payment = 'venter' then return null; end if;
  if v_lapp and (p_token like '%.lapp' or o.packed_at is null and o.shipped_at is null) then
    if o.address = 'slettet' then return null; end if;      -- alt om den er slettet
    return jsonb_build_object('lapp', hh.tag_json(o, hh.tag_state(o, left(p_token, 38)), o.id || 'a'));
  end if;
  -- En gammel merkelapp kan henge på en hamster som ble lagt på hylla og sendt til noen andre. Den skal aldri åpne hilsenen.
  if v_lapp and o.words_deleted_at is null and hh.tag_state(o, p_token) = 'gammel' then return null; end if;
  if g.hidden_at is not null or o.cancelled_at is not null then return null; end if;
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
-- Som i 07, også med koden fra merkelappen når pakken er lukket. Før det har ingen fått hilsenen.
create or replace function hh.report_greeting(p_token text, p_grunn text) returns boolean language plpgsql as $$
declare v uuid;
begin
  update hh.greetings set reported_at = coalesce(reported_at, now()), report_reason = left(hh.lines(p_grunn), 500)
    where (token = p_token or p_token ~ '^[0-9a-f]{38}$' and tag_token = left(p_token, 32)
        and exists (select 1 from hh.orders o where o.id = order_id and (o.packed_at is not null or o.shipped_at is not null) and (o.words_deleted_at is not null or hh.sheet_for(o) = right(p_token, 6))))
      and hidden_at is null returning order_id into v;
  if v is null then return false; end if;
  perform hh.log(v, null, 'meldt', 'Mottakeren har meldt fra om hilsenen');
  return true;
end $$;

-- ---------- Kjøperen ----------
-- Som i 07, med fire steg.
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
    'steg', st, 'gjort', hh.done_json(o),
    'hamster', jsonb_build_object('id', h.id, 'navn', h.name, 'bilde', hh.image_url(h)), 'dittBilde', case when m.image_path is not null then '/bilder/' || m.image_path end,
    'brodering', o.embroidery, 'egneOrd', o.own_words, 'ordSlettet', o.words_deleted_at is not null, 'hilsenSlettet', g.deleted_at is not null, 'mottaker', case when borte then '' else o.recipient_name end, 'slettet', coalesce(borte, false),
    'adresse', case when egen then o.address end, 'postnr', case when egen then o.zip end, 'sted', case when egen then o.city end, 'venterAdresse', o.address is null,
    'adresseNokkel', case when o.address is null then o.address_token end,
    'frist', o.due_date, 'sum', o.price_total, 'sporing', o.tracking,
    'hilsen', case when g.hidden_at is not null or g.kind = 'tekst' and g.body = '' then '' else g.kind end,      -- bare hva slags den er, aldri hva som står der
    -- Ordene kan endres til arket er skrevet ut, for da har noen fått dem i hånden. En tom mage kan få ord så lenge ordene ikke koster ekstra.
    'kanEndreOrd', not laast and o.made_at is null and not hh.sheet_ok(o) and (o.embroidery <> '' or coalesce((hh.setting('priser') ->> 'brodering')::int, 0) = 0),
    'kanEndreAdresse', not laast or (o.address is null and o.cancelled_at is null and o.shipped_at is null),
    'kanAvbestille', not laast and (o.embroidery = '' or not hh.tag_ok(o)));
end $$;
-- Som i 06.
create or replace function hh.buyer_change(p_token text, p jsonb) returns jsonb language plpgsql as $$
declare o hh.orders; v jsonb; t text;
begin
  if p ? 'lapp' then return hh.tag_reply(p_token, p -> 'lapp'); end if;      -- ikke kjøperen, men den som har skannet merkelappen. Samme inngang, så serverfunksjonen slipper å endres
  select * into o from hh.orders where buyer_token = p_token for update;
  if not found then perform hh.fail('lenke', 'Denne lenken virker ikke.'); end if;
  v := hh.buyer_view(p_token);
  if p ? 'brodering' then
    if not (v ->> 'kanEndreOrd')::boolean then perform hh.fail('for_sent', 'Vi har begynt å lage den, så ordene kan ikke endres her. Skriv til oss.', 'brodering'); end if;
    t := hh.line(p ->> 'brodering');
    if t = '' then perform hh.fail('mangler', 'Skriv minst ett tegn.', 'brodering'); end if;
    if char_length(t) > 80 then perform hh.fail('for_langt', 'Det er for mange tegn på magen.', 'brodering'); end if;
    if t <> o.embroidery then
      update hh.orders set embroidery = t where id = o.id;
      perform hh.log(o.id, null, 'endret', 'Kjøperen endret ordene fra «' || o.embroidery || '» til «' || t || '»');
    end if;
  end if;
  if p ? 'adresse' then
    if not (v ->> 'kanEndreAdresse')::boolean then perform hh.fail('for_sent', 'Pakken er allerede klar, så adressen kan ikke endres her. Skriv til oss.', 'adresse'); end if;
    -- Siden sto åpen mens mottakeren svarte. Da er det mottakerens adresse som gjelder.
    if coalesce((p ->> 'ventet')::boolean, false) and o.address is not null then
      perform hh.fail('besvart', split_part(o.recipient_name, ' ', 1) || ' har svart i mellomtiden, så vi har adressen. Du trenger ikke gjøre noe.', 'adresse'); end if;
    if hh.line(p ->> 'navn') = '' then perform hh.fail('mangler', 'Skriv navnet.', 'navn'); end if;
    if hh.line(p ->> 'adresse') = '' then perform hh.fail('mangler', 'Skriv gateadressen.', 'adresse'); end if;
    if hh.line(p ->> 'postnr') !~ '^\d{4}$' then perform hh.fail('mangler', 'Fire sifre.', 'postnr'); end if;
    if hh.line(p ->> 'sted') = '' then perform hh.fail('mangler', 'Skriv poststedet.', 'sted'); end if;
    update hh.orders set recipient_name = left(hh.line(p ->> 'navn'), 80), address = left(hh.line(p ->> 'adresse'), 120), zip = hh.line(p ->> 'postnr'), city = left(hh.line(p ->> 'sted'), 60),
      address_at = coalesce(address_at, now()), due_date = coalesce(due_date, hh.add_workdays(hh.today(), ship_days)), printed_at = null where id = o.id;
    update hh.messages set status = 'droppet' where order_id = o.id and kind in ('spor_adresse', 'purring_adresse') and status = 'klar';
    perform hh.log(o.id, null, 'endret', 'Kjøperen endret adressen' || hh.old_address(o));
  end if;
  if (p ->> 'avbestill')::boolean then
    if not (v ->> 'kanAvbestille')::boolean then perform hh.fail('for_sent', 'Vi har kommet for langt til at den kan avbestilles her. Skriv til oss.'); end if;
    perform hh.shelve(o, null);
    update hh.orders set cancelled_at = now(), cancel_reason = 'Avbestilt av kjøperen' where id = o.id returning * into o;
    update hh.messages set status = 'droppet', error = 'avbestilt' where order_id = o.id and status = 'klar';
    perform hh.log(o.id, null, 'avbestilt', 'Avbestilt av kjøperen');
    perform hh.queue_message(o, 'avbestilt');
  end if;
  perform hh.refresh_messages(o.id);
  return hh.buyer_view(p_token);
end $$;
-- Som i 07.
create or replace function hh.deal_text(o hh.orders) returns text language sql stable as $$
  select E'\n\nDette gjelder for kjøpet\n\n'
    || case when coalesce(f.v ->> 'navn', '') = '' then '' else 'Selger: ' || concat_ws(', ', f.v ->> 'navn', 'org.nr. ' || nullif(f.v ->> 'orgnr', ''), nullif(f.v ->> 'adresse', ''),
        nullif(btrim(concat(f.v ->> 'postnr', ' ', f.v ->> 'sted')), ''), nullif(f.v ->> 'epost', ''), 'telefon ' || nullif(f.v ->> 'telefon', '')) || E'\n\n' end
    || case when o.own_words then 'Angrerett: Ordene på magen er dine egne, så hamsteren lages bare til dere. Da gjelder ikke angreretten. Du kan endre ordene til vi begynner å lage den, og avbestille helt til den er ferdig.'
      else 'Angrerett: Du har 14 dagers angrerett. Skriv til oss senest 14 dager etter at du eller mottakeren fikk pakken, med egne ord eller med skjemaet nederst. Send hamsteren tilbake innen 14 dager etter det. Vi betaler returen, og du får igjen alt du har betalt. Skriver du egne ord på magen senere, gjelder ikke angreretten lenger.' end
    || E'\n\nEr noe galt? Skriv til oss så snart du kan. Er det en feil ved hamsteren, kan du klage etter forbrukerkjøpsloven. Blir vi ikke enige, kan Forbrukertilsynet hjelpe.'
    || E'\n\nAlle vilkårene: ' || rtrim(hh.setting('nettsted') #>> '{}', '/') || '/vilkar.html' || case when o.brand = 'frekk' then '?frekk' else '' end
    || case when o.own_words then '' else E'\n\nAngreskjema\nFyll ut og send det til oss bare hvis du vil angre på kjøpet. Du trenger ikke bruke det.\n\nJeg går fra avtalen om kjøp av: '
      || (select name from hh.hamsters where id = o.hamster_id) || ', bestilling ' || o.no || E'\nMottatt (dato):\nNavn:\nAdresse:\nDato:' end
  from (select coalesce(hh.setting('firma'), '{}') v) f
$$;
with ny (kind, brand, body) as (values
  ('bekreftelse', 'frekk', E'Hei!\n\n{{mottaker}} vet ingenting ennå.\n\n{{hamster}} hekles for hånd. {{ord}}\n\n{{sendes}}\n\nPris: {{sum}}, alt er med.\n\nAngrer du på ordene, kan du endre dem til vi begynner å lage den:\n{{bestillingslenke}}\n\nHilsen Heklahamster'))
update hh.templates t set orig_body = ny.body, body = case when t.body = t.orig_body then ny.body else t.body end from ny where t.kind = ny.kind and t.brand = ny.brand;
select hh.refresh_messages(null, 'bekreftelse');

-- ---------- Verkstedet ----------
-- Som i 08.
create or replace function hh.order_brief(o hh.orders, p_skjul boolean default false) returns jsonb language sql stable as $$
  select jsonb_build_object(
      'id', o.id, 'nr', o.no, 'rev', o.rev, 'side', o.brand, 'prove', o.is_test, 'bestilt', o.created_at,
      'hamster', (select jsonb_build_object('id', h.id, 'navn', h.name, 'bilde', hh.image_url(h)) from hh.hamsters h where h.id = o.hamster_id),
      'brodering', o.embroidery, 'hilsenType', g.kind,
      'steg', hh.stage(o), 'frist', o.due_date, 'dagerIgjen', o.due_date - hh.today(), 'vent', o.hold, 'harAdresse', o.address is not null,
      'gjort', hh.done_json(o),
      'arkGammelt', o.sheet_code is not null and not hh.sheet_ok(o),      -- et ark er ute hos noen, men det viser ikke det som gjelder nå
      'erHeklet', o.made_at is not null, 'lappFeil', o.tag_wrong_at,
      'skrevetUt', o.printed_at,
      'adresselappGammel', hh.label_old(o),
      'apnes', o.packed_at is null and o.shipped_at is null and o.cancelled_at is null and exists (select 1 from hh.events e where e.order_id = o.id and e.kind = 'steg' and e.text = 'Pakket'),      -- esken er lukket, men noe er endret etterpå
      'notat', (select jsonb_build_object('tekst', e.text, 'hvem', (select name from hh.staff where user_id = e.staff_id), 'tid', e.at) from hh.events e where e.order_id = o.id and e.kind = 'notat' order by e.id desc limit 1),
      'paaHylla', case when o.cancelled_at is not null or o.made_at is null then (select m.no from hh.made m where m.from_order = o.id and m.order_id is null order by m.no desc limit 1) end,
      'tildelt', (select jsonb_build_object('id', s.user_id, 'navn', s.name) from hh.staff s where s.user_id = o.assigned_to),
      'laget', (select jsonb_build_object('id', m.id, 'nr', m.no, 'navn', m.name, 'ord', m.words, 'bilde', case when m.image_path is not null then '/bilder/' || m.image_path end) from hh.made m where m.order_id = o.id),
      'meldt', g.reported_at is not null and g.hidden_at is null)
    || case when p_skjul then '{}'::jsonb else jsonb_build_object('mottaker', o.recipient_name, 'sted', o.city, 'kjoper', o.buyer_name, 'epost', o.buyer_email,
      'sum', o.price_total, 'betaling', o.payment, 'sporing', o.tracking,
      -- når mottakeren sist ble spurt om adressen, og om en slik melding ligger klar
      'adresseSpurt', (select max(m.sent_at) from hh.messages m where m.order_id = o.id and m.kind in ('spor_adresse', 'purring_adresse') and m.status = 'sendt'),
      'adresseMeldingKlar', exists (select 1 from hh.messages m where m.order_id = o.id and m.kind in ('spor_adresse', 'purring_adresse') and m.status = 'klar')) end
  from hh.greetings g where g.order_id = o.id
$$;
-- Som i 07. Den som hekler, ser også når arket ble skrevet ut og om lappen stemte.
create or replace function hh.a_ordre(p jsonb, p_rolle text) returns jsonb language plpgsql stable as $$
declare o hh.orders; g hh.greetings; skjul boolean := p_rolle = 'hekler';
begin
  select * into o from hh.orders where id::text = p ->> 'id' or no = upper(p ->> 'id');
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
  if skjul then
    return hh.order_brief(o, true) || jsonb_build_object('logg', coalesce((select jsonb_agg(jsonb_build_object('tid', e.at, 'type', e.kind, 'tekst', regexp_replace(e.text, '^Sendt \(.*', 'Sendt'),      -- sporingsnummeret viser hvor pakken skal
      'hvem', (select name from hh.staff where user_id = e.staff_id)) order by e.at desc, e.id desc) from hh.events e where e.order_id = o.id and e.kind in ('steg', 'notat', 'ark', 'lapp') and e.text not like 'Sporingsnummeret%'), '[]'));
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
-- Som i 06. Den som hekler, ser bare det som skal lages. Er en bestilling stoppet mens arket er ute, må noen hente det tilbake.
create or replace function hh.a_idag(p_rolle text) returns jsonb language plpgsql stable as $$
declare skjul boolean := p_rolle = 'hekler'; r jsonb;
begin
  select jsonb_build_object(
    'ordrer', coalesce((select jsonb_agg(hh.order_brief(o, skjul) order by o.hold is not null, o.due_date nulls last, o.created_at)
      from hh.orders o where o.shipped_at is null and o.cancelled_at is null and (not skjul or hh.stage(o) = 'hekle')), '[]'),
    'hylla', coalesce((select jsonb_agg(hh.made_json(m) order by m.no) from hh.made m where m.order_id is null), '[]'),
    'idag', hh.today(), 'erVirkedag', hh.is_workday(hh.today())) into r;
  if skjul then return r; end if;
  return r || jsonb_build_object(
    'meldinger', coalesce((select jsonb_agg(hh.message_json(m) order by m.created_at) from hh.messages m where m.status = 'klar'), '[]'),
    'meldt', coalesce((select jsonb_agg(hh.order_brief(o)) from hh.orders o join hh.greetings g on g.order_id = o.id where g.reported_at is not null and g.hidden_at is null), '[]'),
    'stoppet', coalesce((select jsonb_agg(jsonb_build_object('nr', o.no, 'hylle', m.no) order by o.cancelled_at desc) from hh.orders o left join hh.made m on m.from_order = o.id and m.order_id is null
      where o.cancelled_at > now() - interval '2 days' and (m.id is not null or o.sheet_code is not null)), '[]'),
    'butikk', hh.shop_state(),
    'sendtUka', (select count(*) from hh.orders where shipped_at >= date_trunc('week', now() at time zone 'Europe/Oslo') at time zone 'Europe/Oslo'),
    'nyeUka', (select count(*) from hh.orders where cancelled_at is null and created_at >= date_trunc('week', now() at time zone 'Europe/Oslo') at time zone 'Europe/Oslo'));
end $$;
-- Send, og «Angre» for alle stegene. De to første stegene går videre av seg selv, når arket er skrevet ut og når lappen er skannet.
-- Pakk tar én om gangen, og bare når lappen, svarene og adresselappen hører til den samme bestillingen. Er den alt pakket, sjekkes alt likevel: to kan stå med hver sin hamster og det samme nummeret.
create or replace function hh.a_steg(p_staff uuid, p jsonb, p_rolle text) returns jsonb language plpgsql as $$
declare v_id text; o hh.orders; s text := p ->> 'steg'; angre boolean := coalesce((p ->> 'angre')::boolean, false); t timestamptz; ut jsonb := '[]'; varslet jsonb := '[]';
  -- Bare en side som ble åpnet før Verkstedet fikk ark og merkelapp, spør om dette. Den har ikke det den blir bedt om å bruke.
  ny_side constant text := 'Verkstedet er oppdatert. Lukk det, og åpne det igjen.';
  navn text; v_spor text; ny_spor boolean; gjort boolean; samme jsonb := '[]'; annen text; f jsonb; paa_lapp text; til text; sifre text; pakker uuid; hvem text;
begin
  if s is null or s not in ('sjekk', 'hekle', 'pakke', 'sende') then perform hh.fail('ugyldig', ny_side); end if;
  if p_rolle = 'hekler' and s <> 'hekle' then perform hh.fail('ingen_tilgang', 'Det steget gjør noen andre.'); end if;
  if not angre and s = 'sjekk' then perform hh.fail('ugyldig', ny_side); end if;
  if not angre and s = 'hekle' then perform hh.fail('ugyldig', ny_side); end if;
  if not angre and s = 'pakke' and jsonb_array_length(p -> 'ids') <> 1 then perform hh.fail('ugyldig', ny_side); end if;
  navn := (jsonb_build_object('sjekk', 'Arket er skrevet ut', 'hekle', 'Ferdig laget', 'pakke', 'Pakket', 'sende', 'Sendt')) ->> s;
  t := case when angre then null else now() end;
  -- Alltid i samme rekkefølge, så to som velger de samme bestillingene ikke låser hverandre ute.
  for v_id in select x from jsonb_array_elements_text(p -> 'ids') x order by x loop
    select * into o from hh.orders where id::text = v_id for update;
    if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
    if o.cancelled_at is not null then perform hh.fail('avbestilt', o.no || ' er avbestilt.'); end if;
    if o.payment = 'venter' then perform hh.fail('ikke_betalt', o.no || ' er ikke betalt ennå.'); end if;
    if o.shipped_at is not null and s <> 'sende' then perform hh.fail('sendt', o.no || ' er allerede sendt.'); end if;
    gjort := case s when 'sjekk' then o.sheet_code is not null when 'hekle' then hh.tag_ok(o) when 'pakke' then o.packed_at is not null else o.shipped_at is not null end;
    -- Sporingsnummeret: ett for alle, eller ett for hver i «sporinger». Et tomt felt tar bort det gamle nummeret, men ikke hvis en annen alt har sendt den.
    v_spor := nullif(upper(regexp_replace(coalesce(p -> 'sporinger' ->> o.id::text, p ->> 'sporing', ''), '[^A-Za-z0-9]', '', 'g')), '');
    ny_spor := s = 'sende' and not angre and (p ? 'sporing' or coalesce(p -> 'sporinger', '{}') ? o.id::text) and v_spor is distinct from o.tracking and (v_spor is not null or not gjort);
    if angre then      -- bare det siste som ble gjort kan angres. Ellers kan noe hoppes over når den kommer tilbake.
      if s in ('sjekk', 'hekle') and o.packed_at is not null then perform hh.fail('rekkefolge', o.no || ' er pakket. Angre det først.'); end if;
      if s = 'sjekk' and hh.tag_ok(o) then perform hh.fail('rekkefolge', o.no || ' er ferdig laget. Angre det først.'); end if;
    elsif not gjort or s = 'pakke' then
      if not gjort then perform hh.check_rev(o, p); end if;
      if o.hold is not null then perform hh.fail('vent', o.no || ' står på vent: ' || o.hold); end if;
      if o.address is null then perform hh.fail('mangler_adresse', o.no || ' mangler adresse.'); end if;
      if s = 'pakke' then
        if coalesce(p ->> 'lapp', '') = '' then perform hh.fail('mangler', ny_side, 'lapp'); end if;
        if not hh.sheet_ok(o) then perform hh.fail('rekkefolge', case when o.sheet_code is null then 'Arket til ' || o.no || ' er ikke skrevet ut ennå.' else 'Noe er endret på ' || o.no || '. Skriv ut et nytt ark først.' end); end if;
        if not hh.tag_ok(o) then perform hh.fail('rekkefolge', o.no || ' er ikke ferdig ennå. Skann merkelappen først.'); end if;
        f := hh.a_finn(jsonb_build_object('tekst', hh.order_no(hh.line(p ->> 'lapp'))));
        if f ->> 'id' <> o.id::text then perform hh.fail('feil_lapp', 'Merkelappen hører til ' || (f ->> 'nr') || ', ikke ' || o.no || '.'); end if;
        if (f ->> 'gammel')::boolean or f ->> 'treff' = 'lenke' then perform hh.fail('feil_lapp', 'Merkelappen er gammel. Skriv ut arket på nytt, og bytt lappen.'); end if;
        if hh.tag_wrong(o, coalesce(p -> 'svar', '{}')) <> '{}' then perform hh.fail('stemmer_ikke', 'Hamsteren og merkelappen hører ikke sammen. Skann den en gang til.'); end if;
        -- Adresselappen: kontrolltallet på vår, eller postnummeret hvis lappen er fra Posten. Riktig svar sies aldri, for da er det ingen sjekk.
        if p ? 'postnr' then
          if hh.line(p ->> 'postnr') is distinct from o.zip then perform hh.fail('feil_adresselapp', 'Stopp. Det er ikke postnummeret denne pakken skal til. Se etter om lappen hører til en annen.', 'adresselapp'); end if;
          -- Skal flere pakker til det samme postnummeret, er det navnet på lappen som skiller dem. Så mye av det som trengs, er nok.
          paa_lapp := lower(coalesce(hh.line(p ->> 'navn'), '')); til := lower(o.recipient_name);
          if paa_lapp <> til and exists (select 1 from hh.orders y where y.id <> o.id and y.zip = o.zip and y.shipped_at is null and y.cancelled_at is null and lower(y.recipient_name) <> til
              and (length(paa_lapp) < 2 or position(paa_lapp in til) = 0 or position(paa_lapp in lower(y.recipient_name)) > 0)) then
            perform hh.fail('feil_adresselapp', case when length(paa_lapp) < 2 then 'Flere pakker skal til ' || o.zip || '. Skriv navnet på lappen også.'
              when position(paa_lapp in til) > 0 then 'Det passer på flere. Skriv hele navnet som står på lappen.'
              else 'Stopp. Det er ikke navnet denne pakken skal til. Se etter om lappen hører til en annen.' end, 'navn'); end if;
        else
          if hh.label_old(o) then perform hh.fail('rekkefolge', 'Navnet eller adressen er endret etter at adresselappen ble skrevet ut. Kast den, og skriv ut en ny.'); end if;
          if o.printed_at is null then perform hh.fail('rekkefolge', 'Skriv ut adresselappen først.'); end if;
          sifre := regexp_replace(coalesce(p ->> 'adresselapp', ''), '\D', '', 'g');
          if sifre <> hh.label_code(o) then
            perform hh.fail('feil_adresselapp', case when sifre = regexp_replace(o.no, '\D', '', 'g') then 'Det er ordrenummeret. Skriv de fire sifrene som står ved siden av.'
              else 'Stopp. Tallet stemmer ikke. Lappen kan høre til en annen pakke, eller være en gammel med feil adresse.' end, 'adresselapp'); end if;
        end if;
        if gjort then
          select e.staff_id, m.name into pakker, hvem from hh.events e left join hh.staff m on m.user_id = e.staff_id where e.order_id = o.id and e.kind = 'steg' and e.text = 'Pakket' order by e.id desc limit 1;
          if pakker is distinct from p_staff then perform hh.fail('rekkefolge', o.no || ' er alt pakket' || coalesce(' av ' || hvem, '') || '. Har du en hamster til med det samme nummeret, skal den ikke sendes.'); end if;
        elsif p ? 'postnr' then
          o.printed_at := coalesce(o.printed_at, now());      -- lappen fra Posten er like god
          perform hh.log(o.id, p_staff, 'utskrift', 'Lappen er fra Posten');
        end if;
      else
        if o.packed_at is null then perform hh.fail('rekkefolge', o.no || ' er ikke pakket ennå.'); end if;
        if hh.label_old(o) then perform hh.fail('rekkefolge', o.no || ' har fått ny adresse etter at adresselappen ble skrevet ut. Pakk den på nytt.'); end if;
        if (select reported_at is not null and hidden_at is null from hh.greetings where order_id = o.id) then perform hh.fail('meldt', o.no || ' har en hilsen som er meldt. Se på den først.'); end if;
      end if;
    end if;
    if gjort = angre then      -- to trykk på samme knapp gir ett steg
      if s = 'hekle' then perform hh.tag_answer(o.id, '{"angre": true}', p_staff); select * into o from hh.orders where id = o.id;
      else
        update hh.orders set
          sheet_code = case when s = 'sjekk' then null else sheet_code end, checked_at = case when s = 'sjekk' then null else checked_at end,
          packed_at = case when s = 'pakke' then t else packed_at end, printed_at = o.printed_at, tag_wrong_at = case when s = 'pakke' then null else tag_wrong_at end,
          shipped_at = case when s = 'sende' then t else shipped_at end,
          tracking = case when ny_spor then v_spor when s = 'pakke' and not angre then null else tracking end      -- en pakke som har vært i retur, får et nytt nummer
          where id = o.id returning * into o;
        perform hh.log(o.id, p_staff, 'steg', case when angre then 'Angret: ' || lower(navn) else navn || case when s = 'sende' and o.tracking is not null then ' (' || o.tracking || ')' else '' end end);
      end if;
    elsif ny_spor then
      update hh.orders set tracking = v_spor where id = o.id returning * into o;
      perform hh.log(o.id, p_staff, 'steg', 'Sporingsnummeret er ' || v_spor);
    end if;
    if s = 'sende' then
      if angre then
        if exists (select 1 from hh.messages where order_id = o.id and kind = 'sendt' and status = 'sendt') then varslet := varslet || to_jsonb(o.no); end if;
        delete from hh.messages where order_id = o.id and kind = 'sendt' and status = 'klar';
        update hh.messages set status = 'klar', error = null where order_id = o.id and status = 'droppet' and error = 'sendt';
        perform hh.refresh_messages(o.id);
      elsif exists (select 1 from hh.messages where order_id = o.id and kind = 'sendt' and status = 'klar') then perform hh.refresh_messages(o.id);
      elsif ny_spor or not exists (select 1 from hh.messages where order_id = o.id and kind = 'sendt') then perform hh.queue_message(o, 'sendt'); end if;
      if not angre then      -- «vi er i gang» skal ikke komme etter «den er sendt»
        update hh.messages set status = 'droppet', error = 'sendt' where order_id = o.id and kind = 'bekreftelse' and status = 'klar';
        select x.no into annen from hh.orders x where ny_spor and x.tracking = v_spor and x.id <> o.id and x.cancelled_at is null order by x.shipped_at desc nulls last limit 1;
        if found then samme := samme || to_jsonb(annen); end if;
      end if;
    end if;
    ut := ut || jsonb_build_array(hh.order_brief(o, p_rolle = 'hekler'));
  end loop;
  return jsonb_build_object('ordrer', ut, 'varslet', varslet, 'sammeSpor', samme);      -- varslet: kjøperen har alt fått vite at den er sendt. sammeSpor: andre bestillinger med det samme sporingsnummeret
end $$;
-- Som i 08. Hva som skjer med arket og lappen når ordene eller hamsteren er andre, står i hh.orders_rev().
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
  if ny_adresse then      -- adresselappen gjelder ikke lenger
    o.printed_at := null;
    if o.packed_at is not null then o.packed_at := null; endret := endret || 'så den må pakkes på nytt'::text; end if;
  end if;
  if p ? 'brodering' then t := hh.line(p ->> 'brodering'); if char_length(t) > 80 then perform hh.fail('for_langt', 'Det er for mange tegn på magen.', 'brodering'); end if;
    if t <> o.embroidery then endret := endret || ('ordene fra «' || o.embroidery || '» til «' || t || '»'); o.embroidery := t;
      if o.packed_at is not null then o.packed_at := null; endret := endret || 'så den må pakkes på nytt'::text; end if; end if; end if;      -- resten gjør hh.orders_rev()
  if p ? 'hamster' then if not exists (select 1 from hh.hamsters where id = p ->> 'hamster') then perform hh.fail('hamster', 'Ukjent hamster.', 'hamster'); end if;
    if p ->> 'hamster' <> o.hamster_id then
      perform hh.shelve(o, p_staff);      -- den som alt er heklet, er av feil slag nå
      o.hamster_id := p ->> 'hamster'; o.made_at := null; o.stitched_at := null; o.packed_at := null;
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
  -- «Angre» rett etterpå: er det bare denne endringen som er gjort siden utskriften, gjelder adresselappen igjen.
  if coalesce((p ->> 'angre')::boolean, false) and p ?| array['mottaker', 'adresse'] and (select count(*) from hh.events e where e.order_id = o.id
    and e.kind in ('endret', 'adresse') and e.at > (select max(at) from hh.events where order_id = o.id and kind = 'utskrift')) = 1 then o.printed_at := now(); end if;
  -- Er det siste som skjedde at en lukket pakke måtte åpnes på grunn av akkurat dette, er esken i orden slik den er. Da skal ingen måtte pakke den om igjen.
  if coalesce((p ->> 'angre')::boolean, false) and p ?| array['mottaker', 'adresse', 'brodering'] and o.packed_at is null and hh.sheet_ok(o) and hh.tag_ok(o)
    and (select e.kind = 'endret' and e.text like '%, så den må pakkes på nytt%' from hh.events e
      where e.order_id = o.id and e.kind in ('steg', 'endret', 'adresse', 'ark', 'utskrift', 'lapp', 'hylla') order by e.id desc limit 1) then
    o.packed_at := now(); endret := endret || 'så pakken er i orden slik den er'::text; end if;
  update hh.orders set recipient_name = o.recipient_name, recipient_phone = o.recipient_phone, buyer_name = o.buyer_name, buyer_email = o.buyer_email, address = o.address, zip = o.zip, city = o.city,
    address_at = o.address_at, due_date = o.due_date, embroidery = o.embroidery, made_at = o.made_at, stitched_at = o.stitched_at, packed_at = o.packed_at, printed_at = o.printed_at, hamster_id = o.hamster_id,
    tracking = o.tracking, assigned_to = o.assigned_to, hold = o.hold where id = o.id;
  if cardinality(endret) > 0 then perform hh.log(o.id, p_staff, 'endret', 'Endret ' || array_to_string(endret, ', ') || case when ny_adresse then hh.old_address(gml) else '' end); end if;
  if o.hamster_id <> gml.hamster_id then perform hh.unshelve(o.id, p_staff); end if;      -- byttet tilbake: den første ligger der kanskje fortsatt
  perform hh.refresh_messages(o.id);
  return hh.a_ordre(jsonb_build_object('id', o.id), 'eier');
end $$;
-- Som i 06.
create or replace function hh.a_avbestill(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare o hh.orders; varslet boolean := false;
begin
  select * into o from hh.orders where id::text = p ->> 'id' for update;
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
  if coalesce((p ->> 'angre')::boolean, false) then
    if o.address = 'slettet' then perform hh.fail('slettet', 'Navn og adresse er slettet, så den kan ikke tas opp igjen.'); end if;
    if o.cancelled_at is not null then
      varslet := exists (select 1 from hh.messages where order_id = o.id and kind = 'avbestilt' and status = 'sendt');
      update hh.orders set cancelled_at = null, cancel_reason = null, sheet_code = null, checked_at = null where id = o.id returning * into o;      -- arket er kanskje kastet, så det skrives ut på nytt
      delete from hh.messages where order_id = o.id and kind = 'avbestilt' and status = 'klar';
      update hh.messages set status = 'klar', error = null where order_id = o.id and status = 'droppet' and error = 'avbestilt';
      perform hh.log(o.id, p_staff, 'gjenopprettet', 'Tatt opp igjen');
      perform hh.unshelve(o.id, p_staff);
      if varslet and not exists (select 1 from hh.messages where order_id = o.id and kind = 'bekreftelse' and status = 'klar') then perform hh.queue_message(o, 'bekreftelse'); end if;
      perform hh.refresh_messages(o.id);
    end if;
  else
    if o.shipped_at is not null then perform hh.fail('sendt', 'Den er allerede sendt og kan ikke avbestilles.'); end if;
    if o.cancelled_at is null then
      perform hh.shelve(o, p_staff);
      update hh.orders set cancelled_at = now(), cancel_reason = left(hh.line(p ->> 'grunn'), 200) where id = o.id returning * into o;
      update hh.messages set status = 'droppet', error = 'avbestilt' where order_id = o.id and status = 'klar';
      perform hh.log(o.id, p_staff, 'avbestilt', 'Avbestilt' || case when coalesce(o.cancel_reason, '') <> '' then ': ' || o.cancel_reason else '' end);
      perform hh.queue_message(o, 'avbestilt');
    end if;
  end if;
  return hh.a_ordre(jsonb_build_object('id', o.id), 'eier') || jsonb_build_object('varslet', varslet,      -- varslet: kjøperen har alt fått vite at den er avbestilt
    'paaHylla', (select no from hh.made where from_order = o.id and order_id is null order by no desc limit 1));
end $$;

-- Det som skal på papir. Her får Verkstedet koden på merkelappen, men aldri lenken til hilsenen.
-- Forhåndsvisning merker ingenting. Når papiret er kommet ut av skriveren, kommer «skrevetUt»: «ark» med koden hvert ark viste, eller «adresse» med stempelet (rev).
-- Er noe endret i mellomtiden, står nummeret i «endret», og det papiret må kastes. De andre er like gode.
create or replace function hh.a_lapper(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare r jsonb; o hh.orders; endret text[] := '{}'; dobbelt text[] := '{}'; hva text := coalesce(p ->> 'skrevetUt', 'false');
begin
  if hva not in ('false', 'ark', 'adresse') then perform hh.fail('ugyldig', 'Last siden på nytt, og skriv ut en gang til.'); end if;
  if hva <> 'false' then
    for o in select * from hh.orders where id in (select x::uuid from jsonb_array_elements_text(p -> 'ids') x) order by id for update loop
      if o.payment = 'venter' then perform hh.fail('ikke_betalt', o.no || ' er ikke betalt ennå.'); end if;
      if o.cancelled_at is not null or o.shipped_at is not null
        or hva = 'ark' and p -> 'koder' ->> o.id::text is distinct from hh.sheet_for(o)
        or hva = 'adresse' and ((p -> 'rev' ->> o.id::text)::int is distinct from o.rev or o.address is null) then endret := endret || o.no; continue; end if;
      if hva = 'ark' then
        if hh.sheet_ok(o) then dobbelt := dobbelt || o.no; end if;      -- det finnes alt et ark på papir, og to ark kan bli til to hamstere
        update hh.orders set checked_at = case when hh.sheet_ok(o) then coalesce(checked_at, now()) else now() end, sheet_code = hh.sheet_for(o) where id = o.id;
        perform hh.log(o.id, p_staff, 'ark', case when hh.sheet_ok(o) then 'Arket er skrevet ut en gang til' else 'Arket er skrevet ut' end);
      else
        update hh.orders set printed_at = now() where id = o.id;
        perform hh.log(o.id, p_staff, 'utskrift', 'Adresselappen er skrevet ut');
      end if;
    end loop;
    if cardinality(endret) = jsonb_array_length(p -> 'ids') then perform hh.fail('endret', array_to_string(endret, ', ') || ' ble endret mens du skrev ut. Kast papiret, og skriv det ut på nytt.'); end if;
  end if;
  select coalesce(jsonb_agg(hh.order_brief(x) || jsonb_build_object('adresse', x.address, 'postnr', x.zip, 'kontroll', case when x.address is not null then hh.label_code(x) end, 'kode', hh.sheet_for(x), 'lappLenke', hh.page_url(x.brand, 'hilsen', g.tag_token || hh.sheet_for(x)),
      'ferdigSenest', hh.done_by(x), 'oppskrift', (select recipe from hh.hamsters where id = x.hamster_id)) order by x.due_date nulls last, x.created_at), '[]')
    into r from hh.orders x join hh.greetings g on g.order_id = x.id where x.id in (select i::uuid from jsonb_array_elements_text(p -> 'ids') i);
  return jsonb_build_object('lapper', r, 'endret', to_jsonb(endret), 'dobbelt', to_jsonb(dobbelt));
end $$;

-- Skannet QR-kode, lenke eller ordrenummer → bestillingen. Hilsenen åpnes ikke.
-- treff: «lapp» er merkelappen fra arket, «nummer» er skrevet inn. «gammel»: lappen ble skrevet ut for en annen hamster eller andre ord enn det som gjelder nå.
create or replace function hh.a_finn(p jsonb) returns jsonb language plpgsql stable as $$
declare t text := hh.line(p ->> 'tekst'); tok text := substring(lower(t) from '[0-9a-f]{32}'); kode text := substring(lower(t) from '[0-9a-f]{38}'); o hh.orders; hva text; gammel boolean := false;
begin
  if kode is not null then
    select x.* into o from hh.orders x join hh.greetings g on g.order_id = x.id where g.tag_token = tok; if found then hva := 'lapp'; gammel := right(kode, 6) <> hh.sheet_for(o); end if;
  end if;
  if hva is null and tok is not null then
    select x.* into o from hh.orders x join hh.greetings g on g.order_id = x.id where g.token = tok or x.address_token = tok or x.buyer_token = tok; if found then hva := 'lenke'; end if;
  end if;
  if hva is null then
    select * into o from hh.orders where no = upper(coalesce(substring(upper(t) from '(?:HH|TEST)-\d+'), t)) or no in ('HH-' || t, 'TEST-' || t) order by is_test limit 1;
    if found then hva := 'nummer'; end if;
  end if;
  if hva is null then perform hh.fail('finnes_ikke', 'Fant ingen bestilling med den koden.'); end if;
  return jsonb_build_object('id', o.id, 'nr', o.no, 'steg', hh.stage(o), 'treff', hva, 'gammel', gammel);
end $$;
-- Det skanneren i Verkstedet viser: det samme som på mobilen til den som hekler. «pakke»: andre svar å velge mellom enn første gang.
create or replace function hh.a_lapp(p jsonb) returns jsonb language plpgsql stable as $$
declare o hh.orders;
begin
  select * into o from hh.orders where id::text = p ->> 'id' or no = upper(p ->> 'id');
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
  return jsonb_build_object('id', o.id, 'steg', hh.stage(o), 'rev', o.rev, 'lapp', hh.tag_json(o, hh.tag_state(o, hh.sheet_for(o)), o.id || case when coalesce((p ->> 'pakke')::boolean, false) then 'b' else 'a' end));
end $$;

create or replace function hh.a_lapp_svar(p_staff uuid, p jsonb, p_rolle text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  if p_rolle = 'hekler' and coalesce((p ->> 'pakke')::boolean, false) then perform hh.fail('ingen_tilgang', 'Det steget gjør noen andre.'); end if;
  r := hh.tag_answer((p ->> 'id')::uuid, p, p_staff);
  return r || hh.a_lapp(p);      -- for seg, så den ser det som nettopp ble gjort
end $$;

-- Som i 06. Får bestillingen en hamster fra hylla, eller mister den, sier arket feil ting: «hekle» i stedet for «finn nr. 12 på hylla», eller omvendt.
create or replace function hh.a_laget_lagre(p_staff uuid, p jsonb, p_rolle text) returns jsonb language plpgsql as $$
declare m hh.made; o hh.orders; ny boolean := coalesce(p ->> 'id', '') = ''; annen integer;
begin
  if ny then
    -- Kom ikke svaret frem forrige gang, sender telefonen det samme bildet en gang til. Da er den alt lagret.
    if coalesce(p ->> 'bildePath', '') <> '' then
      perform pg_advisory_xact_lock(hashtext('laget:' || (p ->> 'bildePath')));
      select * into m from hh.made where image_path = p ->> 'bildePath' and created_by = p_staff and created_at > now() - interval '1 day' order by created_at limit 1;
      if found then return hh.made_json(m); end if;
    end if;
    insert into hh.made (created_by) values (p_staff) returning * into m;
  else select * into m from hh.made where id::text = p ->> 'id' for update; if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den hamsteren.'); end if; end if;
  if p ? 'hamster' then m.hamster_id := nullif(p ->> 'hamster', ''); end if;
  if p ? 'navn' then m.name := left(hh.line(p ->> 'navn'), 40); end if;
  if p ? 'ord' then m.words := left(hh.line(p ->> 'ord'), 80); end if;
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
        if o.stitched_at is not null then m.words := o.embroidery; end if;
        m.from_order := o.id;
        update hh.orders set made_at = null, stitched_at = null, sheet_code = case when sheet_code is not null then 'hylla' end where id = o.id;      -- uten hamster må den hekles, og det sier ikke arket
        perform hh.log(o.id, p_staff, 'hylla', 'Hamster nr. ' || m.no || ' er lagt tilbake på hylla');
      end if;
      m.order_id := null;
    else
      select * into o from hh.orders where id::text = p ->> 'ordre' for update;
      if not found or o.cancelled_at is not null or o.shipped_at is not null then perform hh.fail('finnes_ikke', 'Den bestillingen kan ikke få en hamster nå.'); end if;
      if o.payment = 'venter' then perform hh.fail('ikke_betalt', o.no || ' er ikke betalt ennå.'); end if;
      if m.order_id is distinct from o.id then        -- ellers er det bare et ekstra trykk
        if m.order_id is not null then perform hh.fail('opptatt', 'Nr. ' || m.no || ' er alt brukt til ' || (select no from hh.orders where id = m.order_id) || '.'); end if;
        select no into annen from hh.made where order_id = o.id;
        if annen is not null then perform hh.fail('opptatt', o.no || ' har alt fått nr. ' || annen || '. Legg den tilbake på hylla først.'); end if;
        -- En ny hamster med bilde kan være den som nettopp ble heklet til bestillingen. En fra hylla er en annen.
        if o.made_at is not null and not ny then perform hh.fail('opptatt', o.no || ' er alt ferdig heklet.'); end if;
        if m.hamster_id <> o.hamster_id then perform hh.fail('opptatt', 'Nr. ' || m.no || ' ligner på ' || (select name from hh.hamsters where id = m.hamster_id) || ', og ' || o.no || ' skal ha ' || (select name from hh.hamsters where id = o.hamster_id) || '. Bytt hamster på bestillingen først.'); end if;
        if m.words <> '' and m.words <> o.embroidery then perform hh.fail('opptatt', 'Nr. ' || m.no || ' har alt «' || m.words || '» på magen.'); end if;
        m.order_id := o.id;
        update hh.orders set made_at = coalesce(made_at, now()), stitched_at = case when m.words <> '' then now() else stitched_at end, sheet_code = case when ny or sheet_code is null then sheet_code else 'hylla' end where id = o.id;
        perform hh.log(o.id, p_staff, 'hylla', case when ny then 'Bildet av den er tatt. Den er nr. ' || m.no else 'Fikk hamster nr. ' || m.no || ' fra hylla' end);
      end if;
    end if; end if;
  update hh.made set hamster_id = m.hamster_id, name = m.name, words = m.words, maker = m.maker, note = m.note, image_path = m.image_path, published = m.published, order_id = m.order_id, from_order = m.from_order
    where id = m.id returning * into m;
  return hh.made_json(m);
end $$;
-- Som i 03, med oppskriften.
create or replace function hh.hamster_json(h hh.hamsters) returns jsonb language sql stable as $$
  select jsonb_build_object('id', h.id, 'navn', h.name, 'rekkefolge', h.sort, 'aktiv', h.active, 'innebygd', h.built_in, 'bildePath', h.image_path, 'utklippPath', h.cut_path,
    'bilde', hh.image_url(h), 'utklipp', case when h.cut_path is not null then '/bilder/' || h.cut_path end, 'mage', h.belly, 'bred', h.width, 'farge', h.tint, 'tekster', h.texts, 'oppskrift', h.recipe,
    'bestilt', (select count(*) from hh.orders where hamster_id = h.id and cancelled_at is null))
$$;
create or replace function hh.a_hamster_lagre(p jsonb) returns jsonb language plpgsql as $$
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
  if p ? 'oppskrift' then h.recipe := hh.lines(p ->> 'oppskrift'); if char_length(h.recipe) > 6000 then perform hh.fail('for_langt', 'Oppskriften er for lang. Den må få plass på ett ark.', 'oppskrift'); end if; end if;
  if p ? 'aktiv' then h.active := (p ->> 'aktiv')::boolean; end if;
  if h.active and h.image_path is null and not h.built_in then perform hh.fail('mangler', 'Legg inn et bilde før hamsteren vises i butikken.', 'bilde'); end if;
  if not h.active and not exists (select 1 from hh.hamsters where active and id <> h.id) then perform hh.fail('siste', 'Det må være minst én hamster å velge i butikken.'); end if;
  update hh.hamsters set name = h.name, image_path = h.image_path, cut_path = h.cut_path, belly = h.belly, width = h.width, tint = h.tint, texts = h.texts, recipe = h.recipe, active = h.active, updated_at = now()
    where id = h.id returning * into h;
  return hh.hamster_json(h);
end $$;
-- Den ene inngangen. Som i 07, med merkelappen.
create or replace function hh.admin(p_staff uuid, p_handling text, p jsonb) returns jsonb language plpgsql as $$
declare rolle text; filer jsonb; g hh.greetings; r jsonb;
begin
  select s.role into rolle from hh.staff s where s.user_id = p_staff and s.active;
  if not found then perform hh.fail('ingen_tilgang', 'Du har ikke tilgang lenger.'); end if;
  if rolle = 'hekler' and p_handling not in ('idag', 'ordre', 'steg', 'lapp', 'lapp_svar', 'notat', 'laget', 'laget_lagre', 'laget_slett', 'finn', 'hamstere') then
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
    when 'lapp' then return hh.a_lapp(p);
    when 'lapp_svar' then return hh.a_lapp_svar(p_staff, p, rolle);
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

-- ---------- Det som er på gang fra før ----------
-- Det som er pakket eller sendt, er ferdig med ark og merkelapp. Alt annet begynner på «Gjør klar», for ingen har fått et slikt ark ennå, og den gamle lappen rundt halsen kan ikke brukes.
-- Er hamsteren alt laget, sier arket det, og den nye merkelappen skannes som på alle andre. Ellers ville siden sagt at alt stemte uten å ha spurt. Det som er pakket uten adresse, begynner også på nytt, så adresselappen kommer på.
update hh.orders set packed_at = null where packed_at is not null and shipped_at is null and cancelled_at is null and address is null;
update hh.orders o set sheet_code = hh.sheet_for(o), checked_at = coalesce(checked_at, made_at, packed_at), tag_ok_code = hh.sheet_for(o), tag_ok_at = coalesce(stitched_at, made_at, packed_at), made_at = coalesce(made_at, packed_at)
  where sheet_code is null and (packed_at is not null or shipped_at is not null);
update hh.orders set checked_at = null where sheet_code is null and checked_at is not null and cancelled_at is null and shipped_at is null;
-- Adresselappene fra før har ikke kontrolltall. De som ikke er limt på en pakke ennå, skrives ut på nytt.
update hh.events e set kind = 'ark' from hh.orders o where o.id = e.order_id and e.kind = 'utskrift' and o.packed_at is null and o.shipped_at is null;
update hh.orders set printed_at = null where printed_at is not null and packed_at is null and shipped_at is null;

-- ---------- Oppskriftene ----------
-- Et utkast til hver hamster. Noen som kan hekle, må prøve dem før de brukes. Rettes under «I butikken» i Verkstedet.
update hh.hamsters set recipe = $opp$Dette trenger du
- Heklenål 3,5 mm, stoppenål, saks, linjal, 30 g fyllvatt og 2 svarte sikkerhetsøyne 8 mm
- Bomullsgarn, 80 m per 50 g: ca. 50 g brunt, 10 g kremhvitt, 5 g rosa og 5 g hvitt

Forkortelser
fm = fastmaske, lm = luftmaske, omg = omgang, øk = 2 fm i samme maske
fell = 2 masker blir til 1: hent garn i begge, og trekk garn gjennom alle 3 løkkene
(1 fm, øk) x 6 (18) = gjør det i parentesen 6 ganger. Da har du 18 masker.
Magisk ring: dra hullet sammen, og fest enden. Eller lag 2 lm og 6 fm i den første.
Ny farge: trekk den gjennom de 2 siste løkkene i masken før byttet. Knyt endene inni.

Kropp og hode
Hekles med brunt nedenfra og opp. Siden med små v-er er utsiden. Høyde: ca. 12 cm.
Ikke lukk omgangene, bare hekle videre. Flytt en trådbit til første maske i hver omg.
Hvis du har 1 maske for mye eller for lite: fell eller øk 1 på neste omg. Det synes ikke.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (1 fm, øk) x 6 (18)
4. omg: (2 fm, øk) x 6 (24)
5. omg: (3 fm, øk) x 6 (30)
6. omg: (4 fm, øk) x 6 (36)
Mål: sirkelen skal være 5-6 cm bred. Hvis ikke, begynn på nytt, strammere eller løsere.
7. omg: (5 fm, øk) x 6 (42)
8. omg: (6 fm, øk) x 6 (48)
9. omg: (7 fm, øk) x 6 (54)
10-20. omg: 1 fm i hver maske (54)
21. omg: (7 fm, fell) x 6 (48)
22. omg: (2 fm, fell) x 12 (36)
23-24. omg: 1 fm i hver maske (36)
25. omg: (2 fm, øk) x 12 (48)
26-34. omg: 1 fm i hver maske (48)
35. omg: (2 fm, fell) x 12 (36)
36. omg: (1 fm, fell) x 12 (24)
Fyll nå, godt og fast. Trykk bunnen flat, så den står. Fyll på mer før siste omg.
37. omg: (2 fm, fell) x 6 (18)
38. omg: (1 fm, fell) x 6 (12)
39. omg: fell x 6 (6)
Klipp garnet, sy det gjennom de 6 maskene, og dra hullet sammen. Fest med 3 små sting.

Ører (hekle 2)
Hekles med brunt.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (3 fm, øk) x 3 (15)
Klipp alle delene med 50 cm garn igjen, og dra enden gjennom løkken.

Armer (hekle 2)
Hekle 1-4. omg med kremhvitt og resten med brunt.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3-8. omg: 1 fm i hver maske (12)

Føtter (hekle 2)
Hekle 1-4. omg som på armene, men med rosa. Fyll armer og føtter litt.

Ansikt
- Sy alt fast med tette sting, to ganger rundt. Fest tråden, og stikk enden inn i fyllet.
- Lite hvitt øye: hekle 1-4. omg som på armene. Stort: hekle et øre, og 1 omg til (15).
- Stikk et svart øye litt skjevt gjennom hvert hvite. Trykk skiven hardt på. Fyll litt.
- Velg den peneste siden. Sett midten av øynene 10 cm over bordet, med 1,5 cm mellom.
- Nese: hekle 1-3. omg som på føttene. Fyll den, og sy den mellom øynene, litt lavere.
- Tenner: hekle 3 lm med hvitt, hopp over den siste, og hekle 2 fm tilbake.
Ikke klipp. Lag 3 lm til og gjør det samme. Sy tennene under nesen, så de henger ned.

Sett den sammen
- Mage: hekle 1-8. omg som på kroppen, med kremhvitt. Klipp med 1,5 m igjen.
- Sy magen fast foran, rett under hodet, bare langs kanten. La resten være fri.
- Skjevt hode: bøy det til den ene siden er 2 cm lavere. Sy fast i halsen med 8 sting.
- Ører: øverst, 4 cm mellom, den hule siden fram. Sy bare nederste kant. Gjerne ulikt.
- Armer: på sidene, rett under hodet, med den åpne enden inn. Ikke dekk magen.
- Føtter: foran, helt nederst, med 3 cm mellom. Hamsteren skal stå selv.
- Dra i hver del. Ingenting skal løsne.$opp$ where id = 'skjev' and recipe = '';
update hh.hamsters set recipe = $opp$Dette trenger du
- Heklenål 3,5 mm, stoppenål, saks, linjal, 15 g fyllvatt og en trådbit til å merke med
- Bomullsgarn, 80 m per 50 g: ca. 35 g grått, 5 g rosa og 2 m svart
- Et plastlokk til å klippe i

Forkortelser
fm = fastmaske, lm = luftmaske, omg = omgang, øk = 2 fm i samme maske
fell = 2 masker blir til 1: hent garn i begge, og trekk garn gjennom alle 3 løkkene
(1 fm, øk) x 6 (18) = gjør det i parentesen 6 ganger. Da har du 18 masker.
Magisk ring: dra hullet sammen, og fest enden. Eller lag 2 lm og 6 fm i den første.

Kropp og hode
Hekles med grått nedenfra og opp. Siden med små v-er er utsiden. Høyde: ca. 12 cm.
Ikke lukk omgangene, bare hekle videre. Flytt en trådbit til første maske i hver omg.
Hvis du har 1 maske for mye eller for lite: fell eller øk 1 på neste omg. Det synes ikke.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (1 fm, øk) x 6 (18)
4. omg: (2 fm, øk) x 6 (24)
5. omg: (3 fm, øk) x 6 (30)
Mål: sirkelen skal være 4-5 cm bred. Hvis ikke, begynn på nytt, strammere eller løsere.
6. omg: (9 fm, øk) x 3 (33)
7-15. omg: 1 fm i hver maske (33)
Legg en rund skive, 4 cm bred, av plastlokket flatt i bunnen, og begynn å fylle.
16. omg: (9 fm, fell) x 3 (30)
17-29. omg: 1 fm i hver maske (30)
30. omg: (3 fm, fell) x 6 (24)
31-32. omg: 1 fm i hver maske (24)
Fyll nå resten, godt og fast. Fyll på mer før siste omg.
33. omg: (2 fm, fell) x 6 (18)
34. omg: (1 fm, fell) x 6 (12)
35. omg: fell x 6 (6)
Klipp garnet, sy det gjennom de 6 maskene, og dra hullet sammen. Fest med 3 små sting.

Ører (hekle 2)
Ører og armer hekles med grått.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: 1 fm i hver maske (12)
Klipp alle delene med 50 cm garn igjen, og dra enden gjennom løkken.

Armer (hekle 2)
1. omg: 6 fm i magisk ring (6)
2. omg: (2 fm, øk) x 2 (8)
3-6. omg: 1 fm i hver maske (8)

Føtter (hekle 2)
Hekles som armene, men med rosa. Fyll armer og føtter litt.

Ansikt
- Sy alt fast med tette sting, to ganger rundt. Fest tråden, og stikk enden inn i fyllet.
- Velg den peneste siden. Sett midten av øynene 10,5 cm over bordet, med 2 cm mellom.
- Øyne: sy 5 svarte, loddrette sting oppå hverandre for hvert øye, så lange som 1 maske.
- Nese: sy rosa sting tett i tett mellom øynene, litt lavere, 1 cm bred og 1 cm høy.
- Munn: sy ett lite rosa sting under nesen.

Sett den sammen
- La hele forsiden mellom føttene og ansiktet være fri for deler og sømmer.
Litt skjevt er bra. Ingen hamster skal bli helt lik en annen.
- Pølsen skal lene seg: fest dobbelt grått garn på den ene siden, 3 cm over bordet.
- Sy små sting 7 cm rett opp. Stram til de 7 cm er blitt 5,5, som på bildet. Fest godt.
- Ører: øverst, 2 cm mellom, den hule siden fram. Sy bare nederste kant. Gjerne ulikt.
- Armer: på sidene, ca. 7 cm over bordet, med den åpne enden inn.
- Føtter: foran, helt nederst, med 2 cm mellom. Hamsteren skal stå selv.
- Dra i hver del. Ingenting skal løsne.$opp$ where id = 'polse' and recipe = '';
update hh.hamsters set recipe = $opp$Dette trenger du
- Heklenål 3,5 mm, stoppenål, saks, linjal, 30 g fyllvatt og en trådbit til å merke med
- Bomullsgarn, 80 m per 50 g: ca. 50 g grønt, 10 g rosa, 5 g hvitt og 2 m svart

Forkortelser
fm = fastmaske, lm = luftmaske, omg = omgang, øk = 2 fm i samme maske
fell = 2 masker blir til 1: hent garn i begge, og trekk garn gjennom alle 3 løkkene
(1 fm, øk) x 6 (18) = gjør det i parentesen 6 ganger. Da har du 18 masker.
Magisk ring: dra hullet sammen, og fest enden. Eller lag 2 lm og 6 fm i den første.
Ny farge: trekk den gjennom de 2 siste løkkene i masken før byttet. Knyt endene inni.

Kropp og hode
Hekles med grønt nedenfra og opp. Siden med små v-er er utsiden. Høyde: ca. 12 cm.
Ikke lukk omgangene, bare hekle videre. Flytt en trådbit til første maske i hver omg.
Hvis du har 1 maske for mye eller for lite: fell eller øk 1 på neste omg. Det synes ikke.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (1 fm, øk) x 6 (18)
4. omg: (2 fm, øk) x 6 (24)
5. omg: (3 fm, øk) x 6 (30)
6. omg: (4 fm, øk) x 6 (36)
Mål: sirkelen skal være 5-6 cm bred. Hvis ikke, begynn på nytt, strammere eller løsere.
7. omg: (5 fm, øk) x 6 (42)
8. omg: (6 fm, øk) x 6 (48)
9-10. omg: 1 fm i hver maske (48)
11. omg: (7 fm, øk) x 6 (54)
12-18. omg: 1 fm i hver maske (54)
19. omg: (7 fm, fell) x 6 (48)
20-28. omg: 1 fm i hver maske (48)
29. omg: (6 fm, fell) x 6 (42)
30-31. omg: 1 fm i hver maske (42)
32. omg: (5 fm, fell) x 6 (36)
33. omg: (4 fm, fell) x 6 (30)
34. omg: (3 fm, fell) x 6 (24)
Fyll nå, godt og fast. Trykk bunnen flat, så den står. Fyll på mer før siste omg.
35. omg: (2 fm, fell) x 6 (18)
36. omg: (1 fm, fell) x 6 (12)
37. omg: fell x 6 (6)
Klipp garnet, sy det gjennom de 6 maskene, og dra hullet sammen. Fest med 3 små sting.

Ører (hekle 2)
Hekle ett stort og ett lite med grønt. Det lille er ferdig etter 2. omg.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (1 fm, øk) x 6 (18)
4. omg: 1 fm i hver maske (18)
Klipp alle delene med 50 cm garn igjen, og dra enden gjennom løkken.

Armer (hekle 2)
Hekle 1-3. omg med rosa og resten med grønt.
1. omg: 6 fm i magisk ring (6)
2. omg: (1 fm, øk) x 3 (9)
3-6. omg: 1 fm i hver maske (9)

Føtter (hekle 2)
Hekles som armene, men bare med rosa. Fyll armer og føtter litt.

Ansikt
- Sy alt fast med tette sting, to ganger rundt. Fest tråden, og stikk enden inn i fyllet.
- Øyne, med hvitt: hekle ett stort (1-3. omg) og ett lite (1-2. omg) som på ørene.
- Sy en svart prikk på hvert øye: 4 korte sting oppå hverandre.
- Velg den peneste siden. Sett midten av øynene 9 cm over bordet, med 1,5 cm mellom.
- Nese: sy rosa sting tett i tett mellom øynene, litt lavere, 1,5 cm bred og 1 cm høy.
- Munn: sy et svart smil, 3 cm bredt. Små sting ned fra nesen, og så opp mot hver side.

Sett den sammen
- La 6 x 5 cm midt på magen være helt fritt for deler og sømmer.
Litt skjevt er bra. Ingen hamster skal bli helt lik en annen.
- Ører: øverst, 3,5 cm mellom, den hule siden fram. Sy bare nederste kant. Gjerne ulikt.
- Armer: på sidene, ca. 6 cm over bordet, med den åpne enden inn.
- Føtter: foran, helt nederst, med 3 cm mellom. Hamsteren skal stå selv.
- Dra i hver del. Ingenting skal løsne.$opp$ where id = 'glis' and recipe = '';
update hh.hamsters set recipe = $opp$Dette trenger du
- Heklenål 3,5 mm, stoppenål, saks, linjal, 20 g fyllvatt og en trådbit til å merke med
- Bomullsgarn, 80 m per 50 g: ca. 25 g kremhvitt, 20 g rødbrunt, 5 g rosa og 2 m svart

Forkortelser
fm = fastmaske, lm = luftmaske, omg = omgang, øk = 2 fm i samme maske
fell = 2 masker blir til 1: hent garn i begge, og trekk garn gjennom alle 3 løkkene
(1 fm, øk) x 6 (18) = gjør det i parentesen 6 ganger. Da har du 18 masker.
Magisk ring: dra hullet sammen, og fest enden. Eller lag 2 lm og 6 fm i den første.
Ny farge: trekk den gjennom de 2 siste løkkene i masken før byttet. Knyt endene inni.

Kropp og hode
Hekles nedenfra og opp. Siden med små v-er er utsiden. Høyde: ca. 12 cm.
Ikke lukk omgangene, bare hekle videre. Flytt en trådbit til første maske i hver omg.
Hvis du har 1 maske for mye eller for lite: fell eller øk 1 på neste omg. Det synes ikke.
Farger: 7 omg kremhvitt, 3 rødbrunt, 3 kremhvitt, 3 rødbrunt og så videre.
Rødbrunt er 8-10., 14-16., 20-22., 26-28. og 32-37. omg. Ikke klipp mellom stripene.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (1 fm, øk) x 6 (18)
4. omg: (2 fm, øk) x 6 (24)
5. omg: (3 fm, øk) x 6 (30)
6. omg: (4 fm, øk) x 6 (36)
Mål: sirkelen skal være 5-6 cm bred. Hvis ikke, begynn på nytt, strammere eller løsere.
7. omg: 1 fm i hver maske (36)
8. omg: (5 fm, øk) x 6 (42)
9-18. omg: 1 fm i hver maske (42)
19. omg: (5 fm, fell) x 6 (36)
20-30. omg: 1 fm i hver maske (36)
31. omg: (4 fm, fell) x 6 (30)
Klipp det kremhvite garnet nå, og knyt enden fast inni. Resten er rødbrunt.
32-33. omg: 1 fm i hver maske (30)
34. omg: (3 fm, fell) x 6 (24)
Fyll nå, godt og fast. Trykk bunnen flat, så den står. Fyll på mer før siste omg.
35. omg: (2 fm, fell) x 6 (18)
36. omg: (1 fm, fell) x 6 (12)
37. omg: fell x 6 (6)
Klipp garnet, sy det gjennom de 6 maskene, og dra hullet sammen. Fest med 3 små sting.

Ører (hekle 2)
Hekle 1-2. omg med rosa og 3. omg med kremhvitt. Knyt fargeendene bak på øret.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: 1 fm i hver maske (12)
Klipp alle delene med 50 cm garn igjen, og dra enden gjennom løkken.

Armer (hekle 2)
Hekles med kremhvitt.
1. omg: 6 fm i magisk ring (6)
2. omg: (2 fm, øk) x 2 (8)
3-6. omg: 1 fm i hver maske (8)

Føtter (hekle 2)
Hekles som armene, men med rosa. Fyll armer og føtter litt.

Ansikt
- Sy alt fast med tette sting, to ganger rundt. Fest tråden, og stikk enden inn i fyllet.
- Velg siden der du ser fargebyttene minst. Der skal ansiktet være.
- Sett øynene midt på den øverste kremhvite stripen, med 2,5 cm mellom.
- Øyne: sy 5 svarte, loddrette sting oppå hverandre for hvert øye, så lange som 1 maske.
- Nese: sy rosa sting tett i tett mellom øynene, litt lavere, 1 cm bred og 1 cm høy.
- Munn: sy ett lite rosa sting under nesen.

Sett den sammen
- La 6 x 5 cm midt på magen være helt fritt for deler og sømmer.
- Den skal lene seg: fest dobbelt kremhvitt garn på den ene siden, 3 cm over bordet.
- Sy små sting 7 cm rett opp. Stram til de 7 cm er blitt 5, som på bildet. Fest godt.
- Ører: øverst, 3 cm mellom, den hule siden fram. Sy bare nederste kant. Gjerne ulikt.
- Armer: på sidene, ca. 6 cm over bordet, med den åpne enden inn.
- Føtter: foran, helt nederst, med 2 cm mellom. Hamsteren skal stå selv.
- Dra i hver del. Ingenting skal løsne.$opp$ where id = 'stripe' and recipe = '';
update hh.hamsters set recipe = $opp$Dette trenger du
- Heklenål 3,5 mm, stoppenål, saks, linjal, 15 g fyllvatt og 2 svarte sikkerhetsøyne 8 mm
- Bomullsgarn, 80 m per 50 g: ca. 30 g kremhvitt, 10 g rosa og 3 m hvitt
- Et plastlokk til å klippe i, og en blyant

Forkortelser
fm = fastmaske, lm = luftmaske, omg = omgang, øk = 2 fm i samme maske
fell = 2 masker blir til 1: hent garn i begge, og trekk garn gjennom alle 3 løkkene
(1 fm, øk) x 6 (18) = gjør det i parentesen 6 ganger. Da har du 18 masker.
Magisk ring: dra hullet sammen, og fest enden. Eller lag 2 lm og 6 fm i den første.

Kropp og hode
Hekles med kremhvitt nedenfra og opp. Siden med små v-er er utsiden. Høyde: ca. 14 cm.
Ikke lukk omgangene, bare hekle videre. Flytt en trådbit til første maske i hver omg.
Hvis du har 1 maske for mye eller for lite: fell eller øk 1 på neste omg. Det synes ikke.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (1 fm, øk) x 6 (18)
4. omg: (2 fm, øk) x 6 (24)
5. omg: (3 fm, øk) x 6 (30)
Mål: sirkelen skal være 4-5 cm bred. Hvis ikke, begynn på nytt, strammere eller løsere.
6-15. omg: 1 fm i hver maske (30)
Legg en rund skive, 4 cm bred, av plastlokket flatt i bunnen, og begynn å fylle.
16-32. omg: 1 fm i hver maske (30)
Stopp. Sett inn øynene nå: på motsatt side av trådbiten, 1 omg ned fra kanten.
La det være 6 masker mellom. Trykk plastskiven hardt på inni. Den kan ikke tas av igjen.
33. omg: (3 fm, fell) x 6 (24)
34. omg: 1 fm i hver maske (24)
Fyll nå resten, godt og fast. Dytt fyllet ned med blyanten. Fyll på mer før siste omg.
35. omg: (2 fm, fell) x 6 (18)
36. omg: (1 fm, fell) x 6 (12)
37. omg: fell x 6 (6)
Klipp garnet, sy det gjennom de 6 maskene, og dra hullet sammen. Fest med 3 små sting.

Ører (hekle 2)
Hekles med rosa.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: 1 fm i hver maske (12)
Klipp alle delene med 50 cm garn igjen, og dra enden gjennom løkken.

Armer (hekle 2)
Armene er bare runde hender. Hekles med rosa.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: 1 fm i hver maske (12)

Føtter (hekle 2)
Hekles som armene, og så 1 omg til (12). Fyll hender og føtter litt.

Ansikt
- Sy alt fast med tette sting, to ganger rundt. Fest tråden, og stikk enden inn i fyllet.
Hekle nesen med rosa:
1. omg: 6 fm i magisk ring (6)
2. omg: (1 fm, øk) x 3 (9)
3. omg: 1 fm i hver maske (9)
- Fyll nesen, og sy den mellom øynene, litt lavere.
- Tenner: hekle 4 lm med hvitt, hopp over den siste, og hekle 3 fm tilbake.
Ikke klipp. Lag 4 lm til og gjør det samme. Sy tennene under nesen, så de henger ned.

Sett den sammen
- La hele forsiden mellom føttene og ansiktet være fri for deler og sømmer.
Litt skjevt er bra. Ingen hamster skal bli helt lik en annen.
- Ører: øverst, 1,5 cm mellom, den hule siden fram. Sy bare nederste kant. Gjerne ulikt.
- Armer: på sidene, ca. 9 cm over bordet, med den åpne enden inn.
- Føtter: foran, helt nederst, med 2 cm mellom. Hamsteren skal stå selv.
- Dra i hver del. Ingenting skal løsne.$opp$ where id = 'lang' and recipe = '';
update hh.hamsters set recipe = $opp$Dette trenger du
- Heklenål 3,5 mm, stoppenål, saks, linjal, 25 g fyllvatt og en trådbit til å merke med
- Bomullsgarn, 80 m per 50 g: ca. 45 g gyllent gult, 5 g rosa, 5 g hvitt og 2 m svart

Forkortelser
fm = fastmaske, lm = luftmaske, omg = omgang, øk = 2 fm i samme maske
fell = 2 masker blir til 1: hent garn i begge, og trekk garn gjennom alle 3 løkkene
(1 fm, øk) x 6 (18) = gjør det i parentesen 6 ganger. Da har du 18 masker.
Magisk ring: dra hullet sammen, og fest enden. Eller lag 2 lm og 6 fm i den første.

Kropp og hode
Hekles med gult nedenfra og opp. Siden med små v-er er utsiden. Høyde: ca. 12 cm.
Ikke lukk omgangene, bare hekle videre. Flytt en trådbit til første maske i hver omg.
Hvis du har 1 maske for mye eller for lite: fell eller øk 1 på neste omg. Det synes ikke.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (1 fm, øk) x 6 (18)
4. omg: (2 fm, øk) x 6 (24)
5. omg: (3 fm, øk) x 6 (30)
6. omg: (4 fm, øk) x 6 (36)
Mål: sirkelen skal være 5-6 cm bred. Hvis ikke, begynn på nytt, strammere eller løsere.
7. omg: (5 fm, øk) x 6 (42)
8-9. omg: 1 fm i hver maske (42)
10. omg: (6 fm, øk) x 6 (48)
11-18. omg: 1 fm i hver maske (48)
19. omg: (2 fm, fell) x 12 (36)
20-22. omg: 1 fm i hver maske (36)
23. omg: (5 fm, øk) x 6 (42)
24-29. omg: 1 fm i hver maske (42)
30. omg: (5 fm, fell) x 6 (36)
31-32. omg: 1 fm i hver maske (36)
33. omg: (4 fm, fell) x 6 (30)
34. omg: (3 fm, fell) x 6 (24)
Fyll nå, godt og fast. Trykk bunnen flat, så den står. Fyll på mer før siste omg.
35. omg: (2 fm, fell) x 6 (18)
36. omg: (1 fm, fell) x 6 (12)
37. omg: fell x 6 (6)
Klipp garnet, sy det gjennom de 6 maskene, og dra hullet sammen. Fest med 3 små sting.

Ører (hekle 2)
Ører og armer hekles med gult.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: 1 fm i hver maske (12)
Klipp alle delene med 50 cm garn igjen, og dra enden gjennom løkken.

Armer (hekle 2)
1. omg: 6 fm i magisk ring (6)
2. omg: (1 fm, øk) x 3 (9)
3-6. omg: 1 fm i hver maske (9)

Føtter (hekle 2)
Hekles som armene, men med rosa. Fyll armer og føtter litt.

Ansikt
- Sy alt fast med tette sting, to ganger rundt. Fest tråden, og stikk enden inn i fyllet.
Hekle to hvite øyne:
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
- Sy en svart prikk på hvert øye: 4 korte sting oppå hverandre.
- Velg den peneste siden. Sett midten av øynene 9,5 cm over bordet, med 1,5 cm mellom.
- Nese: sy rosa sting tett i tett mellom øynene, litt lavere, 1,5 cm bred og 1 cm høy.
- Munn: sy en skrå, svart strek av små sting under nesen, ca. 2,5 cm lang.
- Tann: sy 4 hvite, litt skrå sting tett i tett under streken, litt under 1 cm lange.

Sett den sammen
- La 6 x 5 cm midt på magen være helt fritt for deler og sømmer.
- Ører: øverst, 2,5 cm mellom, den hule siden fram. Sy bare nederste kant. Gjerne ulikt.
- La tråden fra hvert øre stikke ut: fest den med knute ved hodet og klipp den 2 cm lang.
- Armer: på sidene, ca. 6 cm over bordet, med den åpne enden inn.
- Føtter: foran, helt nederst, med 3 cm mellom. Hamsteren skal stå selv.
- Dra i hver del. Ingenting skal løsne.$opp$ where id = 'tann' and recipe = '';
update hh.hamsters set recipe = $opp$Dette trenger du
- Heklenål 3,5 mm, stoppenål, saks, linjal, 15 g fyllvatt og en trådbit til å merke med
- Bomullsgarn, 80 m per 50 g: ca. 35 g blått, 5 g rosa, 3 m hvitt og 2 m svart
- Et plastlokk til å klippe i

Forkortelser
fm = fastmaske, lm = luftmaske, omg = omgang, øk = 2 fm i samme maske
fell = 2 masker blir til 1: hent garn i begge, og trekk garn gjennom alle 3 løkkene
(1 fm, øk) x 6 (18) = gjør det i parentesen 6 ganger. Da har du 18 masker.
Magisk ring: dra hullet sammen, og fest enden. Eller lag 2 lm og 6 fm i den første.
Ny farge: trekk den gjennom de 2 siste løkkene i masken før byttet. Knyt endene inni.

Kropp og hode
Hekles med blått nedenfra og opp. Siden med små v-er er utsiden. Høyde: ca. 12 cm.
Ikke lukk omgangene, bare hekle videre. Flytt en trådbit til første maske i hver omg.
Hvis du har 1 maske for mye eller for lite: fell eller øk 1 på neste omg. Det synes ikke.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (1 fm, øk) x 6 (18)
4. omg: (2 fm, øk) x 6 (24)
5. omg: (3 fm, øk) x 6 (30)
Mål: sirkelen skal være 4-5 cm bred. Hvis ikke, begynn på nytt, strammere eller løsere.
6. omg: (9 fm, øk) x 3 (33)
7-13. omg: 1 fm i hver maske (33)
Legg en rund skive, 4 cm bred, av plastlokket flatt i bunnen, og begynn å fylle.
14. omg: (9 fm, fell) x 3 (30)
15. omg: (8 fm, fell) x 3 (27)
16-21. omg: 1 fm i hver maske (27)
22. omg: (8 fm, øk) x 3 (30)
23-31. omg: 1 fm i hver maske (30)
32. omg: (3 fm, fell) x 6 (24)
33. omg: 1 fm i hver maske (24)
Fyll nå resten, godt og fast. Fyll på mer før siste omg.
34. omg: (2 fm, fell) x 6 (18)
35. omg: (1 fm, fell) x 6 (12)
36. omg: fell x 6 (6)
Klipp garnet, sy det gjennom de 6 maskene, og dra hullet sammen. Fest med 3 små sting.

Ører (hekle 2)
Ører og armer hekles med blått.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: 1 fm i hver maske (12)
Klipp alle delene med 50 cm garn igjen, og dra enden gjennom løkken.

Armer (hekle 2)
1. omg: 6 fm i magisk ring (6)
2. omg: (2 fm, øk) x 2 (8)
3-6. omg: 1 fm i hver maske (8)

Føtter (hekle 2)
Hekles som armene, men med rosa på 1-3. omg. Fyll armer og føtter litt.

Ansikt
- Sy alt fast med tette sting, to ganger rundt. Fest tråden, og stikk enden inn i fyllet.
Hvite øyne: hekle ett stort og ett lite. Det lille er ferdig etter 1. omg.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
- Sy en svart prikk på hvert øye: 4 korte sting oppå hverandre.
- Velg den peneste siden. Sett midten av øynene 10,5 cm over bordet, med 1 cm mellom.
- Nese: sy rosa sting tett i tett mellom øynene, litt lavere, 1 cm bred og 1 cm høy.
- Munn: sy ett lite rosa sting under nesen.

Sett den sammen
- La hele forsiden mellom føttene og ansiktet være fri for deler og sømmer.
Litt skjevt er bra. Ingen hamster skal bli helt lik en annen.
- Bananen skal bøyes: fest dobbelt blått garn på den ene siden, 3 cm over bordet.
- Sy små sting 7 cm rett opp. Stram til de 7 cm er blitt 5, som på bildet. Fest godt.
- Ører: øverst, 2 cm mellom, den hule siden fram. Sy bare nederste kant. Gjerne ulikt.
- Armer: på sidene, ca. 6,5 cm over bordet, med den åpne enden inn.
- Føtter: foran, helt nederst, med 2 cm mellom. Hamsteren skal stå selv.
- Dra i hver del. Ingenting skal løsne.$opp$ where id = 'banan' and recipe = '';
update hh.hamsters set recipe = $opp$Dette trenger du
- Heklenål 3,5 mm, stoppenål, saks, linjal, 25 g fyllvatt og 2 svarte sikkerhetsøyne 8 mm
- Bomullsgarn, 80 m per 50 g: ca. 45 g beige, 10 g rosa og 3 m hvitt
- Et stykke papp som er 5 cm bredt

Forkortelser
fm = fastmaske, lm = luftmaske, omg = omgang, øk = 2 fm i samme maske
fell = 2 masker blir til 1: hent garn i begge, og trekk garn gjennom alle 3 løkkene
(1 fm, øk) x 6 (18) = gjør det i parentesen 6 ganger. Da har du 18 masker.
Magisk ring: dra hullet sammen, og fest enden. Eller lag 2 lm og 6 fm i den første.

Kropp og hode
Hekles med beige nedenfra og opp. Siden med små v-er er utsiden. Høyde: ca. 12 cm.
Ikke lukk omgangene, bare hekle videre. Flytt en trådbit til første maske i hver omg.
Hvis du har 1 maske for mye eller for lite: fell eller øk 1 på neste omg. Det synes ikke.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (1 fm, øk) x 6 (18)
4. omg: (2 fm, øk) x 6 (24)
5. omg: (3 fm, øk) x 6 (30)
6. omg: (4 fm, øk) x 6 (36)
Mål: sirkelen skal være 5-6 cm bred. Hvis ikke, begynn på nytt, strammere eller løsere.
7. omg: (5 fm, øk) x 6 (42)
8-9. omg: 1 fm i hver maske (42)
10. omg: (6 fm, øk) x 6 (48)
11-18. omg: 1 fm i hver maske (48)
19. omg: (6 fm, fell) x 6 (42)
20-28. omg: 1 fm i hver maske (42)
29. omg: (5 fm, fell) x 6 (36)
30-31. omg: 1 fm i hver maske (36)
Stopp. Sett inn øynene nå: på motsatt side av trådbiten, 3 omg ned fra kanten.
La det være 7 masker mellom. Trykk plastskiven hardt på inni. Den kan ikke tas av igjen.
32. omg: (4 fm, fell) x 6 (30)
33. omg: (3 fm, fell) x 6 (24)
Fyll nå, godt og fast. Trykk bunnen flat, så den står. Fyll på mer før siste omg.
34. omg: (2 fm, fell) x 6 (18)
35. omg: (1 fm, fell) x 6 (12)
36. omg: fell x 6 (6)
Klipp garnet, sy det gjennom de 6 maskene, og dra hullet sammen. Fest med 3 små sting.

Armer (hekle 2)
Armene er bare runde hender. Hekles med rosa.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3-4. omg: 1 fm i hver maske (12)
Klipp alle delene med 50 cm garn igjen, og dra enden gjennom løkken.

Føtter (hekle 2)
Hekles som armene. Fyll hender og føtter litt.

Ansikt
- Sy alt fast med tette sting, to ganger rundt. Fest tråden, og stikk enden inn i fyllet.
- Nese: hekle 1-3. omg som på armene. Fyll den, og sy den mellom øynene, litt lavere.
- Tenner: hekle 4 lm med hvitt, hopp over den siste, og hekle 3 fm tilbake.
Ikke klipp. Lag 4 lm til og gjør det samme. Sy tennene under nesen, så de henger ned.

Bust
Bust er de lange trådene. Lag dem nå, og sett dem på til slutt.
- Vikle beige garn 120 ganger rundt pappen, og klipp det opp langs den ene kanten.

Sett den sammen
- La 6 x 5 cm midt på magen være helt fritt for deler og sømmer.
Denne hamsteren skal ikke ha ører.
- Armer: på sidene, ca. 6 cm over bordet, med den åpne enden inn.
- Føtter: foran, helt nederst, med 3 cm mellom. Hamsteren skal stå selv.
- Bust: stikk heklenålen under en maske. Brett en tråd dobbel, og trekk løkken gjennom.
- Trekk begge endene gjennom løkken og stram. Knyt en dobbel knute tett inntil kroppen.
- Sett en tråd for hver 1,5 cm på sidene og ryggen. Sett resten tettere på hodet.
- Ingen tråder rundt øynene, under munnen eller på magen. Klipp dem litt ulikt til slutt.
- Dra i hver del og i hver tråd. Ingenting skal løsne.$opp$ where id = 'bust' and recipe = '';
update hh.hamsters set recipe = $opp$Dette trenger du
- Heklenål 3,5 mm, stoppenål, saks, linjal, 35 g fyllvatt og en trådbit til å merke med
- Bomullsgarn, 80 m per 50 g: ca. 55 g rosa, 3 m rødt og 2 m svart

Forkortelser
fm = fastmaske, lm = luftmaske, omg = omgang, øk = 2 fm i samme maske
fell = 2 masker blir til 1: hent garn i begge, og trekk garn gjennom alle 3 løkkene
(1 fm, øk) x 6 (18) = gjør det i parentesen 6 ganger. Da har du 18 masker.
Magisk ring: dra hullet sammen, og fest enden. Eller lag 2 lm og 6 fm i den første.

Kropp og hode
Hekles med rosa nedenfra og opp. Siden med små v-er er utsiden. Høyde: ca. 12 cm.
Ikke lukk omgangene, bare hekle videre. Flytt en trådbit til første maske i hver omg.
Hvis du har 1 maske for mye eller for lite: fell eller øk 1 på neste omg. Det synes ikke.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (1 fm, øk) x 6 (18)
4. omg: (2 fm, øk) x 6 (24)
5. omg: (3 fm, øk) x 6 (30)
6. omg: (4 fm, øk) x 6 (36)
Mål: sirkelen skal være 5-6 cm bred. Hvis ikke, begynn på nytt, strammere eller løsere.
7. omg: (5 fm, øk) x 6 (42)
8. omg: (6 fm, øk) x 6 (48)
9. omg: (7 fm, øk) x 6 (54)
10-11. omg: 1 fm i hver maske (54)
12. omg: (8 fm, øk) x 6 (60)
13-18. omg: 1 fm i hver maske (60)
19. omg: (8 fm, fell) x 6 (54)
20. omg: (7 fm, fell) x 6 (48)
21-29. omg: 1 fm i hver maske (48)
30. omg: (6 fm, fell) x 6 (42)
31-32. omg: 1 fm i hver maske (42)
33. omg: (5 fm, fell) x 6 (36)
34. omg: (4 fm, fell) x 6 (30)
35. omg: (3 fm, fell) x 6 (24)
Fyll nå, godt og fast. Rull fyllet til små baller, så blir hamsteren klumpete.
Legg fyllet jevnt bak magen. Trykk bunnen flat. Fyll på mer før siste omg.
36. omg: (2 fm, fell) x 6 (18)
37. omg: (1 fm, fell) x 6 (12)
38. omg: fell x 6 (6)
Klipp garnet, sy det gjennom de 6 maskene, og dra hullet sammen. Fest med 3 små sting.

Ører (hekle 2)
Ører, armer og føtter hekles med rosa.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: 1 fm i hver maske (12)
Klipp alle delene med 50 cm garn igjen, og dra enden gjennom løkken.

Armer (hekle 2)
1. omg: 6 fm i magisk ring (6)
2. omg: (1 fm, øk) x 3 (9)
3-6. omg: 1 fm i hver maske (9)

Føtter (hekle 2)
Hekles som armene. Fyll armer og føtter litt.

Ansikt
- Sy alt fast med tette sting, to ganger rundt. Fest tråden, og stikk enden inn i fyllet.
- Velg den peneste siden. Sett midten av øynene 9,5 cm over bordet, med 3 cm mellom.
- Øyne: sy 6 svarte, loddrette sting oppå hverandre for hvert øye, litt under 1 cm lange.
- Nese: hekle den som et øre, men med rødt. Fyll den godt, så den blir rund.
- Sy nesen mellom øynene, litt lavere. Sy ett lite, rødt sting rett under den.

Sett den sammen
- La 6 x 5 cm midt på magen være helt fritt for deler og sømmer.
Litt skjevt er bra. Ingen hamster skal bli helt lik en annen.
- Ører: øverst, 3,5 cm mellom, den hule siden fram. Sy bare nederste kant. Gjerne ulikt.
- Armer: på sidene, ca. 6 cm over bordet, med den åpne enden inn.
- Føtter: foran, helt nederst, med 4 cm mellom. Hamsteren skal stå selv.
- Dra i hver del. Ingenting skal løsne.$opp$ where id = 'klump' and recipe = '';
update hh.hamsters set recipe = $opp$Dette trenger du
- Heklenål 3,5 mm, stoppenål, saks, linjal, 25 g fyllvatt og en trådbit til å merke med
- Bomullsgarn, 80 m per 50 g: ca. 20 g brunt, 20 g kremhvitt, 10 g grønt og 5 g rosa
- 3 m svart og 2 m hvitt garn til ansiktet

Forkortelser
fm = fastmaske, lm = luftmaske, omg = omgang, øk = 2 fm i samme maske
fell = 2 masker blir til 1: hent garn i begge, og trekk garn gjennom alle 3 løkkene
(1 fm, øk) x 6 (18) = gjør det i parentesen 6 ganger. Da har du 18 masker.
Magisk ring: dra hullet sammen, og fest enden. Eller lag 2 lm og 6 fm i den første.
Ny farge: trekk den gjennom de 2 siste løkkene i masken før byttet. Knyt endene inni.

Kropp og hode
Hekles nedenfra og opp. Siden med små v-er er utsiden. Høyde: ca. 12 cm.
Ikke lukk omgangene, bare hekle videre. Flytt en trådbit til første maske i hver omg.
Hvis du har 1 maske for mye eller for lite: fell eller øk 1 på neste omg. Det synes ikke.
Hekle 1-15. omg med kremhvitt, 16-20. omg med grønt og resten med brunt.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (1 fm, øk) x 6 (18)
4. omg: (2 fm, øk) x 6 (24)
5. omg: (3 fm, øk) x 6 (30)
6. omg: (4 fm, øk) x 6 (36)
Mål: sirkelen skal være 5-6 cm bred. Hvis ikke, begynn på nytt, strammere eller løsere.
7. omg: (5 fm, øk) x 6 (42)
8-9. omg: 1 fm i hver maske (42)
10. omg: (6 fm, øk) x 6 (48)
11-18. omg: 1 fm i hver maske (48)
19. omg: (6 fm, fell) x 6 (42)
20-30. omg: 1 fm i hver maske (42)
31. omg: (5 fm, fell) x 6 (36)
32. omg: (4 fm, fell) x 6 (30)
33. omg: (3 fm, fell) x 6 (24)
Fyll nå, godt og fast. Trykk bunnen flat, så den står. Fyll på mer før siste omg.
34. omg: (2 fm, fell) x 6 (18)
35. omg: (1 fm, fell) x 6 (12)
36. omg: fell x 6 (6)
Klipp garnet, sy det gjennom de 6 maskene, og dra hullet sammen. Fest med 3 små sting.

Ører (hekle 2)
Hekles med brunt.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: 1 fm i hver maske (12)
Klipp alle delene med 50 cm garn igjen, og dra enden gjennom løkken.

Armer (hekle 2)
Hekle den ene med rosa og den andre med brunt.
1. omg: 6 fm i magisk ring (6)
2. omg: (1 fm, øk) x 3 (9)
3-6. omg: 1 fm i hver maske (9)

Føtter (hekle 2)
Hekles som armene, men den ene med rosa og den andre med kremhvitt.
Fyll armer og føtter litt.

Ansikt
- Sy alt fast med tette sting, to ganger rundt. Fest tråden, og stikk enden inn i fyllet.
- Velg den peneste siden. Sett midten av øynene 9,5 cm over bordet, med 2,5 cm mellom.
- Øyne: sy 6 svarte, loddrette sting oppå hverandre for hvert øye, litt under 1 cm lange.
- Øyenbryn: sy ett skrått, svart sting over hvert øye, høyest inn mot midten.
- Nese: sy rosa sting tett i tett mellom øynene, litt lavere, 1 cm bred og 1 cm høy.
- Munn: sy ett svart sting rett ned fra nesen, og ett på 1 cm til hver side.
- Tann: sy 3 hvite, loddrette sting tett i tett under munnen, litt under 1 cm lange.

Sett den sammen
- La 6 x 5 cm midt på magen være helt fritt for deler og sømmer.
Litt skjevt er bra. Ingen hamster skal bli helt lik en annen.
- Ører: øverst, 3 cm mellom, den hule siden fram. Sy bare nederste kant. Gjerne ulikt.
- Armer: på sidene, ca. 6 cm over bordet, med den åpne enden inn.
- Føtter: foran, helt nederst, med 3 cm mellom. Hamsteren skal stå selv.
- Dra i hver del. Ingenting skal løsne.$opp$ where id = 'rest' and recipe = '';
update hh.hamsters set recipe = $opp$Dette trenger du
- Heklenål 3,5 mm, stoppenål, saks, linjal, 45 g fyllvatt og 2 svarte sikkerhetsøyne 8 mm
- Bomullsgarn, 80 m per 50 g: ca. 55 g brunt, 15 g kremhvitt, 10 g rosa og 2 m hvitt

Forkortelser
fm = fastmaske, lm = luftmaske, omg = omgang, øk = 2 fm i samme maske
fell = 2 masker blir til 1: hent garn i begge, og trekk garn gjennom alle 3 løkkene
(1 fm, øk) x 6 (18) = gjør det i parentesen 6 ganger. Da har du 18 masker.
Magisk ring: dra hullet sammen, og fest enden. Eller lag 2 lm og 6 fm i den første.
Ny farge: trekk den gjennom de 2 siste løkkene i masken før byttet. Knyt endene inni.

Kropp og hode
Hekles med brunt nedenfra og opp. Siden med små v-er er utsiden. Høyde: ca. 10 cm.
Ikke lukk omgangene, bare hekle videre. Flytt en trådbit til første maske i hver omg.
Hvis du har 1 maske for mye eller for lite: fell eller øk 1 på neste omg. Det synes ikke.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (1 fm, øk) x 6 (18)
4. omg: (2 fm, øk) x 6 (24)
5. omg: (3 fm, øk) x 6 (30)
6. omg: (4 fm, øk) x 6 (36)
Mål: sirkelen skal være 5-6 cm bred. Hvis ikke, begynn på nytt, strammere eller løsere.
7. omg: (5 fm, øk) x 6 (42)
8. omg: (6 fm, øk) x 6 (48)
9. omg: (7 fm, øk) x 6 (54)
10. omg: (8 fm, øk) x 6 (60)
11. omg: (4 fm, øk) x 12 (72)
12-22. omg: 1 fm i hver maske (72)
23. omg: (4 fm, fell) x 12 (60)
24-28. omg: 1 fm i hver maske (60)
29. omg: (3 fm, fell) x 12 (48)
30-32. omg: 1 fm i hver maske (48)
Stopp. Sett inn øynene nå: på motsatt side av trådbiten, 4 omg ned fra kanten.
La det være 7 masker mellom. Trykk plastskiven hardt på inni. Den kan ikke tas av igjen.
33. omg: (2 fm, fell) x 12 (36)
34. omg: (1 fm, fell) x 12 (24)
Fyll nå, godt og fast. Trykk bunnen flat, så den står. Fyll på mer før siste omg.
35. omg: (2 fm, fell) x 6 (18)
36. omg: (1 fm, fell) x 6 (12)
37. omg: fell x 6 (6)
Klipp garnet, sy det gjennom de 6 maskene, og dra hullet sammen. Fest med 3 små sting.

Ører (hekle 2)
Hekle 1-2. omg med rosa og 3. omg med brunt. Knyt fargeendene bak på øret.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (3 fm, øk) x 3 (15)
Klipp alle delene med 50 cm garn igjen, og dra enden gjennom løkken.

Armer (hekle 2)
Armene er bare runde hender. Hekles med rosa.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3-4. omg: 1 fm i hver maske (12)

Føtter (hekle 2)
Hekles som armene. Fyll hender og føtter litt.

Ansikt
- Sy alt fast med tette sting, to ganger rundt. Fest tråden, og stikk enden inn i fyllet.
- Nese: hekle 1-3. omg som på armene. Fyll den, og sy den mellom øynene, litt lavere.
- Hekle 2 kremhvite kinn: 1-4. omg som på kroppen og 1 omg til (24). Klipp med 1 m igjen.

Sett den sammen
- Mage: hekle 1-9. omg som på kroppen, med kremhvitt. Klipp med 2 m igjen.
- Sy magen fast foran, rett under nesen, bare langs kanten. La 5 x 5 cm være helt fritt.
- Kinn: fyll dem litt, og sy dem under øynene med 1,5 cm mellom, så nesen synes.
- Tenner: sy to hvite tenner tett sammen rett under nesen, 4 sting hver, 1 cm lange.
- Ører: øverst, 3 cm mellom, den hule siden fram. Sy bare nederste kant. Gjerne ulikt.
- Armer: på sidene, rett under kinnene, med den åpne enden inn. Ikke dekk magen.
- Føtter: foran, helt nederst, med 5 cm mellom. Hamsteren skal stå selv.
- Dra i hver del. Ingenting skal løsne.$opp$ where id = 'feit' and recipe = '';
update hh.hamsters set recipe = $opp$Dette trenger du
- Heklenål 3,5 mm, stoppenål, saks, linjal, 25 g fyllvatt og en trådbit til å merke med
- Bomullsgarn, 80 m per 50 g: ca. 40 g kremhvitt, 5 g brunt, 10 g rosa og 2 m svart

Forkortelser
fm = fastmaske, lm = luftmaske, omg = omgang, øk = 2 fm i samme maske
fell = 2 masker blir til 1: hent garn i begge, og trekk garn gjennom alle 3 løkkene
(1 fm, øk) x 6 (18) = gjør det i parentesen 6 ganger. Da har du 18 masker.
Magisk ring: dra hullet sammen, og fest enden. Eller lag 2 lm og 6 fm i den første.
Ny farge: trekk den gjennom de 2 siste løkkene i masken før byttet. Knyt endene inni.

Kropp og hode
Hekles med kremhvitt nedenfra og opp. Siden med små v-er er utsiden. Høyde: ca. 12 cm.
Ikke lukk omgangene, bare hekle videre. Flytt en trådbit til første maske i hver omg.
Hvis du har 1 maske for mye eller for lite: fell eller øk 1 på neste omg. Det synes ikke.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (1 fm, øk) x 6 (18)
4. omg: (2 fm, øk) x 6 (24)
5. omg: (3 fm, øk) x 6 (30)
6. omg: (4 fm, øk) x 6 (36)
Mål: sirkelen skal være 5-6 cm bred. Hvis ikke, begynn på nytt, strammere eller løsere.
7. omg: (5 fm, øk) x 6 (42)
8-9. omg: 1 fm i hver maske (42)
10. omg: (6 fm, øk) x 6 (48)
11-18. omg: 1 fm i hver maske (48)
19. omg: (2 fm, fell) x 12 (36)
20-21. omg: 1 fm i hver maske (36)
22. omg: (5 fm, øk) x 6 (42)
23-29. omg: 1 fm i hver maske (42)
30. omg: (5 fm, fell) x 6 (36)
31-32. omg: 1 fm i hver maske (36)
33. omg: (4 fm, fell) x 6 (30)
34. omg: (3 fm, fell) x 6 (24)
Fyll nå, godt og fast. Trykk bunnen flat, så den står. Fyll på mer før siste omg.
35. omg: (2 fm, fell) x 6 (18)
36. omg: (1 fm, fell) x 6 (12)
37. omg: fell x 6 (6)
Klipp garnet, sy det gjennom de 6 maskene, og dra hullet sammen. Fest med 3 små sting.

Ører (hekle 2)
Hekles med brunt.
1. omg: 6 fm i magisk ring (6)
2. omg: øk x 6 (12)
3. omg: (3 fm, øk) x 3 (15)
Klipp alle delene med 50 cm garn igjen, og dra enden gjennom løkken.

Armer (hekle 2)
Hekle 1-3. omg med rosa og resten med kremhvitt.
1. omg: 6 fm i magisk ring (6)
2. omg: (1 fm, øk) x 3 (9)
3-8. omg: 1 fm i hver maske (9)

Føtter (hekle 2)
Hekle 1-6. omg som på armene, men bare med rosa. Fyll føttene litt, ikke armene.

Ansikt
- Sy alt fast med tette sting, to ganger rundt. Fest tråden, og stikk enden inn i fyllet.
- Velg den peneste siden. Sett midten av øynene 9,5 cm over bordet, med 2 cm mellom.
- Lukkede øyne: sy hvert med 3 svarte sting oppå hverandre, 1 cm lange, lavest ytterst.
- Nese: sy rosa sting tett i tett mellom øynene, litt lavere, 1 cm bred og 1 cm høy.
- Munn: sy ett rosa sting rett ned fra nesen, og ett kort og skrått til hver side.

Sett den sammen
- La 6 x 5 cm midt på magen være helt fritt for deler og sømmer.
Litt skjevt er bra. Ingen hamster skal bli helt lik en annen.
- Skjevt hode: bøy det til den ene siden er 1,5 cm lavere. Sy fast i halsen med 6 sting.
- Ører: øverst, 2,5 cm mellom, den hule siden fram. Sy bare nederste kant. Gjerne ulikt.
- Armer: på sidene, rett under hodet. Sy bare den åpne enden fast, så de henger ned.
- Føtter: foran, helt nederst, med 3 cm mellom. Hamsteren skal stå selv.
- Dra i hver del. Ingenting skal løsne.$opp$ where id = 'trott' and recipe = '';

revoke execute on all functions in schema hh from public;
