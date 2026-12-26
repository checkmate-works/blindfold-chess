#!/usr/bin/env node
// Seeds worktrees that were made with a plain `git worktree add`.
//
// Claude Code applies .worktreeinclude and worktree.symlinkDirectories only
// to worktrees it creates itself (claude --worktree, EnterWorktree, subagent
// isolation). A worktree an agent adds through Bash gets neither, so its dev
// server has no apps/web/.env.local. This script does the same two steps for
// those worktrees. It runs as a PostToolUse hook (.claude/settings.json), so
// the copy is done by the hook process: the agent never reads the files, and
// nothing here prints their contents.
//
// What it does, for every linked worktree under <main>/.claude/worktrees/:
//   - copies each file of the main checkout that matches .worktreeinclude AND
//     is gitignored (the same rule Claude Code uses), if the worktree has no
//     file there yet. An existing file is never overwritten.
//   - symlinks each worktree.symlinkDirectories entry to the main checkout,
//     if the worktree has nothing there and the parent directory exists.
//
// Worktrees elsewhere (another tool's, /tmp) are left alone: this hook fires
// on a Claude session's command, and those are not that session's to fill.
//
// Usage:
//   hook:   stdin is the PostToolUse JSON; does nothing unless the Bash
//           command contains `git ... worktree add`.
//   manual: node scripts/claude-worktree/seed.mjs --all   (from any checkout)

import { execFileSync } from "node:child_process";
import {
  constants,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
} from "node:fs";
import { dirname, join, sep } from "node:path";

const WORKTREE_ADD = /\bgit\b[^\n;|&]*\bworktree\s+add\b/;

function git(cwd, args, input) {
  return execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    input,
    stdio: ["pipe", "pipe", "ignore"],
    maxBuffer: 256 * 1024 * 1024,
  });
}

function splitZ(out) {
  return out.split("\0").filter(Boolean);
}

/** [main checkout, ...linked worktrees], as absolute paths. */
function listWorktrees(cwd) {
  return git(cwd, ["worktree", "list", "--porcelain"])
    .split("\n")
    .filter((line) => line.startsWith("worktree "))
    .map((line) => line.slice("worktree ".length));
}

/**
 * Files of the main checkout that match .worktreeinclude and are gitignored.
 *
 * A pattern that is a plain anchored path is looked up directly. As in
 * .gitignore, a slash anywhere but the end anchors it, so
 * "apps/web/.env.local" and "/apps/web/.env.local" are the same path.
 * Anything else (globs, unanchored names, directories) needs git to walk
 * every untracked file, node_modules included, which takes seconds; that walk
 * happens only when such a pattern is present.
 */
function includedFiles(main) {
  const includeFile = join(main, ".worktreeinclude");
  if (!existsSync(includeFile)) return [];
  const patterns = readFileSync(includeFile, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  if (patterns.length === 0) return [];

  const statInMain = (p) => lstatSync(join(main, p), { throwIfNoEntry: false });
  const isPlainPath = (p) =>
    p.includes("/") &&
    !p.endsWith("/") &&
    !/[*?[\]!\\]/.test(p) &&
    !statInMain(p)?.isDirectory();
  let candidates;
  if (patterns.every(isPlainPath)) {
    candidates = patterns
      .filter((p) => statInMain(p)?.isFile())
      .map((p) => p.replace(/^\//, ""));
  } else {
    candidates = splitZ(
      git(main, [
        "ls-files",
        "--others",
        "--ignored",
        "-z",
        `--exclude-from=${includeFile}`,
      ]),
    );
  }
  if (candidates.length === 0) return [];

  // Keep only what .gitignore ignores: a tracked or merely untracked file
  // that happens to match must not be duplicated.
  const untracked = new Set(
    splitZ(git(main, ["ls-files", "--others", "-z", "--", ...candidates])),
  );
  let ignored;
  try {
    ignored = new Set(
      splitZ(
        git(
          main,
          ["check-ignore", "-z", "--stdin"],
          candidates.join("\0") + "\0",
        ),
      ),
    );
  } catch {
    ignored = new Set(); // exit 1: none of them is ignored
  }
  return candidates.filter((rel) => untracked.has(rel) && ignored.has(rel));
}

function symlinkDirectories(main) {
  try {
    const settings = JSON.parse(
      readFileSync(join(main, ".claude", "settings.json"), "utf8"),
    );
    const dirs = settings?.worktree?.symlinkDirectories;
    return Array.isArray(dirs)
      ? dirs.filter((d) => typeof d === "string" && d)
      : [];
  } catch {
    return [];
  }
}

/** True when some directory between `root` and `rel`'s parent is a symlink. */
function passesThroughSymlink(root, rel) {
  const parts = rel.split("/").slice(0, -1);
  let current = root;
  for (const part of parts) {
    current = join(current, part);
    if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink())
      return true;
  }
  return false;
}

function seed(main, worktree, files, linkDirs) {
  const done = [];

  // Links first, so that the copy below can tell a linked directory apart
  // and stay out of it (a copy into it would write into the main checkout).
  for (const rel of linkDirs) {
    const source = join(main, rel);
    const target = join(worktree, rel);
    if (!lstatSync(source, { throwIfNoEntry: false })?.isDirectory()) continue;
    if (lstatSync(target, { throwIfNoEntry: false })) continue;
    if (!existsSync(dirname(target))) continue;
    symlinkSync(source, target, "dir");
    done.push(`${rel} (symlink)`);
  }

  for (const rel of files) {
    const target = join(worktree, rel);
    if (lstatSync(target, { throwIfNoEntry: false })) continue;
    if (passesThroughSymlink(worktree, rel)) continue;
    mkdirSync(dirname(target), { recursive: true });
    try {
      copyFileSync(join(main, rel), target, constants.COPYFILE_EXCL);
      done.push(rel);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  return done;
}

function readHookInput() {
  try {
    return JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return null;
  }
}

function main() {
  const manual = process.argv.includes("--all");
  let cwd = process.cwd();
  if (!manual) {
    const input = readHookInput();
    const command = input?.tool_input?.command;
    if (typeof command !== "string" || !WORKTREE_ADD.test(command)) return;
    if (typeof input.cwd === "string" && existsSync(input.cwd)) cwd = input.cwd;
  }

  const [mainCheckout, ...linked] = listWorktrees(cwd);
  if (!mainCheckout) return;
  const managedRoot = join(mainCheckout, ".claude", "worktrees") + sep;
  const targets = linked.filter(
    (path) => path.startsWith(managedRoot) && existsSync(path),
  );
  if (targets.length === 0) return;

  const files = includedFiles(mainCheckout);
  const linkDirs = symlinkDirectories(mainCheckout);
  const report = [];
  for (const worktree of targets) {
    const done = seed(mainCheckout, worktree, files, linkDirs);
    if (done.length > 0) {
      report.push(`${worktree.slice(managedRoot.length)}: ${done.join(", ")}`);
    }
  }
  if (report.length === 0) return;

  const message =
    "Seeded from the main checkout (.worktreeinclude / worktree.symlinkDirectories) — " +
    report.join("; ");
  if (manual) {
    console.log(message);
  } else {
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PostToolUse",
          additionalContext: message,
        },
      }),
    );
  }
}

try {
  main();
} catch (error) {
  // A failed seed must not look like a failed `git worktree add`.
  console.error(`claude-worktree/seed: ${error.message}`);
}
