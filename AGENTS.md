# Repo Rules — Remi PWA

## Branching & Release Flow

Production branches:
- `main` — general Remi app (Vercel production).
- `site/remikopjan` — Cloudflare Pages production for the Kopjan site (`remikopjan.pages.dev`).

Rules:
1. **Never commit directly to `main` or `site/remikopjan`.**
2. For every feature/fix/revision, branch out first from the latest `main` (or from `site/remikopjan` only when the change is Cloudflare-specific):
   - `feat/<short-slug>` for new features
   - `fix/<short-slug>` for bug fixes/revisions
3. Normal dev/revision: merge the branch into **both** `main` and `site/remikopjan`, then push both.
4. **Kopjan-only exception:** if the user explicitly asks for Kopjan-specific branding/content only, merge the branch into `site/remikopjan` **only** — do **not** merge it into `main`.
5. Delete the feature/fix branch after it has been merged and pushed.

## Deploy

- **Vercel:** deploy from `main`.
- **Cloudflare Pages:** deploy from `site/remikopjan`:
  - Build: `npm run pages:build`
  - Deploy: `npm run pages:deploy`
  - Output dir: `.vercel/output/static`
  - Env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

## Commits

- Conventional commits (`feat:`, `fix:`, `docs:`, `chore:`, `style:`).
- No AI co-author lines.
