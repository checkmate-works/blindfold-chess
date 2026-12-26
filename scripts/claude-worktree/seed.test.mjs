// Run with: node --test scripts/claude-worktree/
// Every case builds a throwaway repository; nothing of the real checkout is read.

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const SEED = join(dirname(fileURLToPath(import.meta.url)), "seed.mjs");

function write(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}

function makeRepo(t, { include, settings }) {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), "worktree-seed-")));
  t.after(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync(
      "git",
      [
        "-C",
        repo,
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.invalid",
        ...args,
      ],
      {
        stdio: "pipe",
      },
    );
  git("init", "-q", "-b", "main");
  write(repo, ".gitignore", ".claude/worktrees/\n");
  write(repo, "apps/web/.gitignore", ".env.local\nengines/\npublic/gen.*\n");
  write(repo, "apps/web/README.md", "tracked\n");
  write(repo, "apps/web/public/keep.txt", "tracked\n");
  write(repo, "notes.txt", "tracked\n");
  if (include !== undefined) write(repo, ".worktreeinclude", include);
  if (settings !== undefined)
    write(repo, ".claude/settings.json", JSON.stringify(settings));
  git("add", "-A");
  git("commit", "-q", "-m", "init");
  // Gitignored, so absent from a fresh worktree.
  write(repo, "apps/web/.env.local", "SECRET=1\n");
  write(repo, "apps/web/public/gen.js", "generated\n");
  write(repo, "apps/web/engines/maia/model", "model\n");
  // Untracked but NOT ignored.
  write(repo, "scratch.txt", "scratch\n");
  return { repo, git };
}

function runHook(cwd, command) {
  return spawnSync("node", [SEED], {
    input: JSON.stringify({
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      cwd,
      tool_input: { command },
    }),
    encoding: "utf8",
  });
}

const ADD = "git worktree add .claude/worktrees/a -b a main";

test("copies gitignored files named in .worktreeinclude and links symlinkDirectories", (t) => {
  const { repo, git } = makeRepo(t, {
    include:
      "# comment\n/apps/web/.env.local\n/apps/web/public/gen.js\n/notes.txt\n/scratch.txt\n",
    settings: { worktree: { symlinkDirectories: ["apps/web/engines"] } },
  });
  git("worktree", "add", "-q", ".claude/worktrees/a", "-b", "a", "main");
  const wt = join(repo, ".claude/worktrees/a");

  const result = runHook(repo, ADD);
  assert.equal(result.status, 0);
  assert.equal(
    readFileSync(join(wt, "apps/web/.env.local"), "utf8"),
    "SECRET=1\n",
  );
  assert.ok(existsSync(join(wt, "apps/web/public/gen.js")));
  assert.ok(lstatSync(join(wt, "apps/web/engines")).isSymbolicLink());
  assert.ok(existsSync(join(wt, "apps/web/engines/maia/model")));
  // Matching the pattern is not enough: the file must be gitignored too.
  assert.ok(!existsSync(join(wt, "scratch.txt")));
  // The report names files; it never carries their contents.
  const context = JSON.parse(result.stdout).hookSpecificOutput
    .additionalContext;
  assert.match(context, /apps\/web\/\.env\.local/);
  assert.doesNotMatch(result.stdout + result.stderr, /SECRET/);
});

test("never overwrites a file the worktree already has, and is silent on a second run", (t) => {
  const { repo, git } = makeRepo(t, { include: "/apps/web/.env.local\n" });
  git("worktree", "add", "-q", ".claude/worktrees/a", "-b", "a", "main");
  const wt = join(repo, ".claude/worktrees/a");
  write(wt, "apps/web/.env.local", "MINE=1\n");

  const result = runHook(repo, ADD);
  assert.equal(
    readFileSync(join(wt, "apps/web/.env.local"), "utf8"),
    "MINE=1\n",
  );
  assert.equal(result.stdout, "");
});

test("a path without a leading slash is anchored to the root, as Orca needs it written", (t) => {
  const { repo, git } = makeRepo(t, { include: "apps/web/.env.local\n" });
  write(repo, "apps/web/nested/apps/web/.env.local", "NESTED=1\n");
  git("worktree", "add", "-q", ".claude/worktrees/a", "-b", "a", "main");
  const wt = join(repo, ".claude/worktrees/a");

  runHook(repo, ADD);
  assert.equal(
    readFileSync(join(wt, "apps/web/.env.local"), "utf8"),
    "SECRET=1\n",
  );
  assert.ok(!existsSync(join(wt, "apps/web/nested")));
});

test("a path that names a directory copies the files in it", (t) => {
  const { repo, git } = makeRepo(t, { include: "apps/web/engines\n" });
  git("worktree", "add", "-q", ".claude/worktrees/a", "-b", "a", "main");

  runHook(repo, ADD);
  assert.ok(
    existsSync(join(repo, ".claude/worktrees/a/apps/web/engines/maia/model")),
  );
});

test("glob patterns work, and nothing is copied into a symlinked directory", (t) => {
  const { repo, git } = makeRepo(t, {
    include: "gen.*\n/apps/web/engines/maia/model\n",
    settings: { worktree: { symlinkDirectories: ["apps/web/engines"] } },
  });
  git("worktree", "add", "-q", ".claude/worktrees/a", "-b", "a", "main");
  const wt = join(repo, ".claude/worktrees/a");

  runHook(wt, `cd ${repo} && ${ADD}`); // cwd inside a linked worktree still finds the main checkout
  assert.ok(existsSync(join(wt, "apps/web/public/gen.js")));
  assert.ok(lstatSync(join(wt, "apps/web/engines")).isSymbolicLink());
});

test("does nothing for other commands and for worktrees outside .claude/worktrees", (t) => {
  const { repo, git } = makeRepo(t, { include: "/apps/web/.env.local\n" });
  git("worktree", "add", "-q", ".claude/worktrees/a", "-b", "a", "main");
  const outside = realpathSync(
    mkdtempSync(join(tmpdir(), "worktree-seed-out-")),
  );
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  git("worktree", "add", "-q", join(outside, "b"), "-b", "b", "main");

  runHook(repo, "git worktree list");
  assert.ok(!existsSync(join(repo, ".claude/worktrees/a/apps/web/.env.local")));

  runHook(repo, ADD);
  assert.ok(existsSync(join(repo, ".claude/worktrees/a/apps/web/.env.local")));
  assert.ok(!existsSync(join(outside, "b/apps/web/.env.local")));
});

test("a repository without .worktreeinclude is left untouched", (t) => {
  const { repo, git } = makeRepo(t, {});
  git("worktree", "add", "-q", ".claude/worktrees/a", "-b", "a", "main");
  const result = runHook(repo, ADD);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "");
  assert.ok(!existsSync(join(repo, ".claude/worktrees/a/apps/web/.env.local")));
});
