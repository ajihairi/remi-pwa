-- Create a rematch with the same players, roster mappings, and settings.
-- Player auth links are copied so joined online participants keep access to
-- the new lobby; starts in lobby for online and active for local.

create or replace function public.rematch_game(p_game_id uuid)
returns public.games
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_source public.games%rowtype;
  v_new public.games%rowtype;
  v_code text := null;
  v_attempt integer := 0;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  select *
  into v_source
  from public.games g
  where g.id = p_game_id
  for update;

  if not found then
    raise exception 'game_not_found';
  end if;

  if v_source.host_user_id <> v_user then
    raise exception 'not_host';
  end if;

  if v_source.status <> 'finished' then
    raise exception 'game_not_finished';
  end if;

  if v_source.mode = 'online' then
    loop
      v_attempt := v_attempt + 1;
      v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
      exit when not exists (
        select 1 from public.games g where g.join_code = v_code
      );
      if v_attempt >= 10 then
        raise exception 'join_code_generation_failed';
      end if;
    end loop;
  end if;

  insert into public.games (
    host_user_id,
    community_id,
    mode,
    status,
    score_mode,
    target_score,
    join_code,
    host_playing,
    max_players,
    peuncit_enabled,
    started_at
  )
  values (
    v_user,
    v_source.community_id,
    v_source.mode,
    case when v_source.mode = 'online' then 'lobby' else 'active' end,
    v_source.score_mode,
    v_source.target_score,
    v_code,
    v_source.host_playing,
    v_source.max_players,
    v_source.peuncit_enabled,
    case when v_source.mode = 'online' then null else now() end
  )
  returning * into v_new;

  insert into public.game_players (
    game_id,
    seat,
    display_name,
    community_player_id,
    user_id,
    is_host,
    joined_at
  )
  select
    v_new.id,
    gp.seat,
    gp.display_name,
    gp.community_player_id,
    gp.user_id,
    gp.is_host,
    now()
  from public.game_players gp
  where gp.game_id = p_game_id
  order by gp.seat;

  return v_new;
end;
$$;

revoke execute on function public.rematch_game(uuid) from public, anon;
grant execute on function public.rematch_game(uuid) to authenticated;

notify pgrst, 'reload schema';
