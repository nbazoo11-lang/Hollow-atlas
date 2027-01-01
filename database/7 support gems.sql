-- Hollow Atlas, step 7: lets support gems such as Discipline be traded and shared. Also holds everything from steps 3 to 6, so this one file is enough if any of those were never run.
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
    'lvl', lv, 'role', case when h ->> 'role' in ('tank', 'dps', 'support') then h ->> 'role' else '' end, 'xp', 0, 'auto', '', 'clears', 0, 'deaths', 0, 'kills', 0, 'gear', g, 'tree', tr, 'links', ln);
end $$;

/* ---------- who plays ---------- */
-- Totals are counted at most once a minute, however many people look.
create table if not exists atlas.census (one boolean primary key default true check (one), at timestamptz not null, players int not null, heroes int not null);
alter table atlas.census enable row level security;
-- Everyone who has a game, latest first, with their heroes. Shows only what the game shows anyway: player name, hero name, level, start, look and best tier.
create or replace function public.game_players(p_page int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); ru jsonb; c atlas.census; o jsonb;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select * into c from atlas.census;
  if c.at is null or c.at < now() - interval '1 minute' then
    insert into atlas.census as x (one, at, players, heroes) select true, now(), count(*), coalesce(sum(case when jsonb_typeof(data -> 'heroes') = 'array' then jsonb_array_length(data -> 'heroes') else 0 end), 0) from public.saves
      on conflict (one) do update set at = excluded.at, players = excluded.players, heroes = excluded.heroes returning * into c;
  end if;
  select j into ru from atlas.rules;
  select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'me', s.player = me, 'best', atlas.num(s.data -> 'best', 0, 100, 0), 'seen', case when s.updated_at > now() - interval '3 minutes' then 'now' when s.updated_at > now() - interval '1 day' then 'day' when s.updated_at > now() - interval '7 days' then 'week' else 'old' end,
    'heroes', (select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(nullif(trim(left(regexp_replace(h ->> 'name', '[^A-Za-z0-9 _''-]', '', 'g'), 16)), ''), 'Hero'), 'lvl', atlas.num(h -> 'lvl', 1, 100, 1),
      'cls', case when (ru -> 'cls') ? (h ->> 'cls') then h ->> 'cls' else '' end, 'look', case when (ru -> 'looks') ? (h ->> 'look') then h ->> 'look' else ru -> 'looks' ->> 0 end) order by n), '[]')
      from jsonb_array_elements(case when jsonb_typeof(s.data -> 'heroes') = 'array' then s.data -> 'heroes' else '[]' end) with ordinality e (h, n) where n <= 6)) order by s.updated_at desc, s.player), '[]') into o
    from (select * from public.saves order by updated_at desc, player limit 25 offset greatest(0, least(400, coalesce(p_page, 0))) * 24) s join public.players p on p.id = s.player;
  return jsonb_build_object('players', c.players, 'heroes', c.heroes, 'list', o,
    'now', (select count(*) from public.saves where updated_at > now() - interval '3 minutes'), 'day', (select count(*) from public.saves where updated_at > now() - interval '1 day'), 'week', (select count(*) from public.saves where updated_at > now() - interval '7 days'));
end $$;
create index if not exists saves_updated on public.saves (updated_at desc);
revoke execute on function public.game_players(int) from public, anon;
grant execute on function public.game_players(int) to authenticated;

update atlas.rules set j = jsonb_set(j, '{gems}', '["molten","lightning","glacial","fireball","frostbolt","arc","lightarrow","burnarrow","iceshot","discipline"]'::jsonb);

select 'Support gems are ready' as result;
