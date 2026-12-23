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
