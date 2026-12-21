# Remi Score Keeper PWA

Mobile-first installable PWA for keeping score in Remi card games: pass-and-play
local games, online rooms joined by 6-character code, optional community
rosters, and per-community leaderboards.

## Features

- **Game setup** — 2–4 players, host plays or keeps score only, free numeric
  scores or multiples of 5, target score 500/1000/custom multiples of 500.
- **Local pass-and-play** — all player names are filled at setup and the game
  starts immediately.
- **Online lobby** — the host creates a room with a join code; non-host seats
  can be left open for joiners (no account required, guests use anonymous auth)
  and the host starts once 2..`max_players` seats are filled.
- **Scoreboard** — per-round score entry, undo last round, finish detection at
  target, tie dialog (shared win or one extra round), read-only realtime view
  for online participants.
- **Communities & leaderboard** — roster entries for players without accounts,
  optional roster linking/claiming, and per-community leaderboard ranked by
  wins, total points, then games played (negative points are preserved).
- **History** — finished/active game summaries for the signed-in host, with
  dates formatted in `Asia/Jakarta` (WIB).
- **PWA** — manifest, icons, app-shell service worker, and offline fallback page
  (`/offline`). Gameplay writes are online-first to Supabase.
- **Ads** — `<AdSlot />` is reserved for future AdSense use and renders nothing
  unless both `NEXT_PUBLIC_ADSENSE_CLIENT` and a slot ID are configured.

## Stack

Next.js 14 App Router, React 18, TypeScript, Tailwind CSS, Supabase Auth +
Postgres (RLS and SECURITY DEFINER RPCs), Vitest + Testing Library.

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Configure environment (copy `.env.example` to `.env.local` and fill in the
   Supabase project URL and publishable key):

   ```bash
   cp .env.example .env.local
   ```

   | Variable | Required | Purpose |
   | --- | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase publishable (anon) key, safe for the browser |
   | `NEXT_PUBLIC_ADSENSE_CLIENT` | No | AdSense client ID; ads stay hidden when unset |
   | `NEXT_PUBLIC_ADSENSE_SLOT` | No | Default AdSense slot; ads stay hidden when unset |

3. Link the Supabase project and apply migrations (requires Supabase CLI and
   project access; see `supabase/tests/README.md`):

   ```bash
   supabase link --project-ref <project-ref>
   supabase db push --linked --yes
   supabase migration list --linked
   ```

   Migrations in `supabase/migrations/`:

   - `20261221000000_init_remi.sql` — tables, RLS, RPCs, leaderboard view,
     realtime publication, and profile trigger.
   - `20261221010000_create_community_rpc.sql` — atomic registered-only
     community creation RPC.
   - `20261221030000_game_max_players.sql` — persists `games.max_players` (2–4)
     so online lobbies can start with open seats; join/start RPCs enforce it.

   Enable **Anonymous sign-ins** in Supabase Auth (Dashboard > Authentication >
   Providers, or Management API) so guests and joiners get a stable `auth.uid`.
   Only publishable env keys belong in the client.

4. Run the dev server:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

## PWA notes

- `public/manifest.webmanifest` and `public/icons/` provide the installable
  shell; `public/sw.js` caches the app shell and falls back to `/offline` when
  navigation fails.
- `ServiceWorkerRegister` registers the worker in production. Regenerate icons
  with `node scripts/generate-icons.mjs` if needed.
- Game data is read/written through Supabase while online; there is no offline
  write queue in v1.

## Testing & verification

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Hosted Supabase integration tests (RLS, RPCs, join/start limits, leaderboard)
use `.env.local` and run against the linked project:

```bash
node --env-file=.env.local ./node_modules/vitest/vitest.mjs run tests/integration
```

Integration tests create isolated anonymous sessions and rows; make sure the
migrations above are applied first. SQL RLS verification snippets live in
`supabase/tests/README.md`.

## Project layout

- `app/` — routes: home, `/game/new`, `/game/[id]`, `/join/[code]`,
  `/community`, `/leaderboard`, `/history`, `/login`, `/offline`.
- `components/` — mobile UI: setup wizard, scoreboard/lobby, community panels,
  leaderboard, history, nav, PWA registration, AdSlot.
- `lib/` — scoring domain logic, game validation/service/queries, join flow,
  leaderboard/history, community/auth services, Supabase clients.
- `supabase/migrations/` — database schema, RLS policies, RPCs.
- `tests/integration/` — hosted Supabase integration tests.
