# Remi Score Keeper PWA — Design

Date: 2026-12-21
Status: Draft for approval

## Intent

Rebuild the Gin Rummy score keeper base (`web1221/Gin-Rummy-Score-Keeper`) into a mobile-first PWA for recording Remi card-game scores, backed by Supabase for authentication and community leaderboards. The base repo is only a starting skeleton; UI, persistence, and game model are rebuilt.

Primary flow: a host opens the app, starts a game for 2–4 players (names entered manually, no player accounts required), records scores per round, and finishes at a target score. Players and hosts with accounts can optionally attach games to a community so results feed that community's own leaderboard.

## Goals

- Mobile-first, installable PWA (app shell cached; online-first data writes to Supabase).
- Flexible 2–4 players per game, with player names not tied to accounts unless explicitly linked to a community roster entry.
- Game setup controls:
  - Score entry mode at game start: free numeric input, or increments of 5.
  - Target/finish score: 500 or 1000 (multiples of 500).
- Local play on one device (pass-and-play), plus online multiplayer rooms where participants join with a username/ID (no account required to join as player).
- Host may optionally play (occupy a seat) or act as non-playing scorekeeper.
- Supabase Auth for hosts/community members; Supabase Postgres for games, rounds, communities, and leaderboards.
- Per-community leaderboards (e.g. Kopjan community leaderboard only includes Kopjan games/players).
- Community roster of players without accounts (option A): host adds names; scores accumulate to that roster entry; account can optionally be linked/claimed later.
- AdSense-ready slot for future monetization, hidden until configured.
- Replace the unused Express/MongoDB `server/` approach with Supabase.

## Non-goals (v1)

- Offline sync queue / offline gameplay writes. **Online-first**: app shell can load from cache, but game creation/scoring requires connectivity; no local-only games pushed to Supabase later.
- Real-time simultaneous score editing by multiple devices (one designated scorekeeper writes scores).
- Global user search / linking roster to arbitrary users; linking only to existing community members via invite/join.
- Tournament brackets, payments, chat.
- Public global leaderboard across communities.
- Full AdSense account approval / live ad deployment (only integration slot + env config).
- Account claiming UX beyond community member linking/claiming a roster entry.

## Approaches Considered

1. **Upgrade in place: Next.js 14 App Router + TypeScript + Tailwind + custom PWA service worker + `@supabase/supabase-js` / `@supabase/ssr`** — modern stack, mobile UI straightforward, keeps useful score logic from base. **Chosen.**
2. Keep Next.js 10/React 17/Bootstrap, add manual service worker + supabase-js — faster start but old stack makes PWA and mobile UI fragile.
3. Rewrite as Vite React PWA — lightweight but discards Next.js base and needs separate auth/server handling.

## Architecture

- **Frontend:** Next.js 14 App Router, React 18, TypeScript, Tailwind CSS. Mobile-first layout: safe-area aware, large tap targets, sticky totals, bottom-sheet round input.
- **PWA:** web app manifest, icons, standalone display, theme color, service worker caching app shell + offline fallback page. Game actions use Supabase online; page refresh on active game re-fetches from Supabase and can restore last route/game id.
- **Backend:** Supabase project `ipznjysjxcvtjawlohic` (`rummy-board-game`):
  - Supabase Auth: email/password for registered hosts/community members; **anonymous auth** for guests/joiners so every client has a stable `auth.uid` for RLS and realtime. Anonymous users can be upgraded to a registered account later.
  - Postgres with Row Level Security.
  - Supabase Realtime for online room lobby/scoreboard subscriptions.
  - SECURITY DEFINER RPCs for join-by-code and seat claim (never expose other games).
- **Ads:** `<AdSlot />` component reads `NEXT_PUBLIC_ADSENSE_CLIENT` and `NEXT_PUBLIC_ADSENSE_SLOT`; renders nothing when unset. Placement on home/history only, never blocking active scoring.
- **Env vars:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_ADSENSE_CLIENT`, `NEXT_PUBLIC_ADSENSE_SLOT`.

## Screens

- **`/` Home / main menu:** primary actions: Create Game, Join Game (multiplayer code), Leaderboard, History; account/login entry and active community selector.
- **`/game/new` Create game:**
  - Mode: Local (single device pass-and-play) or Online room.
  - Host plays? toggle: yes → host occupies a seat; no → host is scorekeeper only. Total players always 2–4.
  - Player count 2–4; name inputs per seat (local names free text, not linked to accounts; optional community roster mapping if host belongs to a community).
  - Score input mode: Free or Multiple of 5.
  - Target score: 500 or 1000 (or other multiple of 500).
  - Community (optional, only if host belongs to one); choose roster mappings for players or keep as guest names.
  - Start game (online room starts in `lobby` with join code if online mode; local starts `active` immediately).
- **`/game/[id]` Score board:**
  - Header with game status, target, score mode, share/join code in online mode, online/syncing indicator.
  - Round history responsive table/cards for mobile; totals sticky at top.
  - Host enters round scores via bottom sheet: each player 2–4 inputs; validation matches score mode (free integer or multiple of 5).
  - Undo last round; End Game button; auto-detect finish when a player reaches/exceeds target and prompt confirmation.
  - Winner = player with highest total at finish; tie opens dialog (see Scoring Rules).
  - Only host can enter/undo/end; online joiners see read-only live scoreboard.
- **`/join/[code]` Join online room:** enter username/ID, claim an open seat in lobby (no registered account needed; uses anonymous auth session). Join allowed only while game `status = lobby`. If no open seat or game already started, show clear message.
- **`/leaderboard` Community leaderboard:** community switcher; table ranked by wins, then total points, then games played; only finished community-linked games count; roster guests appear as their roster name.
- **`/history` Game history:** past games from Supabase for signed-in host (and community games where member), filter by community; open read-only summary.
- **`/community` Community management:** create community, invite code, roster entries (name-only players), link roster entry to an existing community member account, members list.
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
  - Setup: player count segmented control 2–4, "Host ikut main?" toggle, stacked name inputs with big touch targets, score mode toggle (Bebas / Kelipatan 5), target chip selector 500/1000/custom multiple 500, sticky bottom "Mulai" CTA.
  - Scoreboard: sticky total header (player color dots + totals + target progress), round list cards/rows, floating "+ Round" button opening bottom sheet; bottom sheet inputs with +/- steppers respecting step 5 and numeric keypad; "Simpan Round" full-width CTA; undo/end game overflow menu.
  - Lobby (online): join code + copy/share, seat slots (up to `games.max_players` total) with filled or open names, waiting state, host "Mulai Game" button enabled when 2..`max_players` seats filled.
  - Tie dialog: bottom-sheet/modal "Skor seri — Selesai (shared win)" vs "Lanjut 1 round extra".
  - Leaderboard: rank medals/numbers, community switcher, player rows with games/wins/points.
- **Motion:** one orchestrated entry — staggered card-deal rise on home/setup; bottom sheet slide/spring; score number roll/pop on save; subtle press scale. Respect `prefers-reduced-motion`; CSS-first, no heavy animation lib.
- **Accessibility & mobile UX:**
  - Touch targets ≥ 44×44px, 16px+ inputs to prevent iOS zoom, safe-area insets (`env(safe-area-inset-bottom)`), no horizontal overflow.
  - WCAG AA contrast; visible focus states; labels tied to inputs; sheet traps focus and closes on Escape/backdrop.
  - Online/syncing status pill with clear state; disabled/loading states explicit.
  - Ad slot only on home/history, reserved height to avoid layout shift; never inside active scoring flow.
- **Component inventory:** Button (primary/secondary/ghost/destructive), IconButton, Card, BottomSheet, SegmentedControl, StepperInput, PlayerChip (color + name), TotalBar, RoundRow, StatusPill, SeatSlot, AdSlot, NavBar.

## Data Model (Supabase Postgres)

- `profiles`: `id uuid pk = auth.users.id`, `display_name text`, `created_at`.
- `communities`: `id uuid pk`, `name text`, `slug text unique`, `owner_id uuid -> profiles`, `invite_code text unique`, `created_at`.
- `community_members`: `community_id uuid`, `user_id uuid -> profiles`, `role text` (`owner`/`member`), `joined_at`; pk `(community_id, user_id)`.
- `community_players` (roster, no account required): `id uuid pk`, `community_id uuid`, `display_name text`, `user_id uuid nullable -> profiles` (linked/claimed account, must be a community member), `created_by uuid`, `created_at`; unique `(community_id, lower(display_name))` recommended.
- `games`: `id uuid pk`, `host_user_id uuid -> profiles`, `community_id uuid nullable`, `mode text` (`local`/`online`), `status text` (`lobby`/`active`/`finished`/`abandoned`), `score_mode text` (`free`/`step5`), `target_score integer` (check multiple of 500, > 0), `join_code text nullable unique` (online only), `host_playing boolean`, `max_players integer` (2–4, default 4), `started_at`, `finished_at`, `created_at`.
- `game_players`: `id uuid pk`, `game_id uuid`, `seat integer` (1–4), `display_name text`, `community_player_id uuid nullable`, `user_id uuid nullable` (linked account or joined participant auth id), `is_host boolean`, `joined_at`, `created_at`; unique `(game_id, seat)`.
- `rounds`: `id uuid pk`, `game_id uuid`, `round_number integer`, `created_by uuid nullable`, `created_at`; unique `(game_id, round_number)`.
- `round_scores`: `round_id uuid`, `game_player_id uuid`, `score integer`, pk `(round_id, game_player_id)`.
- `game_results` (or derived view): `game_id`, `community_player_id`, `rank`/`is_winner`, `total_score`, `is_shared_win`; can be materialized on finish or derived; tie shared win gives each tied player a win.

Totals and winner are derived from `round_scores`. Leaderboard is a view/query aggregating finished games per `community_players` (wins, total points, games played), scoped by `community_id`.

### Multiplayer seats & identity

- Host creates online game with 2–4 total seats (`games.max_players`). Local games require all seat names upfront; online games may leave non-host seats blank/open (even all seats when host is not playing). If `host_playing`, host occupies seat 1; otherwise seats are open for joiners and/or host-filled guest names.
- Guests and joiners use Supabase anonymous auth (`signInAnonymously`) to get stable `auth.uid`; registered account not required to join as player.
- Join flow: joiner opens `/join/[code]` → enters username → RPC `join_game_by_code(code, display_name)` validates `status = lobby`, claims next open seat among 1..`max_players` (or explicit seat), rejects when full/started, records `game_players.user_id = auth.uid()`.
- Host can also fill remaining seat names manually before start, and only filled seats get `game_players` rows at creation.
- Start requires 2..`max_players` seats filled (within seats 1..`max_players`); host clicks "Mulai Game" → `status = active`.
- During active/finished game, joiners have read-only realtime access to scoreboard; host is sole scorekeeper.

### RLS / access

- Hosts create/update games they host; only the host writes rounds/scores for a game.
- Authenticated registered community members can read their community, roster, and community games; community leaderboard readable by members (optional public read by slug if desired later).
- Online participants can read game + players + rounds via authenticated uid membership (`game_players.user_id = auth.uid()`) or host; join-by-code only through RPC.
- Local games stored in Supabase under host auth (anonymous or registered), private to host unless linked to community.
- Profiles readable by authenticated users; writable by owner. Community member lookup limited to same-community members; no global user search.
- Roster linking: host links `community_players.user_id` only to `community_members` of that community; member can also claim an unlinked roster entry via community invite/claim flow.
- Service role only for migrations/admin; publishable key safe in client env.

## Scoring Rules

- Each round: every player enters one integer score.
- `free` mode: any integer accepted.
- `step5` mode: value must be multiple of 5 (UI shows stepper/increment 5; server validation enforces).
- Initial/starting total is 0; scores are summed across rounds.
- Game auto-detects finish when any player's total reaches or exceeds `target_score`; host confirms end via dialog.
- Winner is the player with the highest total at finish.
- **Tie at finish:** dialog offers two choices:
  - **Selesai** — finish game as shared win; every tied top player records a win on the leaderboard.
  - **Lanjut 1 round extra** — add one additional round; if still tied after that round, dialog appears again (host may finish shared or add another extra round).
- Round can be undone by host (delete last round) with confirmation. No editing older rounds in v1.
- Leaderboard metrics: wins (including shared wins), total points (sum of raw round scores in finished community games), games played; rank by wins desc, total points desc, games played desc.

## Open Decisions Left to Builder

- Exact email auth flow choice (password vs magic link) within Supabase Auth for registered accounts.
- Service worker implementation detail (custom vs library) as long as app shell + offline fallback page work.
- Component library choice within Tailwind (plain Tailwind preferred for small bundle).
- Profile display name capture flow on sign-up.

## Testing / Verification

- Unit tests for score totals, step5 validation, target finish/winner/tie detection, undo round, extra round flow.
- Data access tests or SQL checks for RLS policies (host-only writes, community isolation, join-by-code RPC constraints).
- Manual PWA checks: installable manifest, app shell offline fallback, install prompt/standalone display.
- Mobile viewport checks 360–430px width; no horizontal overflow on scoreboard/input.
- Build/lint/typecheck pass; migration applies to linked Supabase project.
