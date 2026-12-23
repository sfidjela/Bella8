-- Rettelser etter gjennomgangen 23. desember. Kjøres etter 01–05.

-- Mottakeren kan rette adressen sin til pakken er lukket. Siden får aldri vite hva som er skrevet fra før:
-- lenken kan ligge hos den som bestilte også.
create or replace function hh.address_request(p_token text) returns jsonb language sql stable as $$
  select jsonb_build_object('fornavn', split_part(recipient_name, ' ', 1), 'ferdig', address is not null,
    'kanEndre', packed_at is null and shipped_at is null, 'prove', is_test)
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
  if o.address = v_adr and o.zip = v_zip and o.city = v_city then return true; end if;      -- trykket to ganger
  if o.packed_at is not null or o.shipped_at is not null then perform hh.fail('for_sent', 'Pakken er allerede klar, så adressen kan ikke endres her.'); end if;
  update hh.orders set address = v_adr, zip = v_zip, city = v_city, address_at = coalesce(address_at, now()),
    due_date = coalesce(due_date, hh.add_workdays(hh.today(), ship_days)), printed_at = null where id = o.id;
  update hh.messages set status = 'droppet' where order_id = o.id and kind in ('spor_adresse', 'purring_adresse') and status = 'klar';
  perform hh.refresh_messages(o.id);
  perform hh.log(o.id, null, 'adresse', case when o.address is null then 'Mottakeren har skrevet adressen sin' else 'Mottakeren har rettet adressen sin' end);
  return true;
end $$;

-- Kjøperen får aldri se en adresse mottakeren er spurt om. Ellers kunne man bestille en hamster for å finne ut hvor noen bor.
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
    'kanAvbestille', not laast and o.stitched_at is null);
end $$;
