#!/usr/bin/env node
/**
 * The repository's check entry points, behind `pnpm check:all` and the git
 * hooks in `.husky/`.
 *
 *   node scripts/check.mjs all         lint, typecheck and test in every package,
 *                                      then the PostgreSQL tests
 *   node scripts/check.mjs merge-gate  `all`, but only when HEAD is `main`
 *
 * The modes take no further arguments on purpose. Claude Code's permission
 * list allows `pnpm check:all` by exact match so that an agent can run it
 * unprompted; if the script forwarded extra arguments to turbo, the same
 * allowed name could be made to check less than it says (`--filter`,
 * `--dry`), so anything extra is an error instead.
 *
 * Results come from Turborepo's cache where the inputs are unchanged, and
 * the cache is shared between the main checkout and its worktrees. That is
 * what makes the merge gate affordable: a branch that already passed
 * `check:all` on top of the current `main` merges to an identical tree, and
 * the gate replays every task from cache in seconds.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The local Postgres port, read out of the module the web app takes it
 * from so that no second copy can drift. The source is matched as text:
 * importing the `.ts` file works in Node 24 but prints a module-type
 * warning on every run, because `apps/web` is not an ES-module package.
 */
function localDatabasePort() {
  const source = readFileSync(resolve(root, 'apps/web/src/lib/local-supabase.ts'), 'utf8');
  const match = /LOCAL_SUPABASE_DB_PORT = (\d+);/.exec(source);
  if (!match) throw new Error('LOCAL_SUPABASE_DB_PORT not found in apps/web/src/lib/local-supabase.ts');
  return Number(match[1]);
}
const LOCAL_SUPABASE_DB_PORT = localDatabasePort();

/** The branch whose merges are checked in full before they are recorded. */
const GATED_BRANCH = 'main';

const TURBO_TASKS = ['lint', 'typecheck', 'test'];

/**
 * The environment for child processes. Git exports `GIT_DIR`,
 * `GIT_INDEX_FILE` and friends to a hook, pointing at the commit being
 * made; a test or tool that shells out to git from another directory would
 * otherwise operate on this repository's index.
 */
function childEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('GIT_')) delete env[key];
  }
  return env;
}

function run(command, args) {
  console.log(`\n$ ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', env: childEnv() });
  if (result.error) throw result.error;
  return result.status === 0;
}

function git(args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : null;
}

function localDatabaseIsUp() {
  return new Promise((done) => {
    const socket = connect({ host: '127.0.0.1', port: LOCAL_SUPABASE_DB_PORT });
    const finish = (up) => {
      socket.destroy();
      done(up);
    };
    socket.setTimeout(1000, () => finish(false));
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
  });
}

/**
 * Runs the PostgreSQL tests when the local Supabase is listening, and says
 * so when it is not: "everything passed" has to name what did not run.
 * They are not required, because the stack is not always up where a merge
 * happens and the gate must not push people towards `--no-verify`.
 */
async function runDatabaseTests() {
  if (!(await localDatabaseIsUp())) {
    return {
      ok: true,
      note: `NOT RUN: PostgreSQL tests (web test:db) — nothing listening on 127.0.0.1:${LOCAL_SUPABASE_DB_PORT}; start the local Supabase and run \`pnpm --filter web test:db\``,
    };
  }
  const ok = run('pnpm', ['--filter', 'web', 'test:db']);
  return { ok, note: `${ok ? 'passed' : 'FAILED'}: PostgreSQL tests (web test:db)` };
}

async function checkAll() {
  const notes = [];
  const turboOk = run('pnpm', ['exec', 'turbo', 'run', ...TURBO_TASKS]);
  notes.push(`${turboOk ? 'passed' : 'FAILED'}: ${TURBO_TASKS.join(', ')} in every package`);
  if (!turboOk) return report(false, notes);

  const database = await runDatabaseTests();
  notes.push(database.note);
  return report(database.ok, notes);
}

function report(ok, notes) {
  console.log('\ncheck summary');
  for (const note of notes) console.log(`  ${note}`);
  console.log('  not covered by any mode: build, Playwright E2E, mutation tests');
  return ok;
}

async function mergeGate() {
  const branch = git(['symbolic-ref', '--short', '-q', 'HEAD']);
  if (branch !== GATED_BRANCH) return true;
  console.log(
    `Merging into ${GATED_BRANCH}: checking the merged tree in full before the commit is recorded.`,
  );
  return checkAll();
}

const modes = { all: checkAll, 'merge-gate': mergeGate };
const [mode, ...extra] = process.argv.slice(2);
if (!Object.hasOwn(modes, mode) || extra.length > 0) {
  console.error(`usage: node scripts/check.mjs <${Object.keys(modes).join('|')}>  (no other arguments)`);
  process.exit(2);
}
process.exit((await modes[mode]()) ? 0 : 1);
