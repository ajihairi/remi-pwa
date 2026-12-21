-- Peuncit eligibility uses previous round effective total >= 100.
-- A victim who was already >=100 before the round can be reset even if
-- their current candidate total falls below 100 (reset_amount may be <100).

alter table public.round_resets
  drop constraint if exists round_resets_reset_amount_check;

create or replace function public.submit_round(p_game_id uuid, p_scores jsonb, p_expected_round integer)
returns public.rounds
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_game public.games%rowtype;
  v_next integer;
  v_expected_players integer;
  v_round public.rounds%rowtype;
  v_elem jsonb;
  v_gp_id uuid;
  v_score_num numeric;
  v_score integer;
  v_ids uuid[] := '{}';
  v_scores integer[] := '{}';
  v_prev integer[] := '{}';
  v_candidate integer[] := '{}';
  v_i integer;
  v_j integer;
  v_prev_total integer;
  v_reset boolean;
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

  if v_game.status <> 'active' then
    raise exception 'not_active';
  end if;

  select coalesce(max(r.round_number), 0) + 1
  into v_next
  from public.rounds r
  where r.game_id = p_game_id;

  if p_expected_round is null or v_next <> p_expected_round then
    raise exception 'stale_round';
  end if;

  if p_scores is null or jsonb_typeof(p_scores) is distinct from 'array' then
    raise exception 'invalid_score';
  end if;

  select count(*)
  into v_expected_players
  from public.game_players gp
  where gp.game_id = p_game_id;

  if jsonb_array_length(p_scores) <> v_expected_players then
    raise exception 'incomplete_scores';
  end if;

  for v_elem in select value from jsonb_array_elements(p_scores)
  loop
    if jsonb_typeof(v_elem) is distinct from 'object'
       or jsonb_typeof(v_elem -> 'game_player_id') is distinct from 'string'
       or jsonb_typeof(v_elem -> 'score') is distinct from 'number' then
      raise exception 'invalid_score';
    end if;

    begin
      v_gp_id := (v_elem ->> 'game_player_id')::uuid;
    exception
      when invalid_text_representation then
        raise exception 'invalid_score';
    end;

    if not exists (
      select 1
      from public.game_players gp
      where gp.id = v_gp_id
        and gp.game_id = p_game_id
    ) then
      raise exception 'invalid_score';
    end if;

    if v_gp_id = any (v_ids) then
      raise exception 'incomplete_scores';
    end if;

    v_score_num := (v_elem ->> 'score')::numeric;

    if v_score_num <> trunc(v_score_num)
       or v_score_num < -2147483648
       or v_score_num > 2147483647 then
      raise exception 'invalid_score';
    end if;

    v_score := v_score_num::integer;

    if v_game.score_mode = 'step5' and (v_score % 5) <> 0 then
      raise exception 'invalid_score';
    end if;

    v_ids := array_append(v_ids, v_gp_id);
    v_scores := array_append(v_scores, v_score);
  end loop;

  if coalesce(array_length(v_ids, 1), 0) <> v_expected_players then
    raise exception 'incomplete_scores';
  end if;

  if v_game.peuncit_enabled then
    v_prev := array_fill(0, ARRAY[array_length(v_ids, 1)]);
    v_candidate := array_fill(0, ARRAY[array_length(v_ids, 1)]);

    for v_i in 1 .. array_length(v_ids, 1)
    loop
      select
        coalesce((
          select sum(rs.score)::bigint
          from public.rounds r
          join public.round_scores rs on rs.round_id = r.id
          where r.game_id = p_game_id
            and rs.game_player_id = v_ids[v_i]
        ), 0)
        - coalesce((
          select sum(rr.reset_amount)::bigint
          from public.rounds r
          join public.round_resets rr on rr.round_id = r.id
          where r.game_id = p_game_id
            and rr.game_player_id = v_ids[v_i]
        ), 0)
      into v_prev_total;

      v_prev[v_i] := v_prev_total;
      v_candidate[v_i] := v_prev_total + v_scores[v_i];
    end loop;
  end if;

  insert into public.rounds (game_id, round_number, created_by)
  values (p_game_id, p_expected_round, v_user)
  returning * into v_round;

  for v_i in 1 .. array_length(v_ids, 1)
  loop
    insert into public.round_scores (round_id, game_player_id, score)
    values (v_round.id, v_ids[v_i], v_scores[v_i]);
  end loop;

  if v_game.peuncit_enabled then
    for v_i in 1 .. array_length(v_ids, 1)
    loop
      if v_prev[v_i] >= 100 then
        v_reset := false;

        for v_j in 1 .. array_length(v_ids, 1)
        loop
          if v_j <> v_i
             and v_prev[v_j] < v_prev[v_i]
             and v_candidate[v_j] > v_candidate[v_i] then
            v_reset := true;
            exit;
          end if;
        end loop;

        if v_reset then
          insert into public.round_resets (round_id, game_player_id, reset_amount)
          values (v_round.id, v_ids[v_i], v_candidate[v_i]);
        end if;
      end if;
    end loop;
  end if;

  return v_round;
end;
$$;

notify pgrst, 'reload schema';
