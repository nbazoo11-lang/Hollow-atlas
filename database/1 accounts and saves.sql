-- Hollow Atlas, step 1: players and their saves.
-- Paste all of this into Supabase > SQL Editor and press Run. Running it again is harmless.

create table if not exists public.players (
  id uuid primary key references auth.users (id) on delete cascade,
  name text check (name ~ '^[A-Za-z0-9][A-Za-z0-9 _-]{1,14}[A-Za-z0-9]$'),
  created_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);
create unique index if not exists players_name_once on public.players (lower(name));

create table if not exists public.saves (
  player uuid primary key references public.players (id) on delete cascade,
  data jsonb not null,
  rev bigint not null default 1,
  updated_at timestamptz not null default now()
);

-- Nobody touches the tables directly. Players can read their own rows, and every change goes through the functions below.
alter table public.players enable row level security;
alter table public.saves enable row level security;
revoke all on public.players, public.saves from anon, authenticated;
grant select on public.players, public.saves to authenticated;
drop policy if exists "own player" on public.players;
create policy "own player" on public.players for select to authenticated using (id = (select auth.uid()));
drop policy if exists "own save" on public.saves;
create policy "own save" on public.saves for select to authenticated using (player = (select auth.uid()));

-- Everything a player needs when the game opens. Makes their player row the first time.
create or replace function public.load_game() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); p public.players; s public.saves;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  insert into public.players (id) values (me) on conflict (id) do update set seen_at = now() returning * into p;
  select * into s from public.saves where player = me;
  return jsonb_build_object('name', p.name, 'data', s.data, 'rev', coalesce(s.rev, 0), 'now', now());
end $$;

-- Stores the game. rev is the number the player last saw. If it has moved on, another device saved since, and nothing is overwritten.
create or replace function public.save_game(p_data jsonb, p_rev bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r bigint;
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or jsonb_typeof(p_data -> 'heroes') is distinct from 'array' then raise exception 'That is not a save'; end if;
  if octet_length(p_data::text) > 2000000 then raise exception 'The save is too large'; end if;
  insert into public.players (id) values (me) on conflict (id) do nothing;
  if p_rev = 0 then
    insert into public.saves (player, data) values (me, p_data) on conflict (player) do nothing returning rev into r;
  else
    update public.saves set data = p_data, rev = rev + 1, updated_at = now() where player = me and rev = p_rev returning rev into r;
  end if;
  return jsonb_build_object('ok', r is not null, 'rev', r);
end $$;

create or replace function public.set_name(p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n text := regexp_replace(trim(p_name), '\s+', ' ', 'g');
begin
  if me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if n is null or n !~ '^[A-Za-z0-9][A-Za-z0-9 _-]{1,14}[A-Za-z0-9]$' then return jsonb_build_object('ok', false, 'why', 'Use 3 to 16 letters, numbers, spaces, - or _'); end if;
  insert into public.players (id, name) values (me, n) on conflict (id) do update set name = excluded.name;
  return jsonb_build_object('ok', true, 'name', n);
exception when unique_violation then return jsonb_build_object('ok', false, 'why', 'That name is taken');
end $$;

revoke execute on function public.load_game(), public.save_game(jsonb, bigint), public.set_name(text) from public, anon;
grant execute on function public.load_game(), public.save_game(jsonb, bigint), public.set_name(text) to authenticated;
