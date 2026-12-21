-- Persist intended seat capacity for games and enforce it in lobby RPCs.
--
-- Online lobbies may start with open seats (no game_players row yet), so the
-- intended total seat count (2-4) must live on games rather than being inferred
-- from inserted player rows.

alter table public.games
  add column if not exists max_players integer not null default 4
  constraint games_max_players_check check (max_players between 2 and 4);

-- Backfill existing rows from their occupied seat count, clamped to 2..4.
update public.games g
set max_players = greatest(
  2,
  least(
    4,
    coalesce(
      (
        select count(*)::integer
        from public.game_players gp
        where gp.game_id = g.id
      ),
      0
    )
  )
);

alter table public.games
  alter column max_players set default 4;

-- ---------------------------------------------------------------------------
-- RPC: join_game_by_code (seat scan limited to the game's max_players)
-- ---------------------------------------------------------------------------

create or replace function public.join_game_by_code(p_join_code text, p_display_name text)
returns public.game_players
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_game public.games%rowtype;
  v_player public.game_players%rowtype;
  v_seat integer;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  if p_display_name is null or btrim(p_display_name) = '' then
    raise exception 'name_required';
  end if;

  if p_join_code is null or btrim(p_join_code) = '' then
    raise exception 'game_not_found';
  end if;

  select *
  into v_game
  from public.games g
  where upper(g.join_code) = upper(btrim(p_join_code))
  for update;

  if not found or v_game.mode <> 'online' then
    raise exception 'game_not_found';
  end if;

  if v_game.status <> 'lobby' then
    raise exception 'game_not_lobby';
  end if;

  -- Idempotent: returning participant gets their existing seat.
  select *
  into v_player
  from public.game_players gp
  where gp.game_id = v_game.id
    and gp.user_id = v_user
  order by gp.seat
  limit 1;

  if found then
    return v_player;
  end if;

  select min(s)
  into v_seat
  from generate_series(1, v_game.max_players) as s
  where not exists (
    select 1
    from public.game_players gp
    where gp.game_id = v_game.id
      and gp.seat = s
  );

  if v_seat is null then
    raise exception 'game_full';
  end if;

  insert into public.game_players (game_id, seat, display_name, user_id, is_host, joined_at)
  values (v_game.id, v_seat, btrim(p_display_name), v_user, false, now())
  returning * into v_player;

  return v_player;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: start_game (filled seats must be within 2..max_players)
-- ---------------------------------------------------------------------------

create or replace function public.start_game(p_game_id uuid)
returns public.games
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_game public.games%rowtype;
  v_count integer;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  select *
  into v_game
  from public.games g
  where g.id = p_game_id
  for update;

  if not found then
    raise exception 'game_not_found';
  end if;

  if v_game.host_user_id <> v_user then
    raise exception 'not_host';
  end if;

  if v_game.status <> 'lobby' then
    raise exception 'game_not_lobby';
  end if;

  select count(*)
  into v_count
  from public.game_players gp
  where gp.game_id = p_game_id;

  if v_count < 2
     or v_count > v_game.max_players
     or exists (
       select 1
       from public.game_players gp
       where gp.game_id = p_game_id
         and gp.seat > v_game.max_players
     ) then
    raise exception 'invalid_player_count';
  end if;

  update public.games
  set status = 'active',
      started_at = now()
  where id = p_game_id
  returning * into v_game;

  return v_game;
end;
$$;

notify pgrst, 'reload schema';
