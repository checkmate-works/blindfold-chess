# Blindfold Chess Monorepo

pnpm + Turborepo: `apps/web` (Next.js), `apps/mobile` (Expo), shared code in
`packages/`. Each app and some packages have their own `CLAUDE.md`, which
loads when you work in that directory. A feature's Japanese name is greppable:
its `page.tsx` or module TSDoc starts with `Feature Name (日本語名)`.

## Checks

- **Before a commit on a work branch: `pnpm check:changed`.** It runs lint,
  typecheck and test for the packages the branch changed since it left
  `main` and for the packages depending on them, each in full, and falls
  back to everything when a root-level file such as the lockfile changed.
  Not the bare `pnpm lint` / `typecheck` / `test`: the full `apps/web` suite
  and typecheck take minutes each and are rarely what a commit needs.
- **Before asking for a merge into `main`: merge `main` into the branch, then
  `pnpm check:all`** (every package, then the PostgreSQL tests when the local
  Supabase is up). The same applies to an integration branch before it is
  handed over. A git hook runs `check:all` again on the merged tree when the
  merge into `main` is recorded; after a pass on an up-to-date branch that is
  a replay from Turborepo's cache and takes seconds, otherwise up to about
  nine minutes, so give the `git merge` command a timeout that long.
- Read the summary the scripts end with: it names what did not run (the
  PostgreSQL tests when nothing listens on the local database port; build,
  E2E and mutation tests always). Report that with the result.
- `--no-verify` on a merge into `main` skips the gate and needs the user's
  yes, like pushing a branch.
- Run a check and a `git commit` one after the other, never side by side:
  lint-staged stashes and rewrites files in the working tree during a commit.

## Rules no check enforces

Everything else that must hold is a lint rule or a test whose failure message
says what to do; this list is what is left.

- **`packages/` stays platform-independent.** No Next.js, DOM, React Native
  or Expo APIs in a package; adapt in the app, or through conditional
  `exports` as `packages/icons` does.
- **Colours are defined once, in `@blindfold-chess/ui`.** Neither app writes
  a colour literal: web uses the CSS-variable utilities (`text-foreground`,
  not `text-gray-800`), mobile reads `useTheme().colors`.
- **Comments are self-contained.** A reader understands a comment without
  opening anything else: put the reasoning in the comment (or in TSDoc on the
  declaration it constrains), not behind "see BLINDFOLD-CHESS-WEB-5N". A link
  may follow the explanation as evidence code cannot show (it happened in
  production, how often), or stand alone as a forward pointer
  (`Tracking: GitHub issue #89`). Name tests and constants for the behaviour,
  not the ticket.
- **`specs/` is scaffolding.** Delete a feature's spec directory in the
  branch that finishes it. First move what code cannot re-derive (external
  platform behaviour, options deliberately not taken) into TSDoc beside the
  code, and any unbuilt phase into a GitHub issue that stands on its own.
  Build steps, checklists and file-path tables are dropped, not moved.
- **A mobile version sent to App Store review is tagged `mobile@<version>`**
  on its build's commit (`apps/mobile/README.md`, Versions and tags). Check
  the tag, unasked, when a TestFlight submission finishes (the `tag:` lines
  of `testflight:status`), before raising `version` in `app.json` (the
  previous released version must have its tag), and when the user says a
  version was submitted, approved or released. Creating, pushing, moving or
  deleting a tag each needs the user's yes, like pushing a branch.
