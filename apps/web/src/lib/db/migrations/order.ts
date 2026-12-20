/**
 * Migration ordering: the checks that keep Drizzle's migrator from silently
 * skipping a migration, and the one way to fix a violation.
 *
 * ## How the migrator chooses what to run
 *
 * `scripts/migrate.ts` (the Vercel build's `prebuild`) applies migrations
 * with drizzle-orm's `migrate()`. It does not compare sets. It reads the ONE
 * row of `drizzle.__drizzle_migrations` with the largest `created_at` and runs
 * every journal entry whose `when` is greater than that value; `created_at`
 * of each row it writes is that entry's `when`. Whether a particular
 * migration has run is never looked up.
 *
 * So a migration whose `when` is not newer than the newest one already
 * applied is skipped without an error: branch A generates `a` (when=10),
 * branch B generates `b` (when=20), `b` reaches production first, and when
 * `a` is merged later the build succeeds, `a` never runs, and production's
 * schema quietly differs from the code that expects it. A shared local
 * Supabase stack hits the same case whenever another worktree has applied a
 * newer migration first.
 *
 * The invariant that rules this out: every journal entry not yet applied to
 * the target database has a `when` greater than the largest `created_at`
 * there.
 *
 * ## Three layers, each comparing against something different
 *
 * - Layer 1, files only (unit tests, `journal-invariants.test.ts` and
 *   `schema-snapshot-drift.test.ts`): the journal, the SQL files and the
 *   snapshots agree; `when` never goes backwards in journal order
 *   ({@link entriesBelowRunningMax}); the snapshot chain is unbroken; the
 *   latest snapshot equals the schema. These cannot see what is deployed: if
 *   A resolves the merge conflict above by putting `a` before `b`, the journal
 *   is monotonic again and every file check passes while production still
 *   skips `a`.
 * - Layer 2, against the pushed `main` (`scripts/check-migration-order.ts`,
 *   run by `check:*` and before a push): an entry not in `main`'s journal
 *   must be newer than every entry there, and an entry's `when` never
 *   changes ({@link compareWithBase}). What production has applied is a subset
 *   of the pushed `main`, so newer than `main` means newer than production —
 *   decided on the author's machine without production credentials.
 * - Layer 3, against the target database (`scripts/migrate.ts`, before
 *   `migrate()`): the invariant itself ({@link planMigrationRun}). The build
 *   is the only place that sees the production database, and it covers every
 *   path a change takes to `main` (a local push, a merge on GitHub,
 *   `--no-verify`, a machine without the hooks). It runs before `migrate()`
 *   and applies nothing when it fails, so the database is untouched, the
 *   build fails and the previous deployment keeps serving. At the end of the
 *   run it checks that every journal entry has a row, which catches the
 *   migrator behaving differently from {@link planMigrationRun}.
 *
 * ## Options not taken
 *
 * - Warning and letting the build pass: code that expects the missing schema
 *   would ship to production.
 * - A set-based migrator of our own that applies whatever is missing: it
 *   would apply migrations to production in an order no one ever ran
 *   locally, and the snapshot chain would stay forked, so the next
 *   `drizzle-kit generate` would emit the other branch's changes again.
 *   (Only the local database gets that, through
 *   `pnpm db:run-migrate --apply-skipped`.)
 * - Deciding "applied" by the SQL file's hash: applied migrations have been
 *   edited after the fact (comments added, made idempotent, merged, removed),
 *   and on 2026-12-20 the stored hash for
 *   `20260320180000_ensure_parent_slug_on_chess_openings` did not match the
 *   current file in production. A hash check would fail on the current
 *   history, and the migrator itself never looks at the hash.
 *
 * The fix for every violation is the same — regenerate the migration on top
 * of `main` — and its wording lives only in {@link regenerateSteps}.
 *
 * Depends on nothing but `./journal` so that `tsx` scripts and the unit tests
 * can both import it.
 */
import type { JournalEntry } from './journal';

/**
 * Entries whose `when` is not greater than the largest `when` of every entry
 * before them in the journal.
 *
 * Compared with the running maximum, not the previous entry: one hand-edited
 * `when` that jumps ahead puts every later entry below it until the journal
 * catches up, and an adjacent comparison would report only the first.
 */
export function entriesBelowRunningMax(entries: JournalEntry[]): JournalEntry[] {
  const below: JournalEntry[] = [];
  let runningMax = -Infinity;
  for (const entry of entries) {
    if (entry.when <= runningMax) below.push(entry);
    runningMax = Math.max(runningMax, entry.when);
  }
  return below;
}

/** What layer 2 finds when it compares the local journal with the pushed `main`. */
export interface BaseComparison {
  /** Entries `base` lacks whose `when` is not greater than every `when` in `base`. */
  olderThanBase: JournalEntry[];
  /** Tags present in both whose `when` differs. */
  retimed: { tag: string; baseWhen: number; headWhen: number }[];
}

/**
 * Layer 2: compares `head` (the local journal) with `base` (the journal of
 * the pushed `main`).
 *
 * An entry that only `base` has is not a violation: the branch is merely
 * behind `main`. An empty `base` has nothing to be older than.
 */
export function compareWithBase(base: JournalEntry[], head: JournalEntry[]): BaseComparison {
  const baseWhenByTag = new Map(base.map((entry) => [entry.tag, entry.when]));
  const baseMax = base.reduce((max, entry) => Math.max(max, entry.when), -Infinity);
  const olderThanBase: JournalEntry[] = [];
  const retimed: BaseComparison['retimed'] = [];
  for (const entry of head) {
    const baseWhen = baseWhenByTag.get(entry.tag);
    if (baseWhen === undefined) {
      if (entry.when <= baseMax) olderThanBase.push(entry);
    } else if (baseWhen !== entry.when) {
      retimed.push({ tag: entry.tag, baseWhen, headWhen: entry.when });
    }
  }
  return { olderThanBase, retimed };
}

/** What `migrate()` will do with a journal against a database, split by outcome. */
export interface MigrationRunPlan {
  /** Not applied, and newer than every applied row: the migrator runs these. */
  willRun: JournalEntry[];
  /** Not applied, but not newer than the newest applied row: the migrator skips these without an error. */
  skipped: JournalEntry[];
}

/**
 * Layer 3: predicts what drizzle-orm's `migrate()` runs, given every
 * `created_at` in `drizzle.__drizzle_migrations` (`appliedWhens`).
 *
 * An entry counts as applied when a row carries its `when`. The migrator
 * itself keys on `created_at` alone, and the SQL hash is deliberately
 * ignored: applied migration files have been edited and removed afterwards as
 * a matter of course (on 2026-12-20 production's stored hash for
 * `20260320180000_ensure_parent_slug_on_chess_openings` no longer matched the
 * file), so a hash comparison would report migrations that did run. The same
 * choice means editing an applied file is not detected anywhere — production
 * never reruns it.
 *
 * The rest is split by the migrator's rule: it reads only the largest
 * `created_at` and runs entries whose `when` is greater, so an unapplied entry
 * at or below that value is `skipped`. A row the journal does not know still
 * counts toward that maximum. With no rows everything is `willRun`.
 *
 * `scripts/migrate.ts` refuses to call `migrate()` while `skipped` is not
 * empty, because a skipped migration leaves a build that succeeds against a
 * schema the code does not match. `migrator-contract.test.ts` runs the real
 * migrator on the same inputs to keep this prediction honest.
 */
export function planMigrationRun(
  entries: JournalEntry[],
  appliedWhens: number[]
): MigrationRunPlan {
  const applied = new Set(appliedWhens);
  const maxApplied = appliedWhens.reduce((max, when) => Math.max(max, when), -Infinity);
  const willRun: JournalEntry[] = [];
  const skipped: JournalEntry[] = [];
  for (const entry of entries) {
    if (applied.has(entry.when)) continue;
    if (entry.when > maxApplied) willRun.push(entry);
    else skipped.push(entry);
  }
  return { willRun, skipped };
}

/**
 * Where `scripts/migrate.ts` is applying migrations; decides which fix the
 * layer 3 failure message gives.
 *
 * - `production` / `preview`: `VERCEL_ENV` says so.
 * - `local`: no `VERCEL_ENV`, and the connection string names a loopback host
 *   on one of the local Supabase stack's ports.
 * - `other`: anything else (a remote database reached by hand).
 */
export type MigrationTarget = 'production' | 'preview' | 'local' | 'other';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

/**
 * Classifies the database a connection string points at. Only `local`
 * accepts `--apply-skipped`, so every doubt resolves away from `local`.
 *
 * - Any `VERCEL_ENV` rules `local` out, including values other than
 *   `production` and `preview` (`vercel env pull` writes `development` into
 *   `.env.local`): a process that carries Vercel's environment is not
 *   plainly the local stack.
 * - The host must be a loopback name spelled exactly, and the port must be
 *   one of `localPorts` (the local stack's Postgres and pooler ports). The
 *   host alone is not enough: an SSH tunnel or a database proxy also listens
 *   on a loopback address and forwards to a remote database, but not on
 *   those ports unless someone chose them on purpose.
 * - A connection string that does not parse as a URL, or that lists several
 *   hosts, is `other`.
 */
export function migrationTarget(
  connectionString: string,
  vercelEnv: string | undefined,
  localPorts: readonly number[]
): MigrationTarget {
  if (vercelEnv === 'production') return 'production';
  if (vercelEnv === 'preview') return 'preview';
  if (vercelEnv) return 'other';
  try {
    const url = new URL(connectionString);
    // WHATWG URL keeps the brackets of an IPv6 literal in `hostname`.
    const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
    return LOOPBACK_HOSTS.has(host) && localPorts.includes(Number(url.port)) ? 'local' : 'other';
  } catch {
    return 'other';
  }
}

const TIMESTAMP_PREFIX = /^(\d{14})_(.+)$/;

/** The `--name` a tag was generated with: the tag without its 14-digit timestamp. */
function migrationName(tag: string): string {
  return TIMESTAMP_PREFIX.exec(tag)?.[2] ?? tag;
}

/** The snapshot file a tag's migration wrote: its 14-digit timestamp + `_snapshot.json`. */
function snapshotFile(tag: string): string {
  const stamp = TIMESTAMP_PREFIX.exec(tag)?.[1] ?? tag.slice(0, 14);
  return `${stamp}_snapshot.json`;
}

/**
 * How to fix a migration that sits in the wrong place in time: regenerate it
 * on top of `main`. Every ordering failure (journal invariants, schema drift,
 * the comparison with `main`, the build-time check) ends its message with
 * this text, so the fix is written once.
 *
 * Regenerating is the only fix offered. Rewriting just the `when` puts the
 * entry in order, but when another migration landed in between, this
 * migration's snapshot was taken without the other side's changes, so the
 * next `drizzle-kit generate` emits those changes again. Merging `main` first
 * and generating again fixes the timestamp, the snapshot chain and the
 * snapshot's contents together.
 */
export function regenerateSteps(tags: string[]): string {
  const subject =
    tags.length === 0 ? 'the migration' : tags.length === 1 ? tags[0] : 'each of these migrations';
  const perTag = (render: (tag: string) => string) =>
    tags.length === 0 ? [render('<tag>')] : tags.map(render);
  const lines = [
    `How to fix: regenerate ${subject} on top of main, so that it gets a new timestamp and a snapshot that follows main's latest.`,
    "  1. Merge main into the work branch (or, if the migration is already on main, start a new branch from main). If apps/web/drizzle/meta/_journal.json conflicts, take main's side.",
    '  2. Delete the three artifacts of the migration (keep a copy of any SQL you wrote into the file by hand first):',
    ...perTag((tag) => `       apps/web/drizzle/${tag}.sql`),
    ...perTag((tag) => `       apps/web/drizzle/meta/${snapshotFile(tag)}`),
    "       and its entry in apps/web/drizzle/meta/_journal.json (already gone if you took main's side).",
    '  3. In apps/web, generate it again under the same name:',
    ...perTag(
      (tag) =>
        `       npx drizzle-kit generate --config drizzle.config.ts --name=${tag === '<tag>' ? '<name>' : migrationName(tag)}`
    ),
    '     For a hand-written migration with no schema change, add --custom and paste the copied SQL into the generated file.',
    '  4. Put the SQL you wrote by hand back into the new file.',
    '  5. A local database that already ran the old file fails on the new one with "already exists". Rebuild that database (apps/web/docs/local-development.md, "Rebuilding the local database"; the stack is shared, so do it from the main checkout).',
    '  6. Run pnpm check:changed.',
    'Rewriting only the "when" in the journal is not a fix: if another migration landed in between, this migration\'s snapshot does not contain that migration\'s changes, and the next drizzle-kit generate emits them again.',
  ];
  return lines.join('\n');
}

/**
 * Layer 3's failure message: names every migration the migrator would skip
 * and gives the fix for `target`.
 *
 * - `production` / `other`: nothing was applied; regenerate the migrations
 *   ({@link regenerateSteps}).
 * - `preview`: start the Supabase preview branch's database over by closing
 *   and reopening the pull request. It fails the
 *   build like production instead of applying out of order, because a
 *   Preview environment variable pointing at production by mistake is a
 *   possible misconfiguration, and no automatic path may apply migrations
 *   out of order there.
 * - `local`: the local stack is shared by every worktree, so another
 *   branch's newer migration being there first is normal;
 *   `pnpm db:run-migrate --apply-skipped` applies the skipped ones in place.
 *   Accepted only where {@link migrationTarget} answers `local`.
 */
export function describeSkipped(
  skipped: JournalEntry[],
  maxApplied: number,
  target: MigrationTarget
): string {
  const tags = skipped.map((entry) => entry.tag);
  const header = [
    `Drizzle's migrator would silently skip ${skipped.length} migration(s): it runs only journal entries whose "when" is greater than the largest created_at in drizzle.__drizzle_migrations (${maxApplied}).`,
    ...skipped.map((entry) => `  - ${entry.tag} (when ${entry.when})`),
    'Nothing was applied.',
  ];
  let fix: string[];
  switch (target) {
    case 'local':
      fix = [
        'This is the local database, which every worktree shares: another branch has applied a newer migration first.',
        'Apply the skipped migrations to this database, out of order, with:',
        '  pnpm db:run-migrate --apply-skipped',
        'If the migration is yours and main already has a newer one, it must also be regenerated before it is merged; pnpm check:changed says so.',
      ];
      break;
    case 'preview':
      fix = [
        'This is a Preview build: the pull request\'s Supabase preview branch database has already run a newer migration. Give the pull request a new, empty preview branch database: close the pull request and reopen it. Closing deletes the preview branch with its database, reopening creates a new one, and the build that follows migrates it from empty (apps/web/docs/preview-deployments.md, "Starting a preview database over").',
        'Migrations are never applied out of order here: a Preview build may be pointed at the production database by a misconfigured environment variable.',
        'If the migration is older than one already on main, regenerate it as well:',
        regenerateSteps(tags),
      ];
      break;
    case 'production':
      fix = [
        'The build fails and the previous deployment keeps serving; production schema is unchanged.',
        regenerateSteps(tags),
      ];
      break;
    case 'other':
      fix = [regenerateSteps(tags)];
      break;
  }
  return [...header, ...fix].join('\n');
}

/**
 * Layer 2's failure message, or `null` when `result` holds no violation.
 * `baseLabel` names what the journal was compared with (for example
 * `origin/main`).
 */
export function describeBaseViolations(result: BaseComparison, baseLabel: string): string | null {
  const { olderThanBase, retimed } = result;
  if (olderThanBase.length === 0 && retimed.length === 0) return null;
  const parts: string[] = [];
  if (retimed.length > 0) {
    parts.push(
      `These migrations have a different "when" than on ${baseLabel}:`,
      ...retimed.map((r) => `  - ${r.tag}: ${r.baseWhen} on ${baseLabel}, ${r.headWhen} here`),
      `Put back the "when" from ${baseLabel}. A database that already ran the migration recorded it under that value, and the migrator decides what has run by "when" alone: a new value makes it run the migration again or treat it as missing.`
    );
  }
  if (olderThanBase.length > 0) {
    parts.push(
      `These migrations are not on ${baseLabel} but are not newer than every migration there, so a database already migrated to ${baseLabel} (production) would skip them without an error:`,
      ...olderThanBase.map((entry) => `  - ${entry.tag} (when ${entry.when})`),
      regenerateSteps(olderThanBase.map((entry) => entry.tag))
    );
  }
  return parts.join('\n');
}
