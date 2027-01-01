-- Hollow Atlas, step 5: traded and shared skill gems keep their level and rarity. Also holds everything from step 4, so this one file is enough if step 4 was never run.
-- Paste all of this into Supabase > SQL Editor and press Run. Steps 1 and 2 must be in place. Running it again is harmless. No saves are touched.

-- Rebuilds an item from the fields the game knows. Gives null for anything the game could not have made.
create or replace function atlas.clean_item(i jsonb, ru jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare ty text; sl text := i ->> 'slot'; r int; lv int; o jsonb; a jsonb; f jsonb; w jsonb; af jsonb := '[]'; ks text[] := '{}'; pre int := 0; suf int := 0; half int;
begin
  if jsonb_typeof(i) is distinct from 'object' or sl is null then return null; end if;
  if sl = 'gem' then
    if not coalesce((ru -> 'gems') ? (i ->> 'gem'), false) then return null; end if;
    return jsonb_build_object('id', -nextval('atlas.ids'), 'slot', 'gem', 'gem', i ->> 'gem', 'tab', 'gems', 'lvl', round(atlas.num(i -> 'lvl', 1, 20, 1)), 'xp', round(atlas.num(i -> 'xp', 0, 1000000000, 0)), 'r', round(atlas.num(i -> 'r', 0, 3, 0)), 'aff', '[]'::jsonb, 'q', 0, 'roll', 1, 'ic', 0);
  end if;
  ty := case sl when 'weapon' then i ->> 'wt' when 'offhand' then i ->> 'ot' else sl end;
  if ty is null or (sl <> 'map' and (ru -> 'slot' ->> ty) is distinct from sl) then return null; end if;
  r := atlas.num(i -> 'r', 0, 2, 0)::int; lv := atlas.num(i -> 'lvl', 1, 92, 1)::int;
  o := jsonb_build_object('id', -nextval('atlas.ids'), 'slot', sl, 'lvl', lv, 'r', r, 'q', round(atlas.num(i -> 'q', 0, 20, 0)), 'roll', round(atlas.num(i -> 'roll', .88, 1.12, 1), 2), 'ic', round(atlas.num(i -> 'ic', 0, 29, 0)), 'rn', '');
  if r = 2 and (i ->> 'rn') ~ '^[A-Za-z]{2,24}$' then o := o || jsonb_build_object('rn', i ->> 'rn'); end if;
  if sl = 'weapon' then o := o || jsonb_build_object('wt', ty); elsif sl = 'offhand' then o := o || jsonb_build_object('ot', ty); end if;
  if i ? 'at' then if (i ->> 'at') not in ('s', 'd', 'i', 'sd', 'si', 'di') then return null; end if; o := o || jsonb_build_object('at', i ->> 'at'); end if;
  if sl = 'map' then o := o || jsonb_build_object('tier', round(atlas.num(i -> 'tier', 1, 100, 1)), 'area', round(atlas.num(i -> 'area', 0, 4, 0)), 'tab', 'maps', 'roll', 1, 'q', 0); else o := o || jsonb_build_object('tab', 1); end if;
  half := case r when 0 then 0 when 1 then 1 else case when sl = 'map' then 4 else 3 end end;
  if jsonb_typeof(i -> 'aff') is distinct from 'array' then return null; end if;
  for a in select * from jsonb_array_elements(i -> 'aff') loop
    f := ru -> 'affix' -> ty -> (a ->> 'k');
    if f is null or (a ->> 'k') = any (ks) then return null; end if;
    select x into w from jsonb_array_elements(f -> 2) x where x -> 0 = a -> 't';
    if w is null or jsonb_typeof(a -> 'v') is distinct from 'number' then return null; end if;
    if (w ->> 1)::int > lv or (a ->> 'v')::numeric > (w ->> 3)::numeric or (a ->> 'v')::numeric < least((w ->> 2)::numeric, 1) then return null; end if;
    ks := ks || (a ->> 'k'); if (f ->> 0)::numeric > 0 then pre := pre + 1; else suf := suf + 1; end if;
    af := af || jsonb_build_array(jsonb_build_object('k', a ->> 'k', 't', a -> 't', 'v', a -> 'v'));
  end loop;
  if pre > half or suf > half then return null; end if;
  return o || jsonb_build_object('aff', af);
end $$;

-- Tells the game what this server can do, so it never sends something that would be lost.
create or replace function public.game_features() returns jsonb language sql immutable set search_path = '' as $$ select '{"gems": 1}'::jsonb $$;
revoke execute on function public.game_features() from public, anon;
grant execute on function public.game_features() to authenticated;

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

select 'Gem levels and rarity are ready' as result;
