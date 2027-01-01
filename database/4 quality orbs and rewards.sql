-- Hollow Atlas, step 4: lets players trade whetstones and armour scraps, and brings shared-hero rewards in line with the scarcer materials.
-- Paste all of this into Supabase > SQL Editor and press Run. Steps 1 and 2 must be in place. Running it again is harmless. No saves are touched.

-- A borrowed hero helped clear a map. The owner gets a parcel, rolled halfway between the map's tier and the hero's own best.
create or replace function public.hero_helped(p_shared bigint, p_tier int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); s public.shared_heroes; ru jsonb; t int; g jsonb; items jsonb := '[]'; orbs jsonb := '{}'; mats jsonb := '{}'; lv int; who text; k text; ok1 boolean;
  c_orb numeric := .4;    -- chance of an orb instead of an item
  c_map numeric := .06;   -- chance of a map on top
  c_day int := 40;        -- rewards a day for one owner
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select * into s from public.shared_heroes where id = p_shared for update;
  if s.id is null or s.player = me or p_tier is null or p_tier < 1 or p_tier > 100 then return jsonb_build_object('ok', false); end if;
  if p_tier > (select atlas.num(data -> 'best', 0, 100, 0) + 3 from public.saves where player = me) then return jsonb_build_object('ok', false); end if;
  insert into public.helps as x (borrower, owner) values (me, s.player) on conflict (borrower, owner) do update set at = now() where x.at < now() - interval '40 seconds' returning true into ok1;
  if ok1 is null then return jsonb_build_object('ok', false, 'why', 'soon'); end if;
  if s.day <> current_date then s.today := 0; end if;
  if s.today >= c_day then return jsonb_build_object('ok', false, 'why', 'full'); end if;
  select j into ru from atlas.rules; t := greatest(1, (s.top + p_tier) / 2); lv := round(1 + (t - 1) * .9);
  if random() < c_orb then k := atlas.wpick((select jsonb_agg(jsonb_build_array(key, value)) from jsonb_each(ru -> 'orbs'))); orbs := jsonb_build_object(k, 1); else items := jsonb_build_array(atlas.make_item(lv, ru)); end if;
  for k in select x from jsonb_array_elements_text(ru -> 'mats') x order by random() limit 2 loop mats := mats || jsonb_build_object(k, 1 + floor(random() * 2)::int); end loop;
  if random() < c_map then items := items || jsonb_build_array(jsonb_build_object('id', -nextval('atlas.ids'), 'slot', 'map', 'tier', t, 'area', floor(random() * 5)::int, 'lvl', lv, 'r', 0, 'aff', '[]'::jsonb, 'q', 0, 'roll', 1, 'ic', floor(random() * 30)::int, 'rn', '', 'tab', 'maps')); end if;
  select name into who from public.players where id = me;
  insert into public.mail (player, kind, info, goods) values (s.player, 'help', jsonb_build_object('by', who, 'hero', s.hero ->> 'name', 'tier', p_tier, 'loot', t), jsonb_build_object('items', items, 'orbs', orbs, 'mats', mats));
  update public.shared_heroes set today = s.today + 1, day = current_date, total = total + 1 where player = s.player;
  return jsonb_build_object('ok', true, 'loot', t);
end $$;

update atlas.rules set j = jsonb_set(j, '{orbs}', '{"kindle":39,"shift":21.5,"graft":10.5,"heave":5,"crown":2,"tumult":2.2,"zenith":1,"sever":4.3,"hollow":12,"whet":1,"scrap":1.5}'::jsonb);

select 'Quality orbs and rewards are ready' as result;
