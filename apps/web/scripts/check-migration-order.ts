/**
 * Migration order check against the pushed `main` (layer 2 of three).
 *
 *   pnpm --filter web exec tsx scripts/check-migration-order.ts <base rev>
 *
 * Compares this checkout's `drizzle/meta/_journal.json` with the one at
 * `<base rev>` and fails when
 *
 * - a migration the base does not have has a `when` that is not greater than
 *   every `when` in the base, or
 * - a migration both have has a different `when` here.
 *
 * Why it matters: the build's `prebuild` runs drizzle-orm's `migrate()`,
 * which reads only the largest `created_at` in
 * `drizzle.__drizzle_migrations` and runs the journal entries whose `when`
 * is greater. A migration that reaches `main` with an older `when` than one
 * production already applied is skipped without an error: the build
 * succeeds and only the schema is wrong.
 *
 * Why the journal alone cannot catch it: work happens on several laptops and
 * worktrees, and work branches are not pushed, so nobody can see at
 * generation time that a newer migration will reach production first.
 * Laptop A generates `a` (when=10), laptop B generates `b` (when=20), and
 * `b` is deployed first. A then merges `main` and resolves the journal
 * conflict by sorting by time: the journal reads [a, b], strictly
 * increasing, and once the snapshot chain is repaired every check on the
 * files alone passes, yet production (already at 20) skips `a`. Only a
 * comparison with what production has seen tells the two cases apart.
 *
 * Why the pushed `main` is the base: what production applied is a subset of
 * the pushed `main` (production builds from it), so a migration newer than
 * everything on the pushed `main` is newer than everything applied. Unlike
 * reading the production database, this needs no production credentials on
 * each laptop, and it runs on the author's own machine before the work goes
 * out: from `pnpm check:changed` (before merging into the local `main`) and
 * from the pre-push gate. The gate passes the remote's sha for `main`,
 * which git read from the remote just before calling the hook; the other
 * modes use `refs/remotes/origin/main`. It is a script, not a unit test,
 * because the git state is not an input to Turborepo's cache, so a cached
 * test result would not notice that `origin/main` moved.
 *
 * When the base is stale (`origin/main` not fetched lately), a migration
 * pushed from another machine is missing from it and this check can pass
 * wrongly. That is caught later: a push on top of a stale base is rejected
 * as non-fast-forward, and after the newer `main` is brought in, the push
 * gate runs this again against the exact remote sha. Layer 3, the build's
 * own comparison with the target database in `scripts/migrate.ts`, is the
 * only layer that covers every path to production.
 *
 * Run with `apps/web` as the working directory (`pnpm --filter web exec`
 * does that): the paths below are relative to it. Exit codes: 0 in order,
 * 1 a violation, 2 a usage error or a base rev that does not resolve.
 */
import { spawnSync } from 'node:child_process';

// By relative path, as the other build scripts import from src/
// (drizzle.config.ts, dev-seed.ts).
import { type JournalEntry, parseJournal, readJournal } from '../src/lib/db/migrations/journal';
import { compareWithBase, describeBaseViolations } from '../src/lib/db/migrations/order';

const JOURNAL_PATH = './drizzle/meta/_journal.json';

function gitOutput(args: string[]): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) throw result.error;
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/**
 * The journal at `rev`, or `[]` when that commit has no journal (a base from
 * before the first migration has nothing for a migration to be older than).
 *
 * Exits with 2 when `rev` does not name a commit, or when the commit lists
 * the journal but its contents cannot be read (a partial clone that has not
 * fetched the blob, for example). Either would otherwise look like an empty
 * base, against which every journal passes. "The commit has no journal" is
 * therefore asked of the commit's tree, not inferred from a failed read.
 */
function readBaseJournal(rev: string): { entries: JournalEntry[]; sha: string } {
  const resolved = gitOutput(['rev-parse', '--verify', '--quiet', `${rev}^{commit}`]);
  if (resolved.status !== 0) {
    console.error(
      `check-migration-order: ${rev} does not name a commit in this repository; fetch it first (git fetch origin main) or pass another rev.`
    );
    process.exit(2);
  }
  const sha = resolved.stdout.trim();
  // Paths given to ls-tree are relative to the working directory, like
  // JOURNAL_PATH itself.
  const listed = gitOutput(['ls-tree', '--name-only', sha, '--', JOURNAL_PATH]);
  if (listed.status !== 0) {
    console.error(
      `check-migration-order: cannot list ${JOURNAL_PATH} at ${sha.slice(0, 9)}: ${listed.stderr.trim()}`
    );
    process.exit(2);
  }
  if (listed.stdout.trim() === '') return { entries: [], sha };
  const shown = gitOutput(['show', `${sha}:${JOURNAL_PATH}`]);
  if (shown.status !== 0) {
    console.error(
      `check-migration-order: ${sha.slice(0, 9)} has ${JOURNAL_PATH} but it cannot be read: ${shown.stderr.trim()}`
    );
    process.exit(2);
  }
  return { entries: parseJournal(shown.stdout), sha };
}

function main(): number {
  const args = process.argv.slice(2);
  if (args.length !== 1 || args[0] === '') {
    console.error('usage: tsx scripts/check-migration-order.ts <base rev>  (run in apps/web)');
    return 2;
  }
  const rev = args[0];
  const base = readBaseJournal(rev);
  const head = readJournal('./drizzle');
  const shortSha = base.sha.slice(0, 9);
  // check.mjs passes a full sha (the remote's, or origin/main resolved);
  // then the short sha alone names the base, without repeating it.
  const baseLabel = /^[0-9a-f]{40}$/.test(rev) ? shortSha : `${rev} at ${shortSha}`;
  const message = describeBaseViolations(compareWithBase(base.entries, head), baseLabel);
  if (message !== null) {
    console.error(message);
    return 1;
  }
  console.log(
    `Migration order is consistent with ${baseLabel}: ${base.entries.length} migration(s) there, ${head.length} here.`
  );
  return 0;
}

process.exit(main());
