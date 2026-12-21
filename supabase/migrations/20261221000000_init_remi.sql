-- Remi PWA initial schema: tables, indexes, RPCs, leaderboard view, triggers, RLS policies

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Player',
  created_at timestamptz not null default now()
);

create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  owner_id uuid not null references public.profiles (id),
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.community_members (
  community_id uuid not null references public.communities (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

create table if not exists public.community_players (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities (id) on delete cascade,
  display_name text not null,
  user_id uuid references public.profiles (id),
  created_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now()
);

create unique index if not exists community_players_community_id_lower_display_name_key
  on public.community_players (community_id, lower(display_name));

create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  host_user_id uuid not null references public.profiles (id),
  community_id uuid references public.communities (id),
  mode text not null check (mode in ('local', 'online')),
  status text not null default 'lobby' check (status in ('lobby', 'active', 'finished', 'abandoned')),
  score_mode text not null default 'free' check (score_mode in ('free', 'step5')),
  target_score integer not null check (target_score > 0 and target_score % 500 = 0),
  join_code text unique,
  host_playing boolean not null default true,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists games_host_user_id_idx on public.games (host_user_id);
create index if not exists games_community_id_idx on public.games (community_id);

create table if not exists public.game_players (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  seat integer not null check (seat between 1 and 4),
  display_name text not null,
  community_player_id uuid references public.community_players (id),
  user_id uuid references public.profiles (id),
  is_host boolean not null default false,
  joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (game_id, seat)
);

create index if not exists game_players_user_id_idx on public.game_players (user_id);
create index if not exists game_players_community_player_id_idx on public.game_players (community_player_id);

create table if not exists public.rounds (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games (id) on delete cascade,
  round_number integer not null check (round_number > 0),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (game_id, round_number)
);

create table if not exists public.round_scores (
  round_id uuid not null references public.rounds (id) on delete cascade,
  game_player_id uuid not null references public.game_players (id) on delete cascade,
  score integer not null,
  primary key (round_id, game_player_id)
);

create index if not exists round_scores_game_player_id_idx on public.round_scores (game_player_id);

create table if not exists public.game_results (
  game_id uuid not null references public.games (id) on delete cascade,
  game_player_id uuid not null references public.game_players (id) on delete cascade,
  community_player_id uuid references public.community_players (id) on delete set null,
  total_score integer not null default 0,
  rank integer not null default 1,
  is_winner boolean not null default false,
  is_shared_win boolean not null default false,
  primary key (game_id, game_player_id)
);

create index if not exists game_results_community_player_id_idx on public.game_results (community_player_id);

create index if not exists community_members_user_id_idx on public.community_members (user_id);

-- ---------------------------------------------------------------------------
-- RLS helper functions (SECURITY DEFINER to avoid recursive policy checks)
-- ---------------------------------------------------------------------------

create or replace function public.is_community_member(p_community_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.community_members cm
    where cm.community_id = p_community_id
      and cm.user_id = p_user_id
  );
$$;

create or replace function public.is_community_owner(p_community_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.communities c
    where c.id = p_community_id
      and c.owner_id = p_user_id
  );
$$;

create or replace function public.is_game_host(p_game_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.games g
    where g.id = p_game_id
      and g.host_user_id = p_user_id
  );
$$;

create or replace function public.is_game_participant(p_game_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.game_players gp
    where gp.game_id = p_game_id
      and gp.user_id = p_user_id
  );
$$;

create or replace function public.can_access_game(p_game_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.games g
    where g.id = p_game_id
      and (
        g.host_user_id = p_user_id
        or exists (
          select 1
          from public.game_players gp
          where gp.game_id = g.id
            and gp.user_id = p_user_id
        )
        or (
          g.community_id is not null
          and exists (
            select 1
            from public.community_members cm
            where cm.community_id = g.community_id
              and cm.user_id = p_user_id
          )
        )
      )
  );
$$;

create or replace function public.can_access_round(p_round_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.rounds r
    where r.id = p_round_id
      and public.can_access_game(r.game_id, p_user_id)
  );
$$;

-- ---------------------------------------------------------------------------
-- Auth trigger: create profile for every auth user (including anonymous)
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  v_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');

  if v_name is null and new.email is not null then
    v_name := nullif(btrim(split_part(new.email, '@', 1)), '');
  end if;

  if v_name is null then
    v_name := 'Player';
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, v_name)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- RPC: join_game_by_code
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
  from generate_series(1, 4) as s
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
-- RPC: start_game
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

  if v_count < 2 or v_count > 4 then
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

-- ---------------------------------------------------------------------------
-- RPC: submit_round
-- ---------------------------------------------------------------------------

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
  v_i integer;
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

  insert into public.rounds (game_id, round_number, created_by)
  values (p_game_id, p_expected_round, v_user)
  returning * into v_round;

  for v_i in 1 .. array_length(v_ids, 1)
  loop
    insert into public.round_scores (round_id, game_player_id, score)
    values (v_round.id, v_ids[v_i], v_scores[v_i]);
  end loop;

  return v_round;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: undo_last_round
-- ---------------------------------------------------------------------------

create or replace function public.undo_last_round(p_game_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_game public.games%rowtype;
  v_last integer;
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

  select max(r.round_number)
  into v_last
  from public.rounds r
  where r.game_id = p_game_id;

  if v_last is null then
    return;
  end if;

  delete from public.rounds
  where game_id = p_game_id
    and round_number = v_last;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: finish_game
-- ---------------------------------------------------------------------------

create or replace function public.finish_game(p_game_id uuid, p_shared_win boolean)
returns setof public.game_results
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_game public.games%rowtype;
  v_max integer;
  v_top_count integer;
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

  select max(t.total)
  into v_max
  from (
    select gp.id, coalesce(sum(rs.score), 0)::integer as total
    from public.game_players gp
    left join public.rounds r on r.game_id = gp.game_id
    left join public.round_scores rs on rs.round_id = r.id and rs.game_player_id = gp.id
    where gp.game_id = p_game_id
    group by gp.id
  ) t;

  if v_max is null or v_max < v_game.target_score then
    raise exception 'target_not_reached';
  end if;

  select count(*)
  into v_top_count
  from (
    select gp.id, coalesce(sum(rs.score), 0)::integer as total
    from public.game_players gp
    left join public.rounds r on r.game_id = gp.game_id
    left join public.round_scores rs on rs.round_id = r.id and rs.game_player_id = gp.id
    where gp.game_id = p_game_id
    group by gp.id
  ) t
  where t.total = v_max;

  if v_top_count > 1 and not coalesce(p_shared_win, false) then
    raise exception 'tie_requires_decision';
  end if;

  insert into public.game_results (
    game_id,
    game_player_id,
    community_player_id,
    total_score,
    rank,
    is_winner,
    is_shared_win
  )
  select
    p_game_id,
    t.id,
    gp.community_player_id,
    t.total,
    (rank() over (order by t.total desc))::integer,
    (t.total = v_max),
    (v_top_count > 1 and t.total = v_max)
  from (
    select gp.id, coalesce(sum(rs.score), 0)::integer as total
    from public.game_players gp
    left join public.rounds r on r.game_id = gp.game_id
    left join public.round_scores rs on rs.round_id = r.id and rs.game_player_id = gp.id
    where gp.game_id = p_game_id
    group by gp.id
  ) t
  join public.game_players gp on gp.id = t.id;

  update public.games
  set status = 'finished',
      finished_at = now()
  where id = p_game_id;

  return query
    select *
    from public.game_results gr
    where gr.game_id = p_game_id
    order by gr.rank asc, gr.total_score desc, gr.game_player_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: join_community_by_code
-- ---------------------------------------------------------------------------

create or replace function public.join_community_by_code(p_invite_code text)
returns public.communities
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_community public.communities%rowtype;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  if p_invite_code is null or btrim(p_invite_code) = '' then
    raise exception 'community_not_found';
  end if;

  select *
  into v_community
  from public.communities c
  where c.invite_code = btrim(p_invite_code);

  if not found then
    raise exception 'community_not_found';
  end if;

  insert into public.community_members (community_id, user_id, role)
  values (v_community.id, v_user, 'member')
  on conflict (community_id, user_id) do nothing;

  return v_community;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: link_roster_entry
-- ---------------------------------------------------------------------------

create or replace function public.link_roster_entry(p_roster_id uuid, p_user_id uuid)
returns public.community_players
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_row public.community_players%rowtype;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  select *
  into v_row
  from public.community_players cp
  where cp.id = p_roster_id
  for update;

  if not found then
    raise exception 'roster_not_found';
  end if;

  if not exists (
    select 1
    from public.communities c
    where c.id = v_row.community_id
      and c.owner_id = v_user
  ) then
    raise exception 'not_community_owner';
  end if;

  if p_user_id is null or not exists (
    select 1
    from public.community_members cm
    where cm.community_id = v_row.community_id
      and cm.user_id = p_user_id
  ) then
    raise exception 'not_community_member';
  end if;

  update public.community_players
  set user_id = p_user_id
  where id = p_roster_id
  returning * into v_row;

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: claim_roster_entry
-- ---------------------------------------------------------------------------

create or replace function public.claim_roster_entry(p_roster_id uuid)
returns public.community_players
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_row public.community_players%rowtype;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  select *
  into v_row
  from public.community_players cp
  where cp.id = p_roster_id
  for update;

  if not found then
    raise exception 'roster_not_found';
  end if;

  if not exists (
    select 1
    from public.community_members cm
    where cm.community_id = v_row.community_id
      and cm.user_id = v_user
  ) then
    raise exception 'not_community_member';
  end if;

  if v_row.user_id is not null then
    if v_row.user_id = v_user then
      return v_row;
    end if;
    raise exception 'already_claimed';
  end if;

  update public.community_players
  set user_id = v_user
  where id = p_roster_id
  returning * into v_row;

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- Leaderboard view (security_invoker so base table RLS applies)
-- ---------------------------------------------------------------------------

create or replace view public.community_leaderboard
with (security_invoker = true)
as
with agg as (
  select
    g.community_id,
    gr.community_player_id,
    count(distinct gr.game_id)::integer as games_played,
    count(*) filter (where gr.is_winner)::integer as wins,
    coalesce(sum(gr.total_score), 0)::integer as total_points
  from public.game_results gr
  join public.games g on g.id = gr.game_id
  where g.status = 'finished'
    and g.community_id is not null
    and gr.community_player_id is not null
  group by g.community_id, gr.community_player_id
)
select
  cp.community_id,
  cp.id as community_player_id,
  cp.display_name,
  cp.user_id,
  coalesce(a.games_played, 0) as games_played,
  coalesce(a.wins, 0) as wins,
  coalesce(a.total_points, 0) as total_points,
  (
    row_number() over (
      partition by cp.community_id
      order by
        coalesce(a.wins, 0) desc,
        coalesce(a.total_points, 0) desc,
        coalesce(a.games_played, 0) desc,
        cp.display_name asc
    )
  )::integer as rank_position
from public.community_players cp
left join agg a
  on a.community_player_id = cp.id
 and a.community_id = cp.community_id;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.communities enable row level security;
alter table public.community_members enable row level security;
alter table public.community_players enable row level security;
alter table public.games enable row level security;
alter table public.game_players enable row level security;
alter table public.rounds enable row level security;
alter table public.round_scores enable row level security;
alter table public.game_results enable row level security;

-- profiles
drop policy if exists profiles_select_authenticated on public.profiles;
create policy profiles_select_authenticated
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- communities
drop policy if exists communities_select_member on public.communities;
create policy communities_select_member
  on public.communities for select
  to authenticated
  using (owner_id = auth.uid() or public.is_community_member(id));

drop policy if exists communities_insert_owner on public.communities;
create policy communities_insert_owner
  on public.communities for insert
  to authenticated
  with check (owner_id = auth.uid());

drop policy if exists communities_update_owner on public.communities;
create policy communities_update_owner
  on public.communities for update
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- community_members
drop policy if exists community_members_select_same on public.community_members;
create policy community_members_select_same
  on public.community_members for select
  to authenticated
  using (user_id = auth.uid() or public.is_community_member(community_id));

drop policy if exists community_members_insert_owner on public.community_members;
create policy community_members_insert_owner
  on public.community_members for insert
  to authenticated
  with check (public.is_community_owner(community_id));

-- community_players
drop policy if exists community_players_select_members on public.community_players;
create policy community_players_select_members
  on public.community_players for select
  to authenticated
  using (public.is_community_member(community_id));

drop policy if exists community_players_insert_owner on public.community_players;
create policy community_players_insert_owner
  on public.community_players for insert
  to authenticated
  with check (public.is_community_owner(community_id) and user_id is null);

drop policy if exists community_players_update_owner on public.community_players;
create policy community_players_update_owner
  on public.community_players for update
  to authenticated
  using (public.is_community_owner(community_id))
  with check (public.is_community_owner(community_id));

drop policy if exists community_players_delete_owner on public.community_players;
create policy community_players_delete_owner
  on public.community_players for delete
  to authenticated
  using (public.is_community_owner(community_id));

-- games
drop policy if exists games_select_accessible on public.games;
create policy games_select_accessible
  on public.games for select
  to authenticated
  using (
    host_user_id = auth.uid()
    or public.is_game_participant(id)
    or (community_id is not null and public.is_community_member(community_id))
  );

drop policy if exists games_insert_host on public.games;
create policy games_insert_host
  on public.games for insert
  to authenticated
  with check (
    host_user_id = auth.uid()
    and (community_id is null or public.is_community_member(community_id))
  );

drop policy if exists games_update_host on public.games;
create policy games_update_host
  on public.games for update
  to authenticated
  using (host_user_id = auth.uid())
  with check (
    host_user_id = auth.uid()
    and (community_id is null or public.is_community_member(community_id))
  );

drop policy if exists games_delete_host on public.games;
create policy games_delete_host
  on public.games for delete
  to authenticated
  using (host_user_id = auth.uid());

-- game_players
drop policy if exists game_players_select_accessible on public.game_players;
create policy game_players_select_accessible
  on public.game_players for select
  to authenticated
  using (public.can_access_game(game_id));

drop policy if exists game_players_insert_host on public.game_players;
create policy game_players_insert_host
  on public.game_players for insert
  to authenticated
  with check (
    public.is_game_host(game_id)
    and (user_id is null or user_id = auth.uid())
  );

-- rounds (writes via RPC only)
drop policy if exists rounds_select_accessible on public.rounds;
create policy rounds_select_accessible
  on public.rounds for select
  to authenticated
  using (public.can_access_game(game_id));

-- round_scores (writes via RPC only)
drop policy if exists round_scores_select_accessible on public.round_scores;
create policy round_scores_select_accessible
  on public.round_scores for select
  to authenticated
  using (public.can_access_round(round_id));

-- game_results (writes via RPC only)
drop policy if exists game_results_select_accessible on public.game_results;
create policy game_results_select_accessible
  on public.game_results for select
  to authenticated
  using (public.can_access_game(game_id));

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on public.profiles from anon, authenticated;
revoke all on public.communities from anon, authenticated;
revoke all on public.community_members from anon, authenticated;
revoke all on public.community_players from anon, authenticated;
revoke all on public.games from anon, authenticated;
revoke all on public.game_players from anon, authenticated;
revoke all on public.rounds from anon, authenticated;
revoke all on public.round_scores from anon, authenticated;
revoke all on public.game_results from anon, authenticated;
revoke all on public.community_leaderboard from anon, authenticated;

grant select, update on public.profiles to authenticated;
grant select, insert, update on public.communities to authenticated;
grant select, insert on public.community_members to authenticated;
grant select, insert, delete on public.community_players to authenticated;
grant update (display_name) on public.community_players to authenticated;
grant select, insert, update, delete on public.games to authenticated;
grant select, insert on public.game_players to authenticated;
grant select on public.rounds to authenticated;
grant select on public.round_scores to authenticated;
grant select on public.game_results to authenticated;
grant select on public.community_leaderboard to authenticated;

grant execute on function public.is_community_member(uuid, uuid) to authenticated;
grant execute on function public.is_community_owner(uuid, uuid) to authenticated;
grant execute on function public.is_game_host(uuid, uuid) to authenticated;
grant execute on function public.is_game_participant(uuid, uuid) to authenticated;
grant execute on function public.can_access_game(uuid, uuid) to authenticated;
grant execute on function public.can_access_round(uuid, uuid) to authenticated;

revoke execute on function public.is_community_member(uuid, uuid) from public, anon;
revoke execute on function public.is_community_owner(uuid, uuid) from public, anon;
revoke execute on function public.is_game_host(uuid, uuid) from public, anon;
revoke execute on function public.is_game_participant(uuid, uuid) from public, anon;
revoke execute on function public.can_access_game(uuid, uuid) from public, anon;
revoke execute on function public.can_access_round(uuid, uuid) from public, anon;

revoke execute on function public.join_game_by_code(text, text) from public, anon;
revoke execute on function public.start_game(uuid) from public, anon;
revoke execute on function public.submit_round(uuid, jsonb, integer) from public, anon;
revoke execute on function public.undo_last_round(uuid) from public, anon;
revoke execute on function public.finish_game(uuid, boolean) from public, anon;
revoke execute on function public.join_community_by_code(text) from public, anon;
revoke execute on function public.link_roster_entry(uuid, uuid) from public, anon;
revoke execute on function public.claim_roster_entry(uuid) from public, anon;

grant execute on function public.join_game_by_code(text, text) to authenticated;
grant execute on function public.start_game(uuid) to authenticated;
grant execute on function public.submit_round(uuid, jsonb, integer) to authenticated;
grant execute on function public.undo_last_round(uuid) to authenticated;
grant execute on function public.finish_game(uuid, boolean) to authenticated;
grant execute on function public.join_community_by_code(text) to authenticated;
grant execute on function public.link_roster_entry(uuid, uuid) to authenticated;
grant execute on function public.claim_roster_entry(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime publication (scoreboard live updates)
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['games', 'game_players', 'rounds', 'round_scores', 'game_results']
    loop
      begin
        execute format('alter publication supabase_realtime add table public.%I', t);
      exception
        when duplicate_object then null;
      end;
    end loop;
  end if;
end;
$$;

notify pgrst, 'reload schema';
