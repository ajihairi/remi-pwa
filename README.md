# Remi Score Keeper PWA

Mobile-first installable PWA for keeping score in Remi card games: pass-and-play
local games, online rooms joined by 6-character code, optional community
rosters, and per-community leaderboards.

## Screenshots

| Home | Setup game (Aturan Peuncit) | Skor Peuncit |
| --- | --- | --- |
| <img src="docs/screenshots/01-home.png" width="220" alt="Home Meja Remi" /> | <img src="docs/screenshots/02-setup-peuncit.png" width="220" alt="Setup game dengan toggle Aturan Peuncit" /> | <img src="docs/screenshots/03-scoreboard-peuncit.png" width="220" alt="Scoreboard dengan Peuncit reset" /> |

| Finish + Rematch pemain sama | History |
| --- | --- |
| <img src="docs/screenshots/04-finished-rematch.png" width="220" alt="Layar finish dengan tombol game selanjutnya pemain sama" /> | <img src="docs/screenshots/05-history.png" width="220" alt="Riwayat game" /> |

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
- **Aturan Peuncit (optional)** — after each round, a player whose
  previous-round effective total was already ≥ 100 and who is strictly
  overtaken by another player (ties excluded) is reset to 0. Players below
  100 before the round only become eligible from the next round. Resets are
  stored as `round_resets`, applied atomically in `submit_round`, cascade on
  undo, and count toward final totals/leaderboard.
- **Rematch** — finished screen has “Game selanjutnya — pemain sama” to create
  the next game with the same players, roster mappings, community, and settings
  (scores reset; online gets a fresh lobby/join code).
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
   - `20261221040000_peuncit.sql` — `games.peuncit_enabled`, `round_resets`
     table/RLS, and updated `submit_round` / `finish_game` effective totals.
   - `20261221050000_rematch.sql` — atomic `rematch_game` RPC for same-player
     next games.
   - `20261221060000_peuncit_prev_round.sql` — Peuncit eligibility uses the
     previous-round effective total ≥ 100.

   Enable **Anonymous sign-ins** in Supabase Auth (Dashboard > Authentication >
   Providers, or Management API) so guests and joiners get a stable `auth.uid`.
   Only publishable env keys belong in the client.

4. Run the dev server:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

## Deploy ke Cloudflare Pages (`pages.dev`)

Branch production Cloudflare: `site/remikopjan`. Konfigurasi memakai
`@cloudflare/next-on-pages` + `wrangler.toml` (`nodejs_compat`).

```bash
npm run pages:build
npm run pages:deploy
```

Build command Cloudflare Pages (Git integration): `npm run pages:build`
(atau `npx @cloudflare/next-on-pages@1`), output directory
`.vercel/output/static`, env build `NEXT_PUBLIC_SUPABASE_URL` dan
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Semua route server sudah memakai
Edge Runtime (`export const runtime = 'edge'`).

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
