# Blindfold Chess Monorepo

pnpm + Turborepo: `apps/web` (Next.js), `apps/mobile` (Expo), shared code in
`packages/`. Each app and some packages have their own `CLAUDE.md`, which
loads when you work in that directory. A feature's Japanese name is greppable:
its `page.tsx` or module TSDoc starts with `Feature Name (日本語名)`.

## Rules no check enforces

Everything else that must hold is a lint rule or a test whose failure message
says what to do; this list is what is left.

- **`packages/` stays platform-independent.** No Next.js, DOM, React Native
  or Expo APIs in a package; adapt in the app, or through conditional
  `exports` as `packages/icons` does.
- **Colours are defined once, in `@blindfold-chess/ui`.** Neither app writes
  a colour literal: web uses the CSS-variable utilities (`text-foreground`,
  not `text-gray-800`), mobile reads `useTheme().colors`.
- **Comments explain; external references only cite.** A comment makes its
  point without the reader opening anything else: Sentry issues, GitHub
  issues and `SPEC*.md` (gitignored) all go silent while the comment still
  reads fine. A reference may follow a complete explanation as the source for
  what code cannot re-derive (that it happened in production, where, how
  often; the model is the TSDoc of `isReasonlessTeardownRejection` in
  `apps/web/src/lib/sentry/client-event-filters.ts`), or stand alone as a
  forward pointer (`Tracking: GitHub issue #89`). It never replaces the
  explanation ("see BLINDFOLD-CHESS-WEB-5N for why"): move the reasoning into the
  comment, or into TSDoc on the declaration it constrains. Name tests and
  constants for the behaviour, not the ticket.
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
