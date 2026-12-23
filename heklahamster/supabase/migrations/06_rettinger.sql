-- Rettelser etter gjennomgangen 23. desember. Kjøres etter 01–05.

-- ---------- Tekst ----------
-- Også de usynlige tegnene som snur leseretningen. U+200D får være: den holder sammensatte emojier sammen.
create or replace function hh.line(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(regexp_replace(coalesce(t, ''), '[\u200B\u200E\u200F\u061C\uFEFF\u202A-\u202E\u2066-\u2069]', '', 'g'), '[[:cntrl:]\s]+', ' ', 'g'))
$$;
create or replace function hh.lines(t text) returns text language sql immutable as $$
  select btrim(regexp_replace(replace(coalesce(t, ''), E'\r', ''), '[\u0001-\u0009\u000B-\u001F\u007F\u200B\u200E\u200F\u061C\uFEFF\u202A-\u202E\u2066-\u2069]', '', 'g'))
$$;

-- ---------- Stempel: har noen endret bestillingen siden siden ble åpnet? ----------
-- Skjermen sender tilbake stempelet den viste. Er bestillingen endret i mellomtiden, må den ses over en gang til.
alter table hh.orders add column if not exists rev integer not null default 0;
create or replace function hh.orders_rev() returns trigger language plpgsql as $$
begin
  if (new.recipient_name, new.address, new.zip, new.city, new.embroidery, new.hamster_id) is distinct from (old.recipient_name, old.address, old.zip, old.city, old.embroidery, old.hamster_id) then
    -- Hele tusen når hamsteren eller ordene er nye, ellers én. Den som hekler, skal ikke stoppes av en ny adresse.
    new.rev := old.rev + case when (new.embroidery, new.hamster_id) is distinct from (old.embroidery, old.hamster_id) then 1000 else 1 end; end if;
  return new;
end $$;
drop trigger if exists orders_rev on hh.orders;
create trigger orders_rev before update on hh.orders for each row execute function hh.orders_rev();
create or replace function hh.check_rev(o hh.orders, p jsonb, p_del integer default 1) returns void language plpgsql as $$
begin
  if (p -> 'rev' ->> o.id::text)::int / p_del <> o.rev / p_del then perform hh.fail('endret', o.no || ' er endret etter at du åpnet siden. Se over en gang til.'); end if;
end $$;

-- Den gamle adressen skal kunne finnes igjen i loggen når noen har rettet feil. hh.tidy() tar den med resten.
create or replace function hh.old_address(o hh.orders) returns text language sql immutable as $$
  select case when o.address is null then '' else ' (før: ' || concat_ws(', ', o.recipient_name, o.address, concat_ws(' ', o.zip, o.city)) || ')' end
$$;

-- Det skal alltid være én eier og én hamster igjen, også når to trykker i samme øyeblikk.
create or replace function hh.keep_one() returns trigger language plpgsql as $$
begin
  perform pg_advisory_xact_lock(hashtext('hh.' || tg_table_name));
  if tg_table_name = 'staff' and not exists (select 1 from hh.staff where role = 'eier' and active) then perform hh.fail('siste', 'Det må alltid være minst én eier.'); end if;
  if tg_table_name = 'hamsters' and not exists (select 1 from hh.hamsters where active) then perform hh.fail('siste', 'Det må være minst én hamster å velge i butikken.'); end if;
  return null;
end $$;
drop trigger if exists keep_one on hh.staff;
create trigger keep_one after update of role, active on hh.staff for each statement execute function hh.keep_one();
drop trigger if exists keep_one on hh.hamsters;
create trigger keep_one after update of active or delete on hh.hamsters for each statement execute function hh.keep_one();

-- ---------- Meldinger ----------
-- Passer meldingen til det som gjelder nå?
create or replace function hh.message_fits(o hh.orders, p_kind text) returns boolean language sql immutable as $$
  select case when p_kind = 'avbestilt' then o.cancelled_at is not null
    when o.cancelled_at is not null or o.payment = 'venter' then false
    when p_kind like '%adresse' then o.address is null and o.address_token is not null
    when p_kind = 'sendt' then o.shipped_at is not null
    else true end
$$;
-- Meldinger som ligger klare, men ikke er sendt, skal alltid si det som gjelder nå. Er det ingen å sende dem til lenger, tas de bort.
create or replace function hh.refresh_messages(p_order uuid default null, p_kind text default null, p_brand text default null) returns void language sql as $$
  update hh.messages x set status = 'droppet'
  from hh.orders o, hh.templates m
  where x.status = 'klar' and x.order_id = o.id and m.kind = x.kind and m.brand = o.brand and hh.message_to(m, o) is null and (p_order is null or o.id = p_order);
  update hh.messages x set recipient = hh.message_to(m, o), subject = hh.fill(m.subject, o), body = hh.message_text(m, o)
  from hh.orders o, hh.templates m
  where x.status = 'klar' and x.order_id = o.id and m.kind = x.kind and m.brand = o.brand and hh.message_to(m, o) is not null
    and (p_order is null or o.id = p_order) and (p_kind is null or m.kind = p_kind) and (p_brand is null or m.brand = p_brand)
$$;
-- Er meldingen tatt bort mens den ble sendt, skal ikke det stoppe de andre.
create or replace function hh.mail_done(p_id uuid, p_feil text) returns void language plpgsql as $$
declare m hh.messages;
begin
  update hh.messages set status = case when p_feil is null then 'sendt' else status end, sent_at = case when p_feil is null then now() end, auto = p_feil is null, error = left(p_feil, 300)
    where id = p_id returning * into m;
  if found and p_feil is null then perform hh.log(m.order_id, null, 'melding', 'E-post sendt til kjøperen'); end if;
end $$;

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
  t := replace(t, '{{sendes}}', case when o.due_date is not null then 'Den sendes senest ' || hh.norsk_dato(o.due_date) || '.'
    else 'Vi spør ' || split_part(navn, ' ', 1) || ' om adressen. Pakken sendes innen ' || o.ship_days || ' virkedager etter at vi har fått adressen.' end);
  t := replace(t, '{{sporing}}', spor);
  if position('{{adresselenke}}' in t) > 0 then t := replace(t, '{{adresselenke}}', hh.page_url(o.brand, 'adresse', coalesce(o.address_token, ''))); end if;
  if position('{{bestillingslenke}}' in t) > 0 then t := replace(t, '{{bestillingslenke}}', hh.page_url(o.brand, 'bestilling', o.buyer_token)); end if;
  return btrim(regexp_replace(t, E'\n{3,}', E'\n\n', 'g'));
end $$;
-- Også mottakeren skal få vite at det bare er en prøve.
create or replace function hh.message_text(m hh.templates, o hh.orders) returns text language sql stable as $$
  select case when not o.is_test then '' when m.channel = 'epost' then E'Dette er en prøvebestilling. Ingen penger er trukket, og ingen hamster blir sendt.\n\n' else 'Prøve: ' end || hh.fill(m.body, o)
$$;
-- Kortere SMS-er (én SMS hver på heklahamster.no), og det som sto litt stivt i e-postene. Det eieren har skrevet om selv, røres ikke.
with ny (kind, brand, subject, body) as (values
  ('bekreftelse', 'varm', 'Takk for bestillingen ({{ordre}})', E'Hei!\n\nTakk for at du tenker på {{mottaker}}.\n\n{{hamster}} hekles for hånd. {{ord}}\n\n{{sendes}}\n\nPris: {{sum}}, alt er med.\n\nHer kan du følge med, og rette opp hvis noe ble feil:\n{{bestillingslenke}}\n\nHilsen oss i Heklahamster'),
  ('bekreftelse', 'frekk', 'Saken er i gang ({{ordre}})', E'Hei!\n\n{{mottaker}} vet ingenting ennå.\n\n{{hamster}} hekles for hånd. {{ord}}\n\n{{sendes}}\n\nPris: {{sum}}, alt er med.\n\nAngrer du på ordene, kan du endre dem helt til de er brodert:\n{{bestillingslenke}}\n\nHilsen Heklahamster'),
  ('spor_adresse', 'varm', '', 'Hei {{fornavn}}! Noen tenker på deg og vil sende deg en liten pakke. Hvor skal den? {{adresselenke}}'),
  ('spor_adresse', 'frekk', '', 'Hei {{fornavn}}! Noen vil sende deg en pakke. Vi sier ikke hvem. Hvor skal den? {{adresselenke}}'),
  ('purring_adresse', 'varm', '', 'Hei igjen, {{fornavn}}! Noen vil fortsatt sende deg en liten pakke. Hvor skal den? {{adresselenke}}'),
  ('purring_adresse', 'frekk', '', 'Hei igjen, {{fornavn}}! Vi sier fortsatt ikke hvem pakken er fra. Hvor skal den? {{adresselenke}}'))
update hh.templates t set orig_subject = ny.subject, orig_body = ny.body,
    subject = case when t.subject = t.orig_subject then ny.subject else t.subject end, body = case when t.body = t.orig_body then ny.body else t.body end
  from ny where t.kind = ny.kind and t.brand = ny.brand;
update hh.settings set value = '["Tenker på deg", "Glad i deg", "Takk for deg", "God bedring", "Klem fra meg", "Heia deg"]'
  where key = 'forslag_varm' and value = '["Glad i deg", "Du er savnet", "Takk for deg", "God bedring", "Heia deg", "Klem fra meg"]';
update hh.settings set value = '["Din lille idiot", "Hvorfor?", "Du vet hva du gjorde", "Unnskyld", "Gratulerer, tror jeg", "Dette er din feil", "Det var ikke meg", "Du skylder meg"]'
  where key = 'forslag_frekk' and value = '["Din lille idiot", "Hvorfor?", "Du vet hva du gjorde", "Unnskyld", "Gratulerer, antar vi", "Dette er din feil", "Det var ikke meg"]';

-- ---------- Hylla ----------
-- En hamster som er heklet, finnes selv om bestillingen forsvinner. Da legges den på hylla, med ordene hvis de alt er brodert.
alter table hh.made add column if not exists words text not null default '';            -- det som alt står på magen
alter table hh.made add column if not exists from_order uuid references hh.orders(id) on delete set null;   -- bestillingen den ble laget til, eller sist hørte til

create or replace function hh.made_json(m hh.made) returns jsonb language sql stable as $$
  select jsonb_build_object('id', m.id, 'nr', m.no, 'hamster', m.hamster_id, 'hamsterNavn', (select name from hh.hamsters where id = m.hamster_id),
    'navn', m.name, 'ord', m.words, 'lagetAv', m.maker, 'notat', m.note, 'bildePath', m.image_path, 'bilde', case when m.image_path is not null then '/bilder/' || m.image_path end,
    'publisert', m.published, 'ordre', (select jsonb_build_object('id', o.id, 'nr', o.no, 'steg', hh.stage(o)) from hh.orders o where o.id = m.order_id), 'laget', m.created_at, 'lagtInnAv', m.created_by)
$$;
-- Tar hamsteren fra bestillingen. Svarer med nummeret på hylla, eller ingenting hvis den ikke var heklet.
create or replace function hh.shelve(o hh.orders, p_staff uuid) returns integer language plpgsql as $$
declare n integer;
begin
  update hh.made set order_id = null, from_order = o.id, words = case when o.stitched_at is not null then o.embroidery else words end where order_id = o.id returning no into n;
  if n is null and o.made_at is not null then
    insert into hh.made (hamster_id, words, from_order, note) values (o.hamster_id, case when o.stitched_at is not null then o.embroidery else '' end, o.id, 'Heklet til ' || o.no) returning no into n;
  end if;
  update hh.orders set made_at = null, stitched_at = null, packed_at = null where id = o.id;
  if n is not null then perform hh.log(o.id, p_staff, 'hylla', 'Hamsteren ligger på hylla som nr. ' || n); end if;
  return n;
end $$;
-- «Angre»: ligger den der fortsatt, og passer den, får bestillingen den tilbake.
create or replace function hh.unshelve(p_order uuid, p_staff uuid) returns void language plpgsql as $$
declare o hh.orders; m hh.made;
begin
  select * into o from hh.orders where id = p_order for update;
  if o.made_at is not null then return; end if;
  select * into m from hh.made where from_order = o.id and order_id is null and hamster_id = o.hamster_id and words in ('', o.embroidery) order by no desc limit 1 for update;
  if not found then return; end if;
  update hh.made set order_id = o.id where id = m.id;
  update hh.orders set made_at = now(), stitched_at = case when m.words <> '' then now() end where id = o.id;
  perform hh.log(o.id, p_staff, 'hylla', 'Fikk tilbake hamster nr. ' || m.no || ' fra hylla');
end $$;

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
        update hh.orders set made_at = null, stitched_at = null where id = o.id;      -- uten hamster er den verken heklet eller brodert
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
        update hh.orders set made_at = coalesce(made_at, now()), stitched_at = case when m.words <> '' then now() else stitched_at end where id = o.id;
        perform hh.log(o.id, p_staff, 'hylla', case when ny then 'Bildet av den er tatt. Den er nr. ' || m.no else 'Fikk hamster nr. ' || m.no || ' fra hylla' end);
      end if;
    end if; end if;
  update hh.made set hamster_id = m.hamster_id, name = m.name, words = m.words, maker = m.maker, note = m.note, image_path = m.image_path, published = m.published, order_id = m.order_id, from_order = m.from_order
    where id = m.id returning * into m;
  return hh.made_json(m);
end $$;

-- ---------- Mottakeren ----------
-- Mottakeren kan rette adressen sin til pakken er lukket. Siden får aldri vite hva som er skrevet fra før:
-- lenken kan ligge hos den som bestilte også.
create or replace function hh.address_request(p_token text) returns jsonb language sql stable as $$
  select jsonb_build_object('fornavn', split_part(recipient_name, ' ', 1), 'ferdig', address is not null,
    'kanEndre', shipped_at is null and (packed_at is null or address is null), 'prove', is_test)      -- pakket i påvente av adressen: da må den kunne skrives
  from hh.orders where address_token = p_token and cancelled_at is null
$$;

create or replace function hh.save_address(p_token text, p jsonb) returns boolean language plpgsql as $$
declare o hh.orders; v_adr text := hh.line(p ->> 'adresse'); v_zip text := hh.line(p ->> 'postnr'); v_city text := hh.line(p ->> 'sted');
begin
  select * into o from hh.orders where address_token = p_token and cancelled_at is null for update;
  if not found then perform hh.fail('lenke', 'Denne lenken virker ikke lenger.'); end if;
  if v_adr = '' or char_length(v_adr) > 120 then perform hh.fail('mangler', 'Skriv gateadressen.', 'adresse'); end if;
  if v_zip !~ '^\d{4}$' then perform hh.fail('mangler', 'Fire sifre.', 'postnr'); end if;
  if v_city = '' or char_length(v_city) > 60 then perform hh.fail('mangler', 'Skriv poststedet.', 'sted'); end if;
  -- Samme svar enten adressen er riktig eller gal. Ellers kunne den som bestilte, prøvd seg frem til hvor mottakeren bor.
  if o.shipped_at is not null or (o.packed_at is not null and o.address is not null) then perform hh.fail('for_sent', 'Pakken er allerede klar, så adressen kan ikke endres her.'); end if;
  if o.address = v_adr and o.zip = v_zip and o.city = v_city then return true; end if;      -- trykket to ganger
  update hh.orders set address = v_adr, zip = v_zip, city = v_city, address_at = coalesce(address_at, now()),
    due_date = coalesce(due_date, hh.add_workdays(hh.today(), ship_days)), printed_at = null where id = o.id;
  update hh.messages set status = 'droppet' where order_id = o.id and kind in ('spor_adresse', 'purring_adresse') and status = 'klar';
  perform hh.refresh_messages(o.id);
  perform hh.log(o.id, null, 'adresse', case when o.address is null then 'Mottakeren har skrevet adressen sin' else 'Mottakeren har rettet adressen sin' || hh.old_address(o) end);
  return true;
end $$;

-- ---------- Kjøperen ----------
-- Kjøperen får aldri se en adresse mottakeren er spurt om. Ellers kunne man bestille en hamster for å finne ut hvor noen bor.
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
    'brodering', o.embroidery, 'mottaker', case when borte then '' else o.recipient_name end, 'slettet', coalesce(borte, false),
    'adresse', case when egen then o.address end, 'postnr', case when egen then o.zip end, 'sted', case when egen then o.city end, 'venterAdresse', o.address is null,
    'adresseNokkel', case when o.address is null then o.address_token end,
    'frist', o.due_date, 'sum', o.price_total, 'sporing', o.tracking,
    'hilsen', case when g.hidden_at is not null or g.kind = 'tekst' and g.body = '' then '' else g.kind end,      -- bare hva slags den er, aldri hva som står der
    -- En tom mage kan få ord så lenge ordene ikke koster ekstra.
    'kanEndreOrd', not laast and o.stitched_at is null and (o.embroidery <> '' or coalesce((hh.setting('priser') ->> 'brodering')::int, 0) = 0),
    'kanEndreAdresse', not laast or (o.address is null and o.cancelled_at is null and o.shipped_at is null),
    'kanAvbestille', not laast and o.stitched_at is null);
end $$;

create or replace function hh.buyer_change(p_token text, p jsonb) returns jsonb language plpgsql as $$
declare o hh.orders; v jsonb; t text;
begin
  select * into o from hh.orders where buyer_token = p_token for update;
  if not found then perform hh.fail('lenke', 'Denne lenken virker ikke.'); end if;
  v := hh.buyer_view(p_token);
  if p ? 'brodering' then
    if not (v ->> 'kanEndreOrd')::boolean then perform hh.fail('for_sent', 'Ordene er allerede brodert, så de kan ikke endres.', 'brodering'); end if;
    t := hh.line(p ->> 'brodering');
    if t = '' then perform hh.fail('mangler', 'Skriv minst ett tegn.', 'brodering'); end if;
    if char_length(t) > 80 then perform hh.fail('for_langt', 'Det er for mange tegn på magen.', 'brodering'); end if;
    if t <> o.embroidery then
      update hh.orders set embroidery = t, checked_at = null, printed_at = null where id = o.id;      -- nye ord må sjekkes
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

-- Mistet kunden svaret, og rettet noe før neste forsøk? Kom den første bestillingen frem, er det den som gjelder. Ellers blir det to hamstere.
create or replace function hh.place_order(p jsonb) returns jsonb language plpgsql as $$
declare f uuid; o hh.orders; r jsonb;
begin
  for f in select x::uuid from jsonb_array_elements_text(case when jsonb_typeof(p -> 'forrigeRef') = 'array' then p -> 'forrigeRef' else '[]' end) x order by x limit 5 loop
    perform pg_advisory_xact_lock(hashtextextended(f::text, 0));      -- den kan være på vei inn akkurat nå
    select * into o from hh.orders where client_ref = f and cancelled_at is null for update;
    if found then
      if o.checked_at is not null or o.made_at is not null or o.payment in ('betalt', 'refundert') then return hh.receipt(o) || '{"forste": true}'; end if;      -- noen er i gang med den
      -- Ingen har sett på den ennå: den rettede tar plassen.
      update hh.orders set cancelled_at = now() where id = o.id returning * into o;
      update hh.uploads set order_id = null where order_id = o.id; update hh.greetings set media_path = null where order_id = o.id;      -- filen kan brukes i den nye
      update hh.messages set status = 'droppet' where order_id = o.id and status = 'klar';
      r := hh.create_order(p);
      update hh.orders set cancel_reason = 'Erstattet av ' || (r ->> 'nr') where id = o.id;
      perform hh.log(o.id, null, 'avbestilt', 'Kjøperen rettet noe og sendte på nytt. ' || (r ->> 'nr') || ' gjelder');
      if exists (select 1 from hh.messages where order_id = o.id and kind = 'bekreftelse' and status = 'sendt') then perform hh.queue_message(o, 'avbestilt'); end if;
      return r;
    end if;
  end loop;
  return hh.create_order(p);
end $$;

-- ---------- Verkstedet ----------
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
    || case when p_skjul then '{}'::jsonb else jsonb_build_object('mottaker', o.recipient_name, 'sted', o.city, 'epost', o.buyer_email,
      'sum', o.price_total, 'betaling', o.payment, 'sporing', o.tracking,
      -- når mottakeren sist ble spurt om adressen, og om en slik melding ligger klar
      'adresseSpurt', (select max(m.sent_at) from hh.messages m where m.order_id = o.id and m.kind in ('spor_adresse', 'purring_adresse') and m.status = 'sendt'),
      'adresseMeldingKlar', exists (select 1 from hh.messages m where m.order_id = o.id and m.kind in ('spor_adresse', 'purring_adresse') and m.status = 'klar')) end
  from hh.greetings g where g.order_id = o.id
$$;

-- «test 107» er det samme som «TEST-107», både i søket og når nummeret skrives i skanneren.
create or replace function hh.order_no(t text) returns text language sql immutable as $$ select regexp_replace(t, '^\s*(hh|test)[\s_-]*(\d+)\s*$', '\1-\2', 'i') $$;
create or replace function hh.a_ordrer(p jsonb) returns jsonb language sql stable as $$
  with inn as (select coalesce(p ->> 'filter', 'aktive') f, hh.order_no(hh.line(p ->> 'sok')) q, greatest(coalesce((p ->> 'fra')::int, 0), 0) fra,
      least(greatest(coalesce((p ->> 'antall')::int, 50), 1), 200) antall),
    treff as (select o from hh.orders o, inn where hh.order_match(o, inn.f, inn.q))
  select jsonb_build_object('antall', (select count(*) from treff),
    'ordrer', coalesce((select jsonb_agg(hh.order_brief(x.o)) from (select o from treff order by (o).created_at desc offset (select fra from inn) limit (select antall from inn)) x), '[]'))
$$;
-- Det som er på gang. En hamster som var laget da bestillingen ble stoppet, kan ligge ferdig pakket i bunken med adresse på. Derfor nevnes den i to dager.
create or replace function hh.a_idag(p_rolle text) returns jsonb language plpgsql stable as $$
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
    'stoppet', coalesce((select jsonb_agg(jsonb_build_object('nr', o.no, 'hylle', m.no) order by o.cancelled_at desc) from hh.orders o join hh.made m on m.from_order = o.id and m.order_id is null where o.cancelled_at > now() - interval '2 days'), '[]'),
    'butikk', hh.shop_state(),
    'sendtUka', (select count(*) from hh.orders where shipped_at >= date_trunc('week', now() at time zone 'Europe/Oslo') at time zone 'Europe/Oslo'),
    'nyeUka', (select count(*) from hh.orders where cancelled_at is null and created_at >= date_trunc('week', now() at time zone 'Europe/Oslo') at time zone 'Europe/Oslo'));
end $$;

-- Ett steg ferdig (eller angret) for én eller mange bestillinger.
create or replace function hh.a_steg(p_staff uuid, p jsonb, p_rolle text) returns jsonb language plpgsql as $$
declare v_id text; o hh.orders; s text := p ->> 'steg'; angre boolean := coalesce((p ->> 'angre')::boolean, false); t timestamptz; ut jsonb := '[]'; varslet jsonb := '[]';
  navn text; v_spor text; ny_spor boolean; gjort boolean; samme jsonb := '[]'; annen text;
begin
  if s is null or s not in ('sjekk', 'hekle', 'brodere', 'pakke', 'sende') then perform hh.fail('ugyldig', 'Ukjent steg.'); end if;
  if p_rolle = 'hekler' and s not in ('hekle', 'brodere') then perform hh.fail('ingen_tilgang', 'Det steget gjør noen andre.'); end if;
  navn := (jsonb_build_object('sjekk', 'Ordene er sjekket', 'hekle', 'Ferdig heklet', 'brodere', 'Ferdig brodert', 'pakke', 'Pakket', 'sende', 'Sendt')) ->> s;
  t := case when angre then null else now() end;
  -- Alltid i samme rekkefølge, så to som velger de samme bestillingene ikke låser hverandre ute.
  for v_id in select x from jsonb_array_elements_text(p -> 'ids') x order by x loop
    select * into o from hh.orders where id::text = v_id for update;
    if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
    if o.cancelled_at is not null then perform hh.fail('avbestilt', o.no || ' er avbestilt.'); end if;
    if o.payment = 'venter' then perform hh.fail('ikke_betalt', o.no || ' er ikke betalt ennå.'); end if;
    if o.shipped_at is not null and s <> 'sende' then perform hh.fail('sendt', o.no || ' er allerede sendt.'); end if;
    gjort := (case s when 'sjekk' then o.checked_at when 'hekle' then o.made_at when 'brodere' then o.stitched_at when 'pakke' then o.packed_at else o.shipped_at end) is not null;
    -- Sporingsnummeret: ett for alle, eller ett for hver i «sporinger». Et tomt felt tar bort det gamle nummeret, men ikke hvis en annen alt har sendt den.
    v_spor := nullif(upper(regexp_replace(coalesce(p -> 'sporinger' ->> o.id::text, p ->> 'sporing', ''), '[^A-Za-z0-9]', '', 'g')), '');
    ny_spor := s = 'sende' and not angre and (p ? 'sporing' or coalesce(p -> 'sporinger', '{}') ? o.id::text) and v_spor is distinct from o.tracking and (v_spor is not null or not gjort);
    if angre then      -- bare det siste som ble gjort kan angres. Ellers kan noe hoppes over når den kommer tilbake.
      if s <> 'sende' and (o.packed_at is not null and s <> 'pakke' or s = 'hekle' and o.stitched_at is not null) then
        perform hh.fail('rekkefolge', o.no || ' er ' || case when o.packed_at is not null then 'pakket' else 'brodert' end || '. Angre det først.'); end if;
    elsif not gjort then
      perform hh.check_rev(o, p, case when s in ('pakke', 'sende') then 1 else 1000 end);
      if s in ('brodere', 'pakke', 'sende') and o.checked_at is null then
        perform hh.fail('rekkefolge', o.no || case when o.embroidery <> '' then ': ordene må sjekkes først. De kan være endret.' else ' er ikke sjekket ennå.' end); end if;
      if s in ('pakke', 'sende') and o.printed_at is null and exists (select 1 from hh.events where order_id = o.id and kind = 'utskrift') then
        perform hh.fail('rekkefolge', o.no || ' er endret etter at lappene ble skrevet ut. Kast dem, og skriv ut nye.'); end if;
      if s in ('pakke', 'sende') and o.hold is not null then perform hh.fail('vent', o.no || ' står på vent: ' || o.hold); end if;
      if s = 'pakke' and (o.made_at is null or (o.embroidery <> '' and o.stitched_at is null)) then
        perform hh.fail('rekkefolge', o.no || ' er ikke ferdig ' || case when o.made_at is null then 'heklet' else 'brodert' end || ' ennå.'); end if;
      if s = 'sende' then
        if o.address is null then perform hh.fail('mangler_adresse', o.no || ' mangler adresse.'); end if;
        if o.packed_at is null then perform hh.fail('rekkefolge', o.no || ' er ikke pakket ennå.'); end if;
        if (select reported_at is not null and hidden_at is null from hh.greetings where order_id = o.id) then perform hh.fail('meldt', o.no || ' har en hilsen som er meldt. Se på den først.'); end if;
      end if;
    end if;
    if gjort = angre then      -- to trykk på samme knapp gir ett steg
      update hh.orders set
        checked_at = case when s = 'sjekk' then t else checked_at end,
        made_at = case when s = 'hekle' then t else made_at end,
        stitched_at = case when s = 'brodere' then t else stitched_at end,
        packed_at = case when s = 'pakke' then t else packed_at end,
        shipped_at = case when s = 'sende' then t else shipped_at end,
        tracking = case when ny_spor then v_spor else tracking end
        where id = o.id returning * into o;
      if angre and s = 'hekle' then update hh.made set order_id = null, from_order = o.id where order_id = o.id; end if;
      perform hh.log(o.id, p_staff, 'steg', case when angre then 'Angret: ' || lower(navn) else navn || case when s = 'sende' and o.tracking is not null then ' (' || o.tracking || ')' else '' end end);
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

create or replace function hh.a_ordre_endre(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare o hh.orders; gml hh.orders; t text; endret text[] := '{}'; ny_adresse boolean;
begin
  select * into o from hh.orders where id::text = p ->> 'id' for update;
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
  if o.cancelled_at is not null then perform hh.fail('avbestilt', 'Bestillingen er avbestilt.'); end if;
  if o.shipped_at is not null and p ?| array['mottaker', 'mobil', 'adresse', 'brodering', 'hamster', 'frist', 'vent'] then perform hh.fail('sendt', o.no || ' er allerede sendt, så dette kan ikke endres.'); end if;
  if p ?| array['mottaker', 'adresse', 'brodering', 'hamster'] then perform hh.check_rev(o, p); end if;
  gml := o;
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
  update hh.orders set recipient_name = o.recipient_name, recipient_phone = o.recipient_phone, buyer_email = o.buyer_email, address = o.address, zip = o.zip, city = o.city,
    address_at = o.address_at, due_date = o.due_date, embroidery = o.embroidery, made_at = o.made_at, stitched_at = o.stitched_at, packed_at = o.packed_at, printed_at = o.printed_at, hamster_id = o.hamster_id,
    tracking = o.tracking, assigned_to = o.assigned_to, hold = o.hold where id = o.id;
  if cardinality(endret) > 0 then perform hh.log(o.id, p_staff, 'endret', 'Endret ' || array_to_string(endret, ', ') || case when ny_adresse then hh.old_address(gml) else '' end); end if;
  if o.hamster_id <> gml.hamster_id then perform hh.unshelve(o.id, p_staff); end if;      -- byttet tilbake: den første ligger der kanskje fortsatt
  perform hh.refresh_messages(o.id);
  return hh.a_ordre(jsonb_build_object('id', o.id), 'eier');
end $$;

create or replace function hh.a_avbestill(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare o hh.orders; varslet boolean := false;
begin
  select * into o from hh.orders where id::text = p ->> 'id' for update;
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
  if coalesce((p ->> 'angre')::boolean, false) then
    if o.address = 'slettet' then perform hh.fail('slettet', 'Navn og adresse er slettet, så den kan ikke tas opp igjen.'); end if;
    if o.cancelled_at is not null then
      varslet := exists (select 1 from hh.messages where order_id = o.id and kind = 'avbestilt' and status = 'sendt');
      update hh.orders set cancelled_at = null, cancel_reason = null where id = o.id returning * into o;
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

-- Det som skal på papir. Her, og bare her, får verkstedet lenken i QR-koden.
-- Forhåndsvisning merker ingenting. «skrevetUt» sendes først når utskriften er gjort, og gjelder bare hvis lappene viser det som gjelder nå.
create or replace function hh.a_lapper(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare r jsonb; o hh.orders; endret text[] := '{}';
begin
  if coalesce((p ->> 'skrevetUt')::boolean, false) then
    for o in select * from hh.orders where id in (select x::uuid from jsonb_array_elements_text(p -> 'ids') x) order by id for update loop
      if (p -> 'rev' ->> o.id::text)::int <> o.rev then endret := endret || o.no; continue; end if;      -- de andre er like gode
      update hh.orders set printed_at = now() where id = o.id; perform hh.log(o.id, p_staff, 'utskrift', 'Skrevet ut');
    end loop;
    if cardinality(endret) = jsonb_array_length(p -> 'ids') then perform hh.fail('endret', array_to_string(endret, ', ') || ' ble endret mens du skrev ut. Kast lappene, og skriv dem ut på nytt.'); end if;
  end if;
  select coalesce(jsonb_agg(hh.order_brief(x) || jsonb_build_object('adresse', x.address, 'postnr', x.zip, 'mobil', x.recipient_phone, 'hilsenLenke', hh.page_url(x.brand, 'hilsen', g.token)) order by x.due_date nulls last, x.created_at), '[]')
    into r from hh.orders x join hh.greetings g on g.order_id = x.id where x.id in (select i::uuid from jsonb_array_elements_text(p -> 'ids') i);
  return jsonb_build_object('lapper', r, 'endret', to_jsonb(endret));
end $$;

create or replace function hh.a_meldinger(p jsonb) returns jsonb language sql stable as $$
  select jsonb_build_object('meldinger', coalesce(case when p ->> 'status' = 'klar'
    then (select jsonb_agg(hh.message_json(m) order by m.created_at) from hh.messages m where m.status = 'klar')      -- alle, og de som har ventet lengst først
    else (select jsonb_agg(hh.message_json(m) order by m.created_at desc) from (select * from hh.messages where p ->> 'status' is null or status = p ->> 'status' order by created_at desc limit 200) m) end, '[]'))
$$;
create or replace function hh.a_melding(p_staff uuid, p jsonb) returns jsonb language plpgsql as $$
declare m hh.messages; o hh.orders;
begin
  if p ->> 'status' is null or p ->> 'status' not in ('klar', 'sendt', 'droppet') then perform hh.fail('ugyldig', 'Ukjent status.'); end if;
  select x.* into o from hh.orders x join hh.messages y on y.order_id = x.id where y.id = (p ->> 'id')::uuid for update of x;
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den meldingen.'); end if;
  if p ->> 'status' = 'klar' and not hh.message_fits(o, (select kind from hh.messages where id = (p ->> 'id')::uuid)) then perform hh.fail('ugyldig', 'Den meldingen passer ikke lenger.'); end if;
  update hh.messages set status = p ->> 'status', sent_at = case when p ->> 'status' = 'sendt' then now() end, sent_by = p_staff, error = null where id = (p ->> 'id')::uuid returning * into m;
  if m.status = 'sendt' then perform hh.log(m.order_id, p_staff, 'melding', case m.channel when 'sms' then 'SMS sendt til mottakeren' else 'E-post sendt til kjøperen' end); end if;
  if m.status = 'klar' then perform hh.refresh_messages(o.id); select * into m from hh.messages where id = m.id; end if;
  return hh.message_json(m);
end $$;
-- Ligger den klar fra før, er det den som gjelder. To som trykker samtidig, skal ikke gi to like meldinger.
create or replace function hh.a_melding_ny(p jsonb) returns jsonb language plpgsql as $$
declare o hh.orders; v uuid;
begin
  select * into o from hh.orders where id = (p ->> 'id')::uuid for update;
  if not found then perform hh.fail('finnes_ikke', 'Vi fant ikke den bestillingen.'); end if;
  if not hh.message_fits(o, p ->> 'type') then perform hh.fail('ugyldig', 'Den meldingen passer ikke lenger.'); end if;
  select id into v from hh.messages where order_id = o.id and kind = p ->> 'type' and status = 'klar' limit 1;
  if v is null then v := hh.queue_message(o, p ->> 'type'); else perform hh.refresh_messages(o.id); end if;
  if v is null then perform hh.fail('ugyldig', 'Vi har ingen å sende den meldingen til.'); end if;
  return (select hh.message_json(x) from hh.messages x where x.id = v);
end $$;
create or replace function hh.a_mal_lagre(p jsonb) returns void language plpgsql as $$
begin
  if hh.lines(p ->> 'tekst') = '' then perform hh.fail('mangler', 'Meldingen kan ikke være tom.', 'tekst'); end if;
  -- Et felt med feil i klammene ville gått rett ut til kundene.
  if regexp_replace(concat(p ->> 'emne', ' ', p ->> 'tekst'), '\{\{(mottaker|fornavn|ordre|hamster|ord|sum|sendes|sporing|adresselenke|bestillingslenke)\}\}', '', 'g') ~ '[{}]' then
    perform hh.fail('ugyldig', 'Et av feltene med klammer er ikke skrevet riktig. Ta det bort, og sett det inn på nytt.', 'tekst'); end if;
  update hh.templates set subject = left(hh.line(p ->> 'emne'), 150), body = left(hh.lines(p ->> 'tekst'), 3000) where kind = p ->> 'type' and brand = p ->> 'side';
  perform hh.refresh_messages(null, p ->> 'type', p ->> 'side');
end $$;

-- ---------- Rydding ----------
-- Fristen for navn og adresse gjelder alt som kan knyttes til en person: også e-posten, ordene, notatene og loggen over rettelser.
-- Ordrenummer, dato, beløp og steg blir stående, for regnskapet og tallene.
-- Svarer med filene som skal slettes. Kom vi ikke til filene en natt, står de på listen neste natt også.
create or replace function hh.tidy() returns jsonb language plpgsql as $$
declare filer text[]; d int; h int; mer text[]; los text[];
begin
  with bort as (delete from hh.uploads where order_id is null and created_at < now() - interval '1 day' returning path) select array_agg(path) into filer from bort;
  delete from hh.hits where win < now() - interval '2 days';
  delete from hh.signup_ok where until < now();
  delete from hh.invites where expires_at < now() - interval '30 days';
  delete from hh.sessions where expires_at < now();
  d := (hh.setting('lagring') ->> 'adresseDager')::int; h := (hh.setting('lagring') ->> 'hilsenDager')::int;
  if d is not null then
    update hh.orders set recipient_name = 'Slettet', recipient_phone = null, address = 'slettet', zip = null, city = null, address_token = null, buyer_email = 'slettet', cancel_reason = null, hold = null
      where address is distinct from 'slettet' and coalesce(shipped_at, cancelled_at) < now() - make_interval(days => d);
    delete from hh.messages m using hh.orders o where m.order_id = o.id and o.address = 'slettet';
    delete from hh.events e using hh.orders o where e.order_id = o.id and o.address = 'slettet' and e.kind in ('endret', 'notat', 'vent', 'adresse');
    update hh.events e set text = 'Avbestilt' from hh.orders o where e.order_id = o.id and o.address = 'slettet' and e.kind = 'avbestilt' and e.text like 'Avbestilt: %';
  end if;
  if h is not null then
    update hh.orders set embroidery = '' where embroidery <> '' and coalesce(shipped_at, cancelled_at) < now() - make_interval(days => h);      -- ordene står på hilsensiden, og følger den
    with g as (select g.order_id, g.media_path from hh.greetings g join hh.orders o on o.id = g.order_id
        where (g.body <> '' or g.media_path is not null or g.sender_name <> '' or g.report_reason is not null) and coalesce(o.shipped_at, o.cancelled_at) < now() - make_interval(days => h)),
      bort as (update hh.greetings x set body = '', sender_name = '', reveal_sender = false, media_path = null, report_reason = null, hidden_at = coalesce(x.hidden_at, now()) from g where x.order_id = g.order_id returning g.media_path)
      select array_agg(media_path) filter (where media_path is not null) into mer from bort;
  end if;
  select array_agg(s.name) into los from storage.objects s where s.bucket_id = 'hilsener' and s.created_at < now() - interval '1 day'
    and not exists (select 1 from hh.greetings g where g.media_path = s.name) and not exists (select 1 from hh.uploads u where u.path = s.name and u.order_id is null);
  return jsonb_build_object('slettFiler', coalesce((select jsonb_agg(distinct f) from unnest(coalesce(filer, '{}') || coalesce(mer, '{}') || coalesce(los, '{}')) f), '[]'));
end $$;

-- ---------- Den ene inngangen ----------
create or replace function hh.admin(p_staff uuid, p_handling text, p jsonb) returns jsonb language plpgsql as $$
declare rolle text; filer jsonb; g hh.greetings; r jsonb;
begin
  select s.role into rolle from hh.staff s where s.user_id = p_staff and s.active;
  if not found then perform hh.fail('ingen_tilgang', 'Du har ikke tilgang lenger.'); end if;
  if rolle = 'hekler' and p_handling not in ('idag', 'ordre', 'steg', 'notat', 'laget', 'laget_lagre', 'laget_slett', 'finn', 'hamstere') then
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
      perform hh.log(g.order_id, p_staff, 'hilsen', 'Åpnet den meldte hilsenen');
      return jsonb_build_object('type', g.kind, 'tekst', g.body, 'mediePath', g.media_path, 'medieType', g.media_type, 'avsender', g.sender_name, 'grunn', g.report_reason);
    when 'hilsen_skjul' then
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
