#!/usr/bin/env node
/**
 * The repository's check entry points, behind `pnpm check:all` and the git
 * hooks in `.husky/`.
 *
 *   node scripts/check.mjs all         lint, typecheck and test in every package,
 *                                      then the PostgreSQL tests, the mobile
 *                                      web export smoke check, and
 *                                      `terraform fmt -check` on `infra/`;
 *                                      first, web's migration order against
 *                                      `refs/remotes/origin/main`
 *   node scripts/check.mjs changed     the same for the packages this branch
 *                                      changed and the packages depending on them
 *                                      (the web export check when `mobile` is
 *                                      among them), and the Terraform format
 *                                      check when the branch changed `infra/`;
 *                                      the migration order check when it
 *                                      changed `apps/web/drizzle/`
 *   node scripts/check.mjs push-gate   `all`, when a push updates `main` on the
 *                                      remote (the `pre-push` hook, which feeds
 *                                      it git's ref lines on stdin); the
 *                                      migration order is checked against the
 *                                      remote's `main` sha from those lines
 *
 * The modes take no further arguments on purpose. Claude Code's permission
 * list allows `pnpm check:all` and `pnpm check:changed` by exact match so that an agent can run it
 * unprompted; if the script forwarded extra arguments to turbo, the same
 * allowed name could be made to check less than it says (`--filter`,
 * `--dry`), so anything extra is an error instead.
 *
 * Results come from Turborepo's cache where the inputs are unchanged, and
 * the cache is shared between the main checkout and its worktrees. That is
 * what makes the push gate affordable: a `main` whose tree already passed
 * `check:all` (on the branch before it was merged, or on an earlier push
 * attempt) replays every task from cache in seconds.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { connect } from "node:net";
import { dirname, matchesGlob, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * The local Postgres port, read out of the module the web app takes it
 * from so that no second copy can drift. The source is matched as text:
 * importing the `.ts` file works in Node 24 but prints a module-type
 * warning on every run, because `apps/web` is not an ES-module package.
 */
function localDatabasePort() {
  const source = readFileSync(
    resolve(root, "apps/web/src/lib/local-supabase.ts"),
    "utf8",
  );
  const match = /LOCAL_SUPABASE_DB_PORT = (\d+);/.exec(source);
  if (!match)
    throw new Error(
      "LOCAL_SUPABASE_DB_PORT not found in apps/web/src/lib/local-supabase.ts",
    );
  return Number(match[1]);
}
const LOCAL_SUPABASE_DB_PORT = localDatabasePort();

/**
 * The branch that deploys when it is pushed, and so is checked in full
 * before a push updates it. Work branches are diffed against it too.
 */
const GATED_BRANCH = "main";

const TURBO_TASKS = ["lint", "typecheck", "test"];

/**
 * The environment for child processes. Git exports `GIT_DIR`,
 * `GIT_INDEX_FILE` and friends to a hook, pointing at the commit being
 * made; a test or tool that shells out to git from another directory would
 * otherwise operate on this repository's index.
 */
function childEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith("GIT_")) delete env[key];
  }
  return env;
}

function run(command, args) {
  console.log(`\n$ ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    env: childEnv(),
  });
  if (result.error) throw result.error;
  return result.status === 0;
}

function git(args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : null;
}

function localDatabaseIsUp() {
  return new Promise((done) => {
    const socket = connect({ host: "127.0.0.1", port: LOCAL_SUPABASE_DB_PORT });
    const finish = (up) => {
      socket.destroy();
      done(up);
    };
    socket.setTimeout(1000, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

/**
 * Runs the PostgreSQL tests when the local Supabase is listening, and says
 * so when it is not: "everything passed" has to name what did not run.
 * They are not required, because the stack is not always up where a push
 * happens and the gate must not push people towards `--no-verify`.
 */
async function runDatabaseTests() {
  if (!(await localDatabaseIsUp())) {
    return {
      ok: true,
      note: `NOT RUN: PostgreSQL tests (web test:db) — nothing listening on 127.0.0.1:${LOCAL_SUPABASE_DB_PORT}; start the local Supabase and run \`pnpm --filter web test:db\``,
    };
  }
  const ok = run("pnpm", ["--filter", "web", "test:db"]);
  return {
    ok,
    note: `${ok ? "passed" : "FAILED"}: PostgreSQL tests (web test:db)`,
  };
}

/**
 * Runs `terraform fmt -check` on `infra/` when terraform is on PATH, and
 * names it as not run when it is not. Like the PostgreSQL tests, a missing
 * tool must not stop a push (most of the people and agents working here
 * never touch Terraform and do not install it), and the summary must still
 * say what did not run.
 *
 * Only the format check runs here. `terraform validate` and `plan` stay in
 * CI (`.github/workflows/infra.yml`): validate needs `terraform init`, which
 * downloads the AWS provider over the network, and plan needs AWS
 * credentials, neither of which belongs in a push gate.
 */
function runInfraFormatCheck() {
  const probe = spawnSync("terraform", ["version"], {
    cwd: root,
    stdio: "ignore",
    env: childEnv(),
  });
  if (probe.error) {
    return {
      ok: true,
      note: "NOT RUN: terraform fmt (infra) — terraform is not on PATH; CI (.github/workflows/infra.yml) checks it",
    };
  }
  const ok = run("terraform", ["fmt", "-check", "-recursive", "infra"]);
  return {
    ok,
    note: `${ok ? "passed" : "FAILED"}: terraform fmt -check (infra)`,
  };
}

/**
 * Opens the mobile app's web export in headless Chromium and fails when a
 * screen throws or draws nothing (`apps/mobile/scripts/web-smoke.ts` says
 * why bundling alone does not catch it). It runs through turbo, so an
 * unchanged `mobile` replays from cache.
 *
 * Like the PostgreSQL tests, it is named as not run rather than failed when
 * Playwright's Chromium is not installed: the gate must not push anyone
 * towards `--no-verify` over a missing browser. The probe asks
 * playwright-core where it expects the browser, which honours
 * `PLAYWRIGHT_BROWSERS_PATH` (set in Claude's cloud sessions).
 */
function runMobileWebSmoke() {
  const probe = spawnSync(
    "node",
    [
      "-e",
      "process.exit(require('node:fs').existsSync(require('playwright-core').chromium.executablePath()) ? 0 : 1)",
    ],
    { cwd: resolve(root, "apps/mobile"), stdio: "ignore", env: childEnv() },
  );
  if (probe.status !== 0) {
    return {
      ok: true,
      note: "NOT RUN: mobile web export smoke check — Playwright's Chromium is not installed; run `pnpm --filter mobile exec playwright-core install chromium`, then `pnpm --filter mobile web-smoke`",
    };
  }
  const ok = run("pnpm", [
    "exec",
    "turbo",
    "run",
    "web-smoke",
    "--filter=mobile",
  ]);
  return {
    ok,
    note: `${ok ? "passed" : "FAILED"}: mobile web export smoke check (mobile web-smoke)`,
  };
}

/**
 * Checks that web's migrations are in an order Drizzle's migrator will run,
 * compared with the `main` that has been pushed (`baseRev`, or
 * `refs/remotes/origin/main` when none is given). The judgement is in
 * `apps/web/scripts/check-migration-order.ts`, run through tsx as a child
 * because this `.mjs` does not import the app's `.ts` files.
 *
 * The migrator runs only the journal entries whose `when` is greater than
 * the newest one the database has applied, so a migration that reaches
 * production with an older `when` is skipped without an error. What
 * production applied is a subset of the pushed `main`, so a migration newer
 * than everything there is newer than everything applied; and that
 * comparison needs neither production credentials nor anything but git, so
 * it runs on the author's machine before the work goes out. `push-gate`
 * passes the remote's sha, which git read from the remote just before the
 * hook ran; the other modes use the last-fetched `origin/main`, which can
 * be stale, but a push on top of a stale base is refused as
 * non-fast-forward and the gate then runs again against the exact sha.
 * It is not a unit test because git state is not an input to Turborepo's
 * cache: a replayed result would not notice that `origin/main` moved.
 *
 * Without a base commit (a clone that never fetched, or a remote sha this
 * repository does not have) it is named as not run rather than failed, for
 * the same reason as the PostgreSQL tests and the Terraform format check:
 * a missing prerequisite must not push anyone towards `--no-verify`, and
 * the summary still has to say what did not run. The build's own check
 * against the target database (`apps/web/scripts/migrate.ts`) still stands
 * behind every path to production.
 */
function runMigrationOrderCheck(baseRev) {
  const rev =
    baseRev ??
    git([
      "rev-parse",
      "--verify",
      "--quiet",
      `refs/remotes/origin/${GATED_BRANCH}`,
    ]);
  if (!rev) {
    return {
      ok: true,
      note: `NOT RUN: migration order (web) — refs/remotes/origin/${GATED_BRANCH} does not exist; run \`git fetch origin ${GATED_BRANCH}\`, then \`pnpm --filter web exec tsx scripts/check-migration-order.ts origin/${GATED_BRANCH}\``,
    };
  }
  if (git(["cat-file", "-e", `${rev}^{commit}`]) === null) {
    return {
      ok: true,
      note: `NOT RUN: migration order (web) — the base ${rev.slice(0, 9)} is not a commit in this repository; run \`git fetch origin ${GATED_BRANCH}\`, then \`pnpm --filter web exec tsx scripts/check-migration-order.ts origin/${GATED_BRANCH}\``,
    };
  }
  const ok = run("pnpm", [
    "--filter",
    "web",
    "exec",
    "tsx",
    "scripts/check-migration-order.ts",
    rev,
  ]);
  return {
    ok,
    note: `${ok ? "passed" : "FAILED"}: migration order against ${rev.slice(0, 9)} (web check-migration-order)`,
  };
}

/**
 * `baseRev` is the commit web's migration order is compared with; the push
 * gate passes the remote's sha, the `all` mode passes nothing, so that
 * `runMigrationOrderCheck` falls back to `origin/main`.
 */
async function checkAll(baseRev) {
  const notes = [];
  const migrationOrder = runMigrationOrderCheck(baseRev);
  notes.push(migrationOrder.note);
  const infra = runInfraFormatCheck();
  notes.push(infra.note);
  const turboOk = run("pnpm", ["exec", "turbo", "run", ...TURBO_TASKS]);
  notes.push(
    `${turboOk ? "passed" : "FAILED"}: ${TURBO_TASKS.join(", ")} in every package`,
  );
  if (!turboOk) return report(false, notes);

  const webSmoke = runMobileWebSmoke();
  notes.push(webSmoke.note);
  const database = await runDatabaseTests();
  notes.push(database.note);
  return report(
    migrationOrder.ok && infra.ok && webSmoke.ok && database.ok,
    notes,
  );
}

function report(ok, notes) {
  console.log("\ncheck summary");
  for (const note of notes) console.log(`  ${note}`);
  console.log(
    "  not covered by any mode: build, Playwright E2E, mutation tests, terraform validate and plan (CI runs them)",
  );
  return ok;
}

/**
 * Files outside `apps/` and `packages/` whose change cannot alter a lint,
 * typecheck or test result. Any other root-level change (the lockfile,
 * `turbo.json`, the shared ESLint config, `patches/`, a file nobody has
 * classified yet) makes `changed` check everything: guessing "harmless"
 * for an unknown file is the one mistake this mode must not make.
 * `scripts/` is here because the only script a test reads is declared as a
 * task input, which `packagesReadingAcrossBoundaries` picks up.
 * `infra/` is Terraform, which no package reads; the Terraform format check
 * below looks at it instead. It takes two globs because `**` does not match
 * a name starting with a dot (`infra/.gitignore`, `.terraform.lock.hcl`).
 */
const ROOT_FILES_WITHOUT_EFFECT = [
  "**/*.md",
  ".claude/**",
  ".github/**",
  ".husky/**",
  "infra/**",
  "infra/**/.*",
  "scripts/**",
  "LICENSE",
  ".gitignore",
  ".ignore",
  ".worktreeinclude",
];

/** What differs from `base`: committed, staged, unstaged and untracked files. */
function changedFilesSince(base) {
  const tracked = git(["diff", "--name-only", base]) ?? "";
  const untracked = git(["ls-files", "--others", "--exclude-standard"]) ?? "";
  return [...new Set(`${tracked}\n${untracked}`.split("\n").filter(Boolean))];
}

/**
 * Packages that read a changed file living outside themselves.
 *
 * `--filter=...[base]` selects a changed package and the packages that
 * depend on it through `package.json`. It cannot know that web's
 * `local-supabase.test.ts` reads `apps/mobile/src/auth/config.ts` as text:
 * a change there selects only `mobile`. Such reads are already declared
 * once, as `$TURBO_ROOT$/…` task inputs in the reading package's
 * `turbo.json` (they have to be, or the cache would not notice them), so
 * the same declarations are used here to add the reader to the run.
 */
function packagesReadingAcrossBoundaries(changedFiles) {
  const readers = [];
  for (const group of ["apps", "packages"]) {
    for (const entry of readdirSync(resolve(root, group), {
      withFileTypes: true,
    })) {
      const dir = resolve(root, group, entry.name);
      if (!entry.isDirectory() || !existsSync(resolve(dir, "turbo.json")))
        continue;
      const config = JSON.parse(
        readFileSync(resolve(dir, "turbo.json"), "utf8"),
      );
      const globs = TURBO_TASKS.flatMap(
        (task) => config.tasks?.[task]?.inputs ?? [],
      )
        .filter((input) => input.startsWith("$TURBO_ROOT$/"))
        .map((input) => input.slice("$TURBO_ROOT$/".length));
      if (
        changedFiles.some((file) =>
          globs.some((glob) => matchesGlob(file, glob)),
        )
      ) {
        readers.push(
          JSON.parse(readFileSync(resolve(dir, "package.json"), "utf8")).name,
        );
      }
    }
  }
  return readers;
}

/** The workspace packages a turbo run with these filters would cover. */
function packagesInScope(filters) {
  const result = spawnSync(
    "pnpm",
    ["exec", "turbo", "run", ...TURBO_TASKS, ...filters, "--dry=json"],
    {
      cwd: root,
      encoding: "utf8",
      env: childEnv(),
      maxBuffer: 256 * 1024 * 1024,
    },
  );
  if (result.status !== 0)
    throw new Error(`turbo --dry failed:\n${result.stderr}`);
  return JSON.parse(result.stdout).packages.filter((name) => name !== "//");
}

/**
 * Checks what this branch could have broken: every package changed since
 * the branch left `main` (uncommitted work included) and every package that
 * depends on one, each with its whole lint, typecheck and test. Whole
 * packages, not `vitest related`: that follows static imports only, and
 * measured here it missed `messages/parity.test.ts` for a change to
 * `messages/ja.json`, which the test reads with `readFileSync`.
 *
 * The comparison is against the merge base, not the tip of `main`:
 * `[main]` would also select everything `main` gained since the branch
 * was cut, which on an old branch is most of the repository. How the
 * branch combines with those newer commits is the push gate's question.
 */
async function checkChanged() {
  const base = git(["merge-base", GATED_BRANCH, "HEAD"]);
  if (!base) throw new Error(`no merge base between ${GATED_BRANCH} and HEAD`);
  const changedFiles = changedFilesSince(base);
  if (changedFiles.length === 0) {
    console.log(
      `Nothing differs from ${GATED_BRANCH} (${base.slice(0, 9)}); nothing to check.`,
    );
    return true;
  }

  const unclassified = changedFiles.filter(
    (file) =>
      !/^(apps|packages)\/[^/]+\//.test(file) &&
      !ROOT_FILES_WITHOUT_EFFECT.some((glob) => matchesGlob(file, glob)),
  );
  if (unclassified.length > 0) {
    console.log(
      `Changed outside the packages, so everything is checked: ${unclassified.join(", ")}`,
    );
    return checkAll();
  }

  // Before the early return below: a branch that changed only `infra/`
  // affects no package but still gets its format check, and the migration
  // order check does not depend on which packages turbo selects.
  const notes = [];
  let migrationOrderOk = true;
  if (changedFiles.some((file) => file.startsWith("apps/web/drizzle/"))) {
    const migrationOrder = runMigrationOrderCheck();
    notes.push(migrationOrder.note);
    migrationOrderOk = migrationOrder.ok;
  }
  let infraOk = true;
  if (changedFiles.some((file) => file.startsWith("infra/"))) {
    const infra = runInfraFormatCheck();
    notes.push(infra.note);
    infraOk = infra.ok;
  }

  const filters = [
    `--filter=...[${base}]`,
    ...packagesReadingAcrossBoundaries(changedFiles).map(
      (name) => `--filter=${name}`,
    ),
  ];
  const packages = packagesInScope(filters);
  if (packages.length === 0) {
    console.log(
      "No package is affected by the changed files; nothing to check.",
    );
    return notes.length === 0
      ? true
      : report(migrationOrderOk && infraOk, notes);
  }

  const turboOk = run("pnpm", [
    "exec",
    "turbo",
    "run",
    ...TURBO_TASKS,
    ...filters,
  ]);
  notes.push(
    `${turboOk ? "passed" : "FAILED"}: ${TURBO_TASKS.join(", ")} in ${packages.join(", ")}`,
  );
  let webSmokeOk = true;
  if (turboOk && packages.includes("mobile")) {
    const webSmoke = runMobileWebSmoke();
    notes.push(webSmoke.note);
    webSmokeOk = webSmoke.ok;
  }
  if (turboOk && packages.includes("web")) {
    const database = await runDatabaseTests();
    notes.push(database.note);
    if (!database.ok) return report(false, notes);
  }
  notes.push(
    `not checked here: the other packages, and this branch combined with newer ${GATED_BRANCH} (pnpm check:all, and the push gate, cover both)`,
  );
  return report(migrationOrderOk && infraOk && turboOk && webSmokeOk, notes);
}

const NO_COMMIT = /^0+$/;

/**
 * The gate in front of a deploy. A push of `main` to the remote is what
 * releases (Vercel builds production from it), so that is where the full
 * check runs; merges into the local `main` are left free, because they are
 * frequent and several of them usually go out in one push.
 *
 * Git hands `pre-push` one line per ref on stdin:
 * `<local ref> <local sha> <remote ref> <remote sha>`. Only a line whose
 * remote ref is `main`, and which sends a commit the remote does not
 * already have there, is gated; a deletion carries an all-zero local sha.
 *
 * The check runs on this checkout's working tree, not on the pushed commit
 * itself: building a separate tree would need its own `node_modules`. So
 * the push is refused unless the working tree is exactly that commit (HEAD
 * is it and `git status` is empty, untracked files included, since Turborepo
 * hashes those and tests can read them). Pushing `main` from a clean main
 * checkout, the usual way, always meets this.
 */
async function pushGate() {
  const input = readFileSync(0, "utf8");
  const pushed = input
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter(
      ([, localSha, remoteRef, remoteSha]) =>
        remoteRef === `refs/heads/${GATED_BRANCH}` &&
        localSha &&
        !NO_COMMIT.test(localSha) &&
        localSha !== remoteSha,
    )
    .map(([, localSha, , remoteSha]) => ({ localSha, remoteSha }));
  if (pushed.length === 0) return true;

  const sha = pushed[0].localSha;
  // The remote's `main` as git read it just before this hook ran: the exact
  // base for the migration order check. All zeros means the remote has no
  // `main` yet; then the check falls back to `origin/main`.
  const remoteSha = pushed[0].remoteSha;
  const baseRev =
    remoteSha && !NO_COMMIT.test(remoteSha) ? remoteSha : undefined;
  const head = git(["rev-parse", "HEAD"]);
  const dirty = git(["status", "--porcelain"]);
  if (head !== sha || dirty !== "") {
    console.error(
      [
        `Push to ${GATED_BRANCH} refused: the check runs on this working tree, and it is not the commit being pushed.`,
        head !== sha
          ? `  HEAD is ${head?.slice(0, 9)}, the push sends ${sha.slice(0, 9)}.`
          : `  The working tree has changes or untracked files:\n${dirty}`,
        `  Push from a checkout of ${GATED_BRANCH} with a clean working tree.`,
      ].join("\n"),
    );
    return false;
  }

  console.log(
    `Pushing ${GATED_BRANCH} (${sha.slice(0, 9)}): checking it in full before it deploys.`,
  );
  return checkAll(baseRev);
}

const modes = { all: checkAll, changed: checkChanged, "push-gate": pushGate };
const [mode, ...extra] = process.argv.slice(2);
if (!Object.hasOwn(modes, mode) || extra.length > 0) {
  console.error(
    `usage: node scripts/check.mjs <${Object.keys(modes).join("|")}>  (no other arguments)`,
  );
  process.exit(2);
}
process.exit((await modes[mode]()) ? 0 : 1);
