# apps/web (Next.js App Router)

What follows cannot be read off the code and is not caught by a lint rule or
a test. The bans (`revalidatePath`, next-intl's client hooks,
`hover:underline`, chess.js) and the `"use server"` export rules are, and
their failure messages say what to do instead.

## Static rendering breaks silently

The content routes under `[locale]/` (content pages, learn, dojo, practice
tops, articles) are SSG/ISR, and nothing warns when one turns dynamic.

- `generateStaticParams` under `[locale]/` returns `locale` too (from
  `SUPPORTED_LOCALES`). Without it production throws "Page changed from static
  to dynamic at runtime", which `next dev` never shows.
- **No dynamic-API reads in the shared `[locale]` tree or in boundaries.** One
  `headers()` / `cookies()` in the always-mounted layout chain, or in a
  `loading.tsx`, `not-found.tsx` or Suspense fallback (prerendered into every
  route's shell), turns routes dynamic with no build warning; one read in
  `[locale]/not-found.tsx` once disabled static generation sitewide.
  - Boundaries on static routes are Client Components (`useParams` /
    `useTranslations`); on dynamic routes they may use
    `getLocaleFromPathnameHeader()` (its TSDoc has the decision table). Never
    `getLocale()` in a boundary: it misses the layout's `setRequestLocale()`
    and falls back to the default locale.
  - Auth-dependent UI on a static page is client-side through `useAuth`,
    never `getOptionalUser()` in a shared Server Component.
  - Viewer-independent reads for static pages use Drizzle `db` +
    `unstable_cache`, not `@/lib/supabase/server`, which reads cookies.
  - Server Components never read the CSP nonce: the inline bootstrap scripts
    are allowed by hash, and prerendered routes get a nonce-free CSP chosen by
    path in `src/proxy.ts`. Keep `src/lib/security/static-content-paths.ts`
    in sync with the build's `●` routes.

## Auth email templates in production

`supabase/config.toml` and `supabase/templates/` reach the local stack only;
nothing warns when production still sends the old email.

- After changing a template or a subject, `pnpm --filter web email:push`
  prints what differs in production, and `--apply` sends it. Both need
  `SUPABASE_ACCESS_TOKEN` (a personal access token) and
  `SUPABASE_PROJECT_REF`; without them, tell the user the command is due.
  `--apply` changes production, so it needs the user's yes.
- **Never `supabase config push`.** It replaces the hosted auth config with
  all of `config.toml`, including the local-only `site_url`
  (`http://chess.localhost:3100`) and redirect allow list, which breaks
  production sign-in and every link in these emails.

## Conventions

- **URL naming:** plural for a browsable collection (`/posts`, `/games`),
  singular for an activity, a personal section or a single page
  (`/practice`, `/mypage`, `/faq`). A singular section may hold plural
  collections when the containment is real (`/mypage/challenges`,
  `/dojo/ranks`), and drops segments it already implies
  (`/dojo/guides/5kyu`, not `/dojo/guides/ranks/5kyu`).
- **Barrel files:** `_components/index.ts` re-exports client-safe components
  only. A component that is `async` or imports a server-only module
  (`next/headers`, a value from `next-intl/server`, `@/lib/supabase/server`)
  is imported by its file path; otherwise a client component that imports
  the barrel fails the build. Type-only imports do not count.
- **Feature docs:** a feature's `page.tsx` TSDoc starts with
  `Feature Name (日本語名)`, which is what makes a Japanese term greppable,
  followed by `@description` and `@flow`. Leave out what the code already
  says.

## Where the rest is written down

Feature designs and operational notes live next to what they describe, so a
task loads only its own:

- Local Supabase stack, keys, migrations: `docs/local-development.md` (never
  `drizzle-kit push`; schema is `src/lib/db/schema/*.ts`, one file per domain)
- Deployment, Preview databases (Supabase Branching): `docs/deployment.md`,
  `docs/preview-deployments.md`
- AI engines, the Maia model file, the Vercel spending cap:
  `docs/ai-engines.md`; the cache-key rule for a new model version is on
  `ALLOWED_FILES` in `src/app/api/engines/maia/[file]/route.ts`
- Practice modules (練習の種類), the add-a-module checklist: TSDoc of
  `src/lib/practice/registry.ts`
- Belt ranks (段級位), adding a rank or a requirement type: TSDoc of
  `src/lib/db/rank-evaluation.ts`; definitions in `src/lib/db/data/ranks.ts`
- Moderation and audit log: `@design` TSDoc on `moderationActions` in
  `src/lib/db/schema/moderation.ts`
- Admin notifications (管理者通知: the inbox, its emails, adding a kind):
  design in the TSDoc of `adminNotifications`
  (`src/lib/db/schema/admin-notifications.ts`); the steps for a new kind in
  `src/lib/admin-notifications/kinds.ts`; operations in
  `docs/moderation-runbook.md`
- Content reports (通報) and terms acceptance (規約同意): design in the TSDoc
  of `contentReports` (`src/lib/db/schema/moderation.ts`) and
  `termsAcceptances` (`src/lib/db/schema/auth.ts`); operations in
  `docs/moderation-runbook.md`
- Text check of members' posts (投稿文の自動検査: what is flagged, why
  Violence is unused): module TSDoc of `src/lib/content/text-check.ts`; the
  daily budget in `text-check-budget.ts` beside it; operations in
  `docs/moderation-runbook.md`
- Kata / repertoire naming: `src/lib/repertoires/CLAUDE.md`
- Articles and the Tiptap editor: `src/app/admin/articles/CLAUDE.md`
- Game operation audit record (peeks / undos): module TSDoc of
  `src/lib/games/saved-game-types.ts`; invariants in
  `games/play/_hooks/use-move-operation-tracker.invariants.test.ts`
- The `redirect()`-under-Suspense hydration crash: `@knownIssue` TSDoc on
  `src/app/[locale]/(protected)/layout.tsx` (what was tried, what not to
  retry)
- CSP nonce regression on Next.js upgrades:
  `src/lib/security/csp-loading-chunk-nonce.test.ts`; the static-route list
  and the build route-table format in `src/lib/security/static-content-paths.ts`
- Open-source licenses page (`/licenses`): TSDoc of
  `scripts/bundle-licenses.ts` (`pnpm bundle-licenses` after a dependency
  change; `bundled-packages.test.ts` fails until it is re-run)
- Runtime verification (dev server, Playwright, seeding):
  `.claude/skills/verify/SKILL.md`
- Everything operational (auth, Stripe, SMTP, cron, erasure): `README.md` →
  `docs/*.md`

## `next dev` rewrites this file

`next dev` appends an agent-rules block — fenced by
`BEGIN:nextjs-agent-rules` / `END:nextjs-agent-rules` HTML comments — to this
file (written by `node_modules/next/dist/server/lib/generate-agent-files.js`).
It reappears after every `next dev`, so a dirty `CLAUDE.md` right after
starting the dev server is expected, not a stray edit. The generator finds the
block with a plain `indexOf` of the FIRST occurrence of the full marker
comment, so this file must never spell either marker out verbatim outside the
real block: prose that does becomes the "start of the block" and everything
from it down to the real block is deleted on the next `next dev` (reproduced
2026-08-07, when a bullet here quoted the opening marker and lost the two
sections below it).

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
