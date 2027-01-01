-- Hollow Atlas, step 3: repairs hero sharing and matches reward orbs to the new drop rates.
-- Paste all of this into Supabase > SQL Editor and press Run. Steps 1 and 2 must be in place. Running it again is harmless. No saves are touched.

-- A hero as other players may see and use them.
create or replace function atlas.clean_hero(h jsonb, ru jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare g jsonb := '{}'; ln jsonb := '[]'; row1 jsonb; x jsonb; k text; c jsonb; lv int := atlas.num(h -> 'lvl', 1, 100, 1)::int; tr jsonb;
begin
  if jsonb_typeof(h) is distinct from 'object' then return null; end if;
  if jsonb_typeof(h -> 'gear') = 'object' then
    for k, x in select * from jsonb_each(h -> 'gear') loop
      if k ~ '^[a-z]+[0-9]?$' and length(k) < 12 then c := atlas.clean_item(x, ru); if c is not null and c ->> 'slot' not in ('map', 'gem') then g := g || jsonb_build_object(k, c); end if; end if;
    end loop;
  end if;
  if jsonb_typeof(h -> 'links') = 'array' then
    for row1 in select * from jsonb_array_elements(h -> 'links') limit 6 loop
      if jsonb_typeof(row1) = 'array' then
        ln := ln || jsonb_build_array((select coalesce(jsonb_agg(coalesce(case when y ->> 'slot' = 'gem' then atlas.clean_item(y, ru) end, 'null'::jsonb)), '[]') from (select e.value y from jsonb_array_elements(row1) e limit 6) q));
      end if;
    end loop;
  end if;
  select coalesce(jsonb_agg(n), '[]') into tr from (select distinct on (e #>> '{}') e n from jsonb_array_elements(case when jsonb_typeof(h -> 'tree') = 'array' then h -> 'tree' else '[]' end) e where jsonb_typeof(e) = 'number' and (e #>> '{}') ~ '^[0-9]{1,5}$' limit (lv - 1 + atlas.num(h -> 'bonusPts', 0, 30, 0)::int)) q;
  return jsonb_build_object('name', coalesce(nullif(trim(left(regexp_replace(h ->> 'name', '[^A-Za-z0-9 _''-]', '', 'g'), 16)), ''), 'Hero'),
    'cls', case when (ru -> 'cls') ? (h ->> 'cls') then h ->> 'cls' else '' end, 'look', case when (ru -> 'looks') ? (h ->> 'look') then h ->> 'look' else ru -> 'looks' ->> 0 end,
    'lvl', lv, 'xp', 0, 'auto', '', 'clears', 0, 'deaths', 0, 'kills', 0, 'gear', g, 'tree', tr, 'links', ln);
end $$;

update atlas.rules set j = jsonb_set(j, '{orbs}', (j -> 'orbs') || '{"kindle":39.5,"shift":22.5,"graft":10.5,"heave":5,"crown":2,"tumult":2.2,"zenith":1,"sever":4.3,"hollow":13}'::jsonb);

select 'Hero sharing is repaired' as result;
