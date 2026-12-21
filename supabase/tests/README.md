# Supabase schema verification (RLS, RPCs, leaderboard)

## Apply / check migration

```bash
supabase db push --linked --yes
supabase migration list --linked
```

All migrations in `supabase/migrations/` must appear with matching local and remote
versions, including `20261221030000_game_max_players.sql` (seat capacity enforced by
`join_game_by_code` / `start_game`). Anonymous sign-ins must be enabled for guest
sessions (Dashboard > Authentication >
Providers > Anonymous sign-ins, or Management API
`PATCH /v1/projects/<ref>/config/auth` with `{"external_anonymous_users_enabled":true}`).

## Verify RLS via SQL

In the Supabase SQL editor (or `psql` against the linked database), impersonate two real
auth users. Each block runs in a transaction and rolls back, so it is safe to re-run.
Replace `<USER_A_ID>`, `<USER_B_ID>`, `'<COMMUNITY_ID>'`, `'<GAME_ID>'` with real ids.

```sql
-- 1. Owner A creates community and owner membership (as authenticated A)
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', '<USER_A_ID>', 'role', 'authenticated')::text, true);
set local role authenticated;

insert into public.communities (id, name, slug, owner_id, invite_code)
values ('<COMMUNITY_ID>', 'Kopjan', 'kopjan-check', '<USER_A_ID>', 'CHECKCODE')
returning id;

insert into public.community_members (community_id, user_id, role)
values ('<COMMUNITY_ID>', '<USER_A_ID>', 'owner');

insert into public.community_players (community_id, display_name)
values ('<COMMUNITY_ID>', 'Roster A');

-- A can see the community and roster
select count(*) as a_communities from public.communities where id = '<COMMUNITY_ID>';
select count(*) as a_roster from public.community_players where community_id = '<COMMUNITY_ID>';
rollback;
```

```sql
-- 2. Outsider B cannot read community, roster, games, rounds, or leaderboard
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', '<USER_B_ID>', 'role', 'authenticated')::text, true);
set local role authenticated;

select count(*) as b_communities from public.communities where id = '<COMMUNITY_ID>';       -- 0
select count(*) as b_roster from public.community_players where community_id = '<COMMUNITY_ID>'; -- 0
select count(*) as b_games from public.games where id = '<GAME_ID>';                        -- 0
select count(*) as b_rounds from public.rounds where game_id = '<GAME_ID>';                 -- 0
select count(*) as b_leaderboard from public.community_leaderboard
  where community_id = '<COMMUNITY_ID>';                                                     -- 0
rollback;
```

```sql
-- 3. Outsider B cannot write roster or community_members directly
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', '<USER_B_ID>', 'role', 'authenticated')::text, true);
set local role authenticated;

insert into public.community_players (community_id, display_name)
values ('<COMMUNITY_ID>', 'Intruder'); -- ERROR: new row violates row-level security policy
rollback;
```

```sql
-- 4. Direct writes to rounds/round_scores/game_results are blocked for authenticated
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', '<USER_A_ID>', 'role', 'authenticated')::text, true);
set local role authenticated;

insert into public.rounds (game_id, round_number) values ('<GAME_ID>', 999);
-- ERROR: permission denied for table rounds (RPC-only writes)
rollback;
```

```sql
-- 5. RPC-only roster link: target user must be a member of the same community
--    (run as community owner A; B must NOT be in community_members)
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', '<USER_A_ID>', 'role', 'authenticated')::text, true);
set local role authenticated;

select public.link_roster_entry('<ROSTER_ID>', '<USER_B_ID>');
-- ERROR: not_community_member
rollback;
```

```sql
-- 6. Join-by-code and submission invariants (run via supabase-js or SQL)
--    - join_game_by_code raises game_not_found / game_not_lobby / game_full / name_required
--    - submit_round raises not_host / not_active / stale_round / invalid_score / incomplete_scores
--    - finish_game raises tie_requires_decision when tied and p_shared_win = false
```

Automated integration coverage lives in `tests/integration/supabase-rpc.test.ts`:

```bash
node --env-file=.env.local ./node_modules/vitest/vitest.mjs run tests/integration
```
