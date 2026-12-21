# Remi Score Keeper PWA — Design

Date: 2026-12-21
Status: Draft for approval

## Intent

Rebuild the Gin Rummy score keeper base (`web1221/Gin-Rummy-Score-Keeper`) into a mobile-first PWA for recording Remi card-game scores, backed by Supabase for authentication and community leaderboards. The base repo is only a starting skeleton; UI, persistence, and game model are rebuilt.

Primary flow: a host opens the app, starts a game for 2–4 players (names entered manually, no player accounts required), records scores per round, and finishes at a target score. Players and hosts with accounts can optionally attach games to a community so results feed that community's own leaderboard.

## Goals

- Mobile-first, installable PWA that works offline for local scoring and syncs when online.
- Flexible 2–4 players per game, with names not tied to accounts.
- Game setup controls:
  - Score entry mode at game start: free numeric input, or increments of 5.
  - Target/finish score: 500 or 1000 (multiples of 500).
- Local play on one device, plus online multiplayer room where participants join with a username/ID (no account required to join as a player).
- Supabase Auth for hosts/community members; Supabase Postgres for games, rounds, communities, and leaderboards.
- Per-community leaderboards (e.g. Kopjan community leaderboard only includes Kopjan games/players).
- Community roster of players without accounts (option A): host adds names; scores accumulate to that roster entry; account can optionally be linked/claimed later.
- AdSense-ready slot for future monetization, hidden until configured.
- Replace the unused Express/MongoDB `server/` approach with Supabase.

## Non-goals (v1)

- Real-time simultaneous score editing by multiple devices (one designated scorekeeper writes scores).
- Tournament brackets, payments, chat.
- Public global leaderboard across communities.
- Full AdSense account approval / live ad deployment (only integration slot + env config).
- Account claiming UX beyond host-side linking of a roster entry to a user.

## Approaches Considered

1. **Upgrade in place: Next.js 14 App Router + TypeScript + Tailwind + custom PWA service worker + `@supabase/supabase-js` / `@supabase/ssr`** — modern stack, mobile UI straightforward, keeps useful score logic from base. **Chosen.**
2. Keep Next.js 10/React 17/Bootstrap, add manual service worker + supabase-js — faster start but old stack makes PWA and mobile UI fragile.
3. Rewrite as Vite React PWA — lightweight but discards Next.js base and needs separate auth/server handling.

## Architecture

- **Frontend:** Next.js 14 App Router, React 18, TypeScript, Tailwind CSS. Mobile-first layout: safe-area aware, large tap targets, sticky totals, bottom-sheet round input.
- **PWA:** web app manifest, icons, standalone display, theme color, service worker caching app shell + offline fallback. Local games live in IndexedDB/localStorage and work offline; sync queue flushes to Supabase when authenticated host reconnects. Online multiplayer requires connectivity.
- **Backend:** Supabase project `ipznjysjxcvtjawlohic` (`rummy-board-game`):
  - Supabase Auth (email/password; magic link optional) for hosts/community members.
  - Postgres with Row Level Security.
  - Supabase Realtime for online room scoreboard updates (read subscriptions).
- **Ads:** `<AdSlot />` component reads `NEXT_PUBLIC_ADSENSE_CLIENT` and slot id from env; renders nothing when unset. Placement on home/history only, never blocking active scoring.
- **Env vars:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_ADSENSE_CLIENT`, `NEXT_PUBLIC_ADSENSE_SLOT`.

## Screens

- **`/` Home / main menu:** primary actions: Create Game, Join Game (multiplayer code), Leaderboard, History; account/login entry and active community selector.
- **`/game/new` Create game:**
  - Mode: Local (single device) or Online room.
  - Player count 2–4; name inputs per seat (local names free text, not linked to accounts).
  - Score input mode: Free or Multiple of 5.
  - Target score: 500 or 1000 (or other multiple of 500).
  - Community (optional, only if host belongs to one); choose roster mappings for players or keep as guest names.
  - Start game.
- **`/game/[id]` Score board:**
  - Header with game status, target, score mode, offline/sync badge, share/join code in online mode.
  - Round history table/grid responsive for mobile; totals sticky at top/bottom.
  - Enter round scores via bottom sheet: each player 2–4 inputs; validation matches score mode (free integer or multiple of 5).
  - Undo last round; End Game button; auto-detect finish when a player reaches/exceeds target and prompt confirmation.
  - Winner = player with highest total at finish (first to reach target); tie-break handled by "continue round" or shared win note — builder can allow adding one tiebreak round.
- **`/join/[code]` Join online room:** enter username/ID, join lobby as a player (no account needed), view lobby and live scoreboard.
- **`/leaderboard` Community leaderboard:** community switcher; table ranked by wins, then total points, then games played; only finished community-linked games count; roster guests appear as their roster name.
- **`/history` Game history:** past local and synced games, filter by community; open read-only summary.
- **`/community` Community management:** create community, invite code, roster entries (name-only players), link roster entry to a registered account, members list.
- **`/login` Auth:** sign in / sign up / sign out.

## UI/UX Direction (using frontend-design + design skills)

### Aesthetic: "Meja Remi" — retro Indonesian card table, editorial-functional

Not generic SaaS. Think warm paper scorecard on a warung card table: tactile, playful, high contrast, built for thumbs and quick round entry.

- **Palette (CSS variables):**
  - Paper/base: `#F3EADA` (warm cream)
  - Ink: `#1A1612`
  - Card red accent: `#D7263D`
  - Felt green (primary action/table): `#14532D`
  - Gold highlight: `#C99700`
  - Muted ink: `#6B5F52`
  - Dark mode (optional v1.1): deep ink `#15120F` + cream text.
- **Typography:**
  - Display/headings: `Bricolage Grotesque` (or self-hosted equivalent) — characterful, tight, slightly quirky.
  - Body/UI: `Plus Jakarta Sans` — clean, Indonesian-designed, readable on mobile.
  - Numerals/scores: tabular monospace `IBM Plex Mono` so columns align and totals don't jitter.
  - Google Fonts via `next/font`; fallback system stack only during load.
- **Texture/details:** subtle halftone/noise or diagonal card-back stripe on headers/hero; rounded-2xl cards with crisp 2px ink borders + offset hard shadow (tactile card/board feel); no purple gradients, no generic glassmorphism.
- **Layout (mobile-first 360–430px):**
  - Home: oversized "Remi" wordmark, big primary action "Buat Game", secondary Join Game / Leaderboard / History; bottom nav or thumb-reachable action bar; community pill at top.
  - Setup: player count segmented control 2–4, stacked name inputs with big touch targets, score mode toggle (Bebas / Kelipatan 5), target chip selector 500/1000/custom multiple 500, sticky bottom "Mulai" CTA.
  - Scoreboard: sticky total header (player color dots + totals + target progress), round list cards/rows, floating "+ Round" button opening bottom sheet; bottom sheet inputs with +/- steppers respecting step 5 and numeric keypad; "Simpan Round" full-width CTA; undo/end game overflow menu.
  - Leaderboard: rank medals/numbers, community switcher, player rows with games/wins/points.
- **Motion:** one orchestrated entry — staggered card-deal rise on home/setup; bottom sheet slide/spring; score number roll/pop on save; subtle press scale. Respect `prefers-reduced-motion`; CSS-first, no heavy animation lib.
- **Accessibility & mobile UX:**
  - Touch targets ≥ 44×44px, 16px+ inputs to prevent iOS zoom, safe-area insets (`env(safe-area-inset-bottom)`), no horizontal overflow.
  - WCAG AA contrast; visible focus states; labels tied to inputs; sheet traps focus and closes on Escape/backdrop.
  - Offline/online status pill with clear sync state; disabled/loading states explicit.
  - Ad slot only on home/history, reserved height to avoid layout shift; never inside active scoring flow.
- **Component inventory:** Button (primary/secondary/ghost/destructive), IconButton, Card, BottomSheet, SegmentedControl, StepperInput, PlayerChip (color + name), TotalBar, RoundRow, StatusPill, AdSlot, NavBar.

## Data Model (Supabase Postgres)

- `profiles`: `id uuid pk = auth.users.id`, `display_name text`, `created_at`.
- `communities`: `id uuid pk`, `name text`, `slug text unique`, `owner_id uuid -> profiles`, `invite_code text unique`, `created_at`.
- `community_members`: `community_id uuid`, `user_id uuid -> profiles`, `role text` (`owner`/`member`), `joined_at`; pk `(community_id, user_id)`.
- `community_players` (roster, no account required): `id uuid pk`, `community_id uuid`, `display_name text`, `user_id uuid nullable -> profiles` (linked/claimed account), `created_by uuid`, `created_at`; unique `(community_id, lower(display_name))` recommended.
- `games`: `id uuid pk`, `host_user_id uuid nullable -> profiles`, `community_id uuid nullable`, `mode text` (`local`/`online`), `status text` (`active`/`finished`/`abandoned`), `score_mode text` (`free`/`step5`), `target_score integer` (check multiple of 500, > 0), `join_code text nullable unique`, `started_at`, `finished_at`, `created_at`.
- `game_players`: `id uuid pk`, `game_id uuid`, `seat integer` (1–4), `display_name text`, `community_player_id uuid nullable`, `user_id uuid nullable` (linked account if any), `is_host boolean`, `created_at`; unique `(game_id, seat)`.
- `rounds`: `id uuid pk`, `game_id uuid`, `round_number integer`, `created_by uuid nullable`, `created_at`; unique `(game_id, round_number)`.
- `round_scores`: `round_id uuid`, `game_player_id uuid`, `score integer`, pk `(round_id, game_player_id)`.
- `online_participants` (optional v1.1, or simple `game_players.user_id`/session): `game_id`, `client_session_id`/anon auth id, `display_name`, `joined_at`, for room presence.

Totals and winner are derived from `round_scores`. Leaderboard is a view/query aggregating finished games per `community_players` (wins, total points, games played), scoped by `community_id`.

### RLS / access

- Hosts create/update games they host; only the host writes rounds/scores for a game.
- Authenticated community members can read their community, roster, and community games.
- Local-only games with no auth stay client-side (offline); syncing requires host sign-in and assigns `host_user_id`.
- Online room join/read by `join_code` via constrained RPC or anon auth participant row; no access to other games.
- Profiles readable by authenticated users; writable by owner.
- Service role only for migrations/admin; publishable key safe in client env.

## Scoring Rules

- Each round: every player enters one integer score.
- `free` mode: any integer accepted.
- `step5` mode: value must be multiple of 5 (UI shows stepper/increment 5; server validation enforces).
- Initial/starting total is 0; scores are summed across rounds.
- Game auto-finishes when any player's total reaches or exceeds `target_score`; host confirms end. Winner is the player with the highest total at finish. If tie, host can add a tiebreak round or record shared result.
- Round can be undone by host (delete last round). No editing older rounds in v1 (or builder may support delete/undo confirmation).

## Open Decisions Left to Builder

- Exact email auth flow choice (password vs magic link) within Supabase Auth.
- Service worker implementation detail (custom vs library) as long as app shell + offline local scoring work.
- Component library choice within Tailwind (plain Tailwind preferred for small bundle).
- Whether local-only history appears in community leaderboard after later sync: yes if linked to community and host account at finish; builder can require community selection before game start.

## Testing / Verification

- Unit tests for score totals, step5 validation, target finish/winner detection, undo round.
- Data access tests or SQL checks for RLS policies (host-only writes, community isolation).
- Manual PWA checks: installable manifest, offline local game, reconnect sync.
- Mobile viewport checks 360–430px width; no horizontal overflow on scoreboard/input.
- Build/lint/typecheck pass; migration applies to linked Supabase project.
