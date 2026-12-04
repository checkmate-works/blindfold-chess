#!/usr/bin/env python3
"""Read and write the nightly dedupe loop's ledger without involving agent judgment.

Usage:
    python3 .maintenance/dedupe/ledger.py <command> [options]

Copied into the target repository as `.maintenance/dedupe/ledger.py`. It reads and writes
`config.json` (policy), `ledger.json` (items and scan records) and `runs.jsonl` (per-run figures)
in the same directory. The ledger directory is where this script lives; `--dir` overrides it.
So that it runs standalone wherever it is copied, it imports nothing outside the standard library
and no sibling files (runs on Python 3.9).

Why the ledger lives inside the target repository under Git:
    Cloud VMs start from a fresh clone every time, so state can only persist in the repo or on GitHub.
    A file works the same outside GitHub, and ledger diffs are reviewed in the same PR as the code.
    Using issues as the ledger is rejected: it adds public events and is hard to read and write
    deterministically.
    Keeping it outside the repository is rejected: cloud runs cannot reach it.

State needed only during a run (start time, base SHA, mode, reconcile results, measurements) is
kept in `<temp dir>/dedupe-nightly-<first 12 hex digits of the root's sha1>.json` so the working
tree stays clean.
Created by `preflight`; read by `measure`, `budget`, `record-run` and `render pr`.

Manual runs (using the skill interactively) leave the same records. `preflight --manual` runs on a
work branch, and `record-run --mode manual` appends one row. Manual runs are recorded too because
if hand fixes drop out of the trend table, the backlog can no longer be tracked with the same
yardstick as the nightly runs.

Stdout is JSON unless specified otherwise. Exit codes: 0 = success, 1 = environment or validation
failure, 2 = usage error or disallowed state transition. Every command accepts `--now ISO` so that
time-dependent decisions (full-scan due date, elapsed minutes, runId) can be pinned in tests.

External commands: git comes from PATH. gh can be replaced with the env var `DEDUPE_GH` (default
`gh`), npx with `DEDUPE_NPX` (default `npx`). When gh is missing, fails, or `--no-gh` is given, it
reports `ghAvailable: false` and continues with whatever Git alone can determine.
"""

from __future__ import annotations

import argparse
import copy
import datetime as dt
import fnmatch
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

SCHEMA = 1
ITEM_STATUSES = ("open", "pr-open", "done", "declined", "needs-decision", "stale")
FINDING_STATUSES = ("open", "issue", "closed")
PRIORITIES = ("high", "medium", "low")
PRIORITY_RANK = {"high": 0, "medium": 1, "low": 2}
ISSUE_MODES = ("off", "needs-decision")
ITEM_ID_RE = re.compile(r"^D-(\d{4,})$")
FINDING_ID_RE = re.compile(r"^F-(\d{4,})$")
LINE_SUFFIX_RE = re.compile(r":\d+(?:-\d+)?$")

# Allowed state transitions. done means adopted and is terminal. declined is a human rejection, so it
# never moves unless a human explicitly sets it back to open (a guard against re-proposing it).
TRANSITIONS = {
    "open": ("pr-open", "needs-decision", "stale", "declined"),
    "pr-open": ("open", "done", "declined"),
    "needs-decision": ("open", "declined", "done", "stale"),
    "declined": ("open",),
    "stale": ("open",),
    "done": (),
}

# Defaults for config.json. Missing keys are filled from here (dicts merge one level at a time,
# lists are replaced).
# caps are proxies for token consumption during a run. Neither the agent nor the script can read
# token usage, so the run stops on countable things (items, elapsed minutes, scan agents, issues,
# attempts, consecutive declines)
DEFAULT_CONFIG: dict = {
    "schema": SCHEMA,
    "baseBranch": "main",
    "branchPrefix": "claude/nightly-dedupe-",
    "gates": [],
    "scan": {"exclude": ["**/node_modules/**"], "fullIntervalDays": 30, "incrementalMaxFiles": 80},
    "caps": {
        "itemsPerRun": 8,
        "minutes": 90,
        "scanAgents": 5,
        "issuesPerRun": 3,
        "maxAttempts": 2,
        "maxDeclinedStreak": 2,
    },
    "restricted": [],
    "issues": {
        "mode": "needs-decision",
        "label": "maintenance:dedupe",
        "approveLabel": "maintenance:approved",
    },
    "measure": {"tool": "jscpd", "version": "5.4.3", "config": "jscpd.json"},
}

MEASURE_TIMEOUT_SEC = 180
SEED_LIMIT = 20
# Carry over the run state's runId only within this window after preflight (so items' createdRun stays
# on the same run even if the run crosses midnight; stale state files are not used)
RUN_STATE_MAX_AGE = dt.timedelta(hours=24)


class UsageError(Exception):
    """Usage error or disallowed state transition (exit code 2)."""


class EnvError(Exception):
    """Environment or validation failure (exit code 1)."""


# ---------------------------------------------------------------- I/O primitives


def parse_time(text: str | None) -> dt.datetime:
    """Turn ISO 8601 into a tz-aware datetime. Without a tz, assume local time."""
    if text is None:
        return dt.datetime.now().astimezone()
    try:
        value = dt.datetime.fromisoformat(text.strip().replace("Z", "+00:00"))
    except ValueError as exc:
        raise UsageError(f"cannot parse time: {text}") from exc
    if value.tzinfo is None:
        value = value.astimezone()
    return value


def iso(value: dt.datetime) -> str:
    return value.isoformat(timespec="seconds")


def dump_json(obj: Any) -> str:
    return json.dumps(obj, indent=2, ensure_ascii=False) + "\n"


def write_if_changed(path: Path, text: str) -> bool:
    """Write only when the content changes (a run without changes leaves mtime and diffs alone)."""
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return True


def emit(obj: Any) -> None:
    sys.stdout.write(dump_json(obj))


def run(cmd: list, cwd: Path | None = None, timeout: float | None = 60) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd, cwd=str(cwd) if cwd else None, capture_output=True, text=True, timeout=timeout
    )


def state_dir() -> str:
    """Location of the run state file. Kept outside the repository so the working tree stays clean."""
    return tempfile.gettempdir()


def deep_merge(base: dict, override: dict) -> dict:
    merged = copy.deepcopy(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            merged[key] = deep_merge(merged[key], value)
        else:
            merged[key] = copy.deepcopy(value)
    return merged


def strip_line(location: str) -> str:
    return LINE_SUFFIX_RE.sub("", location)


def id_number(item_id: str) -> int:
    match = ITEM_ID_RE.match(item_id) or FINDING_ID_RE.match(item_id)
    return int(match.group(1)) if match else 0


def expand_globstar(pattern: str) -> list:
    """Expand `**/` into forms fnmatch can treat as "zero or more directories".

    fnmatch's `*` also crosses `/`, so two variants of `**/` suffice: "drop it" or "make it `*/`"
    (so `**/node_modules/**` matches both a top-level `node_modules/x` and a deep `a/node_modules/x`).
    """
    parts = pattern.split("**/")
    variants = [parts[0]]
    for part in parts[1:]:
        variants = [v + "" + part for v in variants] + [v + "*/" + part for v in variants]
    return sorted({v.replace("**", "*") for v in variants})


def is_excluded(path: str, patterns: list) -> bool:
    for pattern in patterns:
        for variant in expand_globstar(pattern):
            if fnmatch.fnmatchcase(path, variant):
                return True
    return False


# ---------------------------------------------------------------- Context


class Context:
    """Bundles the ledger directory, repository root, current time, config and ledger."""

    def __init__(self, directory: str | None, now: str | None):
        self.dir = Path(directory or Path(__file__).resolve().parent).resolve()
        self.now = parse_time(now)
        self.root = self._find_root()
        rel = os.path.relpath(self.dir, self.root).replace(os.sep, "/")
        # Do not hard-code the ledger directory's location; derive it relative to the root
        self.rel_dir = "" if rel == "." else rel
        self.ledger_path = self.dir / "ledger.json"
        self.config_path = self.dir / "config.json"
        self.runs_path = self.dir / "runs.jsonl"
        self._config: dict | None = None
        self._config_raw: Any = None
        self._ledger: dict | None = None
        self._state: dict | None = None

    def _find_root(self) -> Path:
        try:
            proc = run(["git", "-C", str(self.dir), "rev-parse", "--show-toplevel"])
        except (OSError, subprocess.SubprocessError):
            return self.dir
        if proc.returncode != 0 or not proc.stdout.strip():
            return self.dir
        return Path(proc.stdout.strip()).resolve()

    def rel(self, name: str) -> str:
        return f"{self.rel_dir}/{name}" if self.rel_dir else name

    # --- git

    def git(self, *args: str, check: bool = True, timeout: float = 120) -> subprocess.CompletedProcess:
        try:
            proc = run(["git", *args], cwd=self.root, timeout=timeout)
        except (OSError, subprocess.SubprocessError) as exc:
            if check:
                raise EnvError(f"cannot run git {' '.join(args)}: {exc}") from exc
            return subprocess.CompletedProcess(args, 1, "", str(exc))
        if check and proc.returncode != 0:
            raise EnvError(f"git {' '.join(args)} failed: {proc.stderr.strip()}")
        return proc

    def is_ancestor(self, sha: str, of: str = "HEAD") -> bool:
        return self.git("merge-base", "--is-ancestor", sha, of, check=False).returncode == 0

    # --- Config and ledger

    @property
    def config(self) -> dict:
        if self._config is None:
            raw: Any = {}
            if self.config_path.exists():
                try:
                    raw = json.loads(self.config_path.read_text(encoding="utf-8"))
                except json.JSONDecodeError as exc:
                    raise EnvError(f"cannot read config.json: {exc}") from exc
            self._config_raw = raw if self.config_path.exists() else None
            self._config = deep_merge(DEFAULT_CONFIG, raw) if isinstance(raw, dict) else copy.deepcopy(DEFAULT_CONFIG)
        return self._config

    @property
    def caps(self) -> dict:
        return self.config["caps"]

    @property
    def ledger(self) -> dict:
        if self._ledger is None:
            self._ledger = self.load_ledger()
        return self._ledger

    def load_ledger(self) -> dict:
        if not self.ledger_path.exists():
            return empty_ledger()
        try:
            data = json.loads(self.ledger_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise EnvError(f"cannot read ledger.json: {exc}") from exc
        if not isinstance(data, dict):
            raise EnvError("ledger.json top level is not an object")
        return normalize_ledger(data)

    def save_ledger(self) -> bool:
        return write_if_changed(self.ledger_path, dump_json(self.ledger))

    # --- Run state

    @property
    def state_path(self) -> Path:
        digest = hashlib.sha1(str(self.root).encode("utf-8")).hexdigest()[:12]
        return Path(state_dir()) / f"dedupe-nightly-{digest}.json"

    @property
    def changed_path(self) -> Path:
        return self.state_path.with_name(self.state_path.stem + "-changed.txt")

    @property
    def state(self) -> dict | None:
        if self._state is None and self.state_path.exists():
            try:
                self._state = json.loads(self.state_path.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                self._state = None
        return self._state

    def save_state(self, state: dict) -> None:
        self._state = state
        write_if_changed(self.state_path, dump_json(state))

    def fresh_state(self) -> dict | None:
        """Return the run state only if it is within RUN_STATE_MAX_AGE of preflight."""
        state = self.state
        if not state or not state.get("startedAt"):
            return None
        try:
            started = parse_time(state["startedAt"])
        except UsageError:
            return None
        if self.now - started > RUN_STATE_MAX_AGE or self.now < started - dt.timedelta(minutes=5):
            return None
        return state

    @property
    def run_id(self) -> str:
        state = self.fresh_state()
        if state and state.get("runId"):
            return state["runId"]
        return self.now.strftime("%Y-%m-%d")


def empty_ledger() -> dict:
    return {
        "schema": SCHEMA,
        "kind": "dedupe",
        "nextId": 1,
        "nextFindingId": 1,
        "scan": {"lastFullScanAt": None, "lastFullScanCommit": None, "lastScanCommit": None},
        "reconciledPrs": [],
        "declinedStreak": 0,
        "items": [],
        "findings": [],
    }


def normalize_ledger(data: dict) -> dict:
    """Fill missing top-level keys with defaults (validate checks the shape)."""
    ledger = empty_ledger()
    ledger.update(data)
    scan = empty_ledger()["scan"]
    if isinstance(data.get("scan"), dict):
        scan.update(data["scan"])
    ledger["scan"] = scan
    return ledger


# ---------------------------------------------------------------- Validation


def _is_int(value: Any, minimum: int = 0) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value >= minimum


def validate_config(raw: Any, config: dict) -> list:
    errors = []
    if raw is None:
        return ["config.json is missing"]
    if not isinstance(raw, dict):
        return ["config.json top level is not an object"]
    if config.get("schema") != SCHEMA:
        errors.append(f"config.schema must be {SCHEMA}")
    for key in ("baseBranch", "branchPrefix"):
        if not isinstance(config.get(key), str) or not config[key]:
            errors.append(f"config.{key} must be a non-empty string")
    gates = config.get("gates")
    if not isinstance(gates, list):
        errors.append("config.gates must be an array")
    else:
        for i, gate in enumerate(gates):
            if not (isinstance(gate, dict) and isinstance(gate.get("name"), str)
                    and isinstance(gate.get("command"), str)):
                errors.append(f"config.gates[{i}] must have name and command (strings)")
    scan = config.get("scan")
    if not isinstance(scan, dict):
        errors.append("config.scan must be an object")
    else:
        if not (isinstance(scan.get("exclude"), list) and all(isinstance(p, str) for p in scan["exclude"])):
            errors.append("config.scan.exclude must be an array of strings")
        if not _is_int(scan.get("fullIntervalDays"), 1):
            errors.append("config.scan.fullIntervalDays must be an integer >= 1")
        if not _is_int(scan.get("incrementalMaxFiles"), 0):
            errors.append("config.scan.incrementalMaxFiles must be an integer >= 0")
    caps = config.get("caps")
    if not isinstance(caps, dict):
        errors.append("config.caps must be an object")
    else:
        for key in DEFAULT_CONFIG["caps"]:
            minimum = 0 if key == "issuesPerRun" else 1
            if not _is_int(caps.get(key), minimum):
                errors.append(f"config.caps.{key} must be an integer >= {minimum}")
    restricted = config.get("restricted")
    if not (isinstance(restricted, list) and all(isinstance(r, str) for r in restricted)):
        errors.append("config.restricted must be an array of strings")
    issues = config.get("issues")
    if not isinstance(issues, dict):
        errors.append("config.issues must be an object")
    else:
        if issues.get("mode") not in ISSUE_MODES:
            errors.append(f"config.issues.mode must be one of {' / '.join(ISSUE_MODES)}")
        for key in ("label", "approveLabel"):
            if not isinstance(issues.get(key), str) or not issues[key]:
                errors.append(f"config.issues.{key} must be a non-empty string")
    measure = config.get("measure")
    if not isinstance(measure, dict):
        errors.append("config.measure must be an object")
    else:
        for key in ("tool", "version", "config"):
            if not isinstance(measure.get(key), str) or not measure[key]:
                errors.append(f"config.measure.{key} must be a non-empty string")
    return errors


def validate_ledger(ledger: dict) -> list:
    errors = []
    if ledger.get("schema") != SCHEMA:
        errors.append(f"ledger.schema must be {SCHEMA}")
    if ledger.get("kind") != "dedupe":
        errors.append('ledger.kind must be "dedupe"')
    for key in ("nextId", "nextFindingId"):
        if not _is_int(ledger.get(key), 1):
            errors.append(f"ledger.{key} must be an integer >= 1")
    if not _is_int(ledger.get("declinedStreak"), 0):
        errors.append("ledger.declinedStreak must be an integer >= 0")
    prs = ledger.get("reconciledPrs")
    if not (isinstance(prs, list) and all(_is_int(n, 1) for n in prs)):
        errors.append("ledger.reconciledPrs must be an array of PR numbers")
    scan = ledger.get("scan")
    for key in ("lastFullScanAt", "lastFullScanCommit", "lastScanCommit"):
        if scan.get(key) is not None and not isinstance(scan.get(key), str):
            errors.append(f"ledger.scan.{key} must be a string or null")
    items = ledger.get("items")
    if not isinstance(items, list):
        errors.append("ledger.items must be an array")
        items = []
    seen = set()
    for i, item in enumerate(items):
        where = f"ledger.items[{i}]"
        if not isinstance(item, dict):
            errors.append(f"{where} must be an object")
            continue
        item_id = item.get("id")
        if not (isinstance(item_id, str) and ITEM_ID_RE.match(item_id)):
            errors.append(f"{where}.id must look like D-0001")
        elif item_id in seen:
            errors.append(f"{where}.id {item_id} is duplicated")
        else:
            seen.add(item_id)
            next_id = ledger.get("nextId")
            if _is_int(next_id, 1) and id_number(item_id) >= next_id:
                errors.append(f"{where}.id {item_id} is not below nextId")
        if item.get("status") not in ITEM_STATUSES:
            errors.append(f"{where}.status must be one of {' / '.join(ITEM_STATUSES)}")
        if item.get("priority") not in PRIORITIES:
            errors.append(f"{where}.priority must be one of {' / '.join(PRIORITIES)}")
        if not (isinstance(item.get("locations"), list) and all(isinstance(x, str) for x in item["locations"])):
            errors.append(f"{where}.locations must be an array of strings")
        if not isinstance(item.get("title"), str):
            errors.append(f"{where}.title must be a string")
        if not _is_int(item.get("lens"), 1):
            errors.append(f"{where}.lens must be an integer >= 1")
        if not _is_int(item.get("attempts"), 0):
            errors.append(f"{where}.attempts must be an integer >= 0")
        if item.get("issue") is not None and not _is_int(item.get("issue"), 1):
            errors.append(f"{where}.issue must be an issue number or null")
        if item.get("pr") is not None and not _is_int(item.get("pr"), 1):
            errors.append(f"{where}.pr must be a PR number or null")
    findings = ledger.get("findings")
    if not isinstance(findings, list):
        errors.append("ledger.findings must be an array")
        findings = []
    seen = set()
    for i, finding in enumerate(findings):
        where = f"ledger.findings[{i}]"
        if not isinstance(finding, dict):
            errors.append(f"{where} must be an object")
            continue
        finding_id = finding.get("id")
        if not (isinstance(finding_id, str) and FINDING_ID_RE.match(finding_id)):
            errors.append(f"{where}.id must look like F-0001")
        elif finding_id in seen:
            errors.append(f"{where}.id {finding_id} is duplicated")
        else:
            seen.add(finding_id)
        if finding.get("status") not in FINDING_STATUSES:
            errors.append(f"{where}.status must be one of {' / '.join(FINDING_STATUSES)}")
        if finding.get("issue") is not None and not _is_int(finding.get("issue"), 1):
            errors.append(f"{where}.issue must be an issue number or null")
    return errors


# ---------------------------------------------------------------- gh


def gh_json(ctx: Context, args: list) -> Any:
    """Run gh and return its JSON. Returns None if gh is missing, fails, or does not print JSON."""
    gh = os.environ.get("DEDUPE_GH", "gh")
    try:
        proc = run([gh, *args], cwd=ctx.root, timeout=60)
    except (OSError, subprocess.SubprocessError):
        return None
    if proc.returncode != 0:
        return None
    try:
        return json.loads(proc.stdout)
    except json.JSONDecodeError:
        return None


# ---------------------------------------------------------------- Reconciliation


def reconcile(ctx: Context, ledger: dict, use_gh: bool = True) -> dict:
    """Feed the outcomes of earlier runs back into the ledger. Order matters, so run R1 through R4.

    R1 adoption: items that are `pr-open` in the base branch's ledger become `done`. Ledger updates
       ride in the same PR as the implementation, so if the ledger line reached the base together with
       the code, it was adopted. Merge commits, squash and local merges all give the same verdict, and it
       works without gh. Judging by PR state would mistake a PR closed after a local merge for a
       rejection, and ancestry checks fail after a squash. Any adoption resets the decline streak to 0.
    R2 rejection (with gh): of PRs whose branch starts with `branchPrefix`, `OPEN` ones are pending
       (grounds for blocked).
       For unprocessed `CLOSED` ones, read the PR-side ledger from `refs/pull/N/head` (readable even
       after the branch is deleted) and set items that are `pr-open` with that head on the PR side to
       `declined` unless they are `done` on the base. This is the only path that carries a human
       rejection to the next run; such items are never proposed again.
       Runs after R1 so that items made `done` by a local merge are not turned back into `declined`.
       Remaining items and findings that exist only on the PR side are imported (an item with the same
       ID and title is not added twice).
    R2' pending (without gh): remote nightly branches that are neither ancestors of the base nor
       named in any item's `branch` cannot be checked, so they are treated as pending.
    R3 issue outcomes (with gh): for `needs-decision` items, handed to a human because they could not
       be implemented automatically, closing the issue is the verdict. Closed as not planned →
       `declined`, closed as completed → `done`, still open with the approve label → `open`
       (attempts reset to 0).
       A finding becomes `closed` once its issue is closed.
    R4 vanished locations: `open` / `needs-decision` items none of whose location files exist become
       `stale`.

    The same input gives the same result, and processed PRs are skipped via `reconciledPrs`, so
    repeated runs grow neither the items nor the decline streak.
    """
    config = ctx.config
    run_id = ctx.run_id
    result: dict = {
        "done": [],
        "declined": [],
        "imported": [],
        "reopened": [],
        "stale": [],
        "pendingPrs": [],
        "ghAvailable": False,
    }

    # R1
    for item in ledger["items"]:
        if item.get("status") == "pr-open":
            item["status"] = "done"
            item["updatedRun"] = run_id
            result["done"].append(item["id"])
    if result["done"]:
        ledger["declinedStreak"] = 0

    prefix = config["branchPrefix"]
    prs = gh_json(ctx, ["pr", "list", "--state", "all", "--limit", "50",
                        "--json", "number,state,headRefName,headRefOid"]) if use_gh else None
    gh_available = isinstance(prs, list)
    result["ghAvailable"] = gh_available

    if gh_available:
        # R2
        nightly = [p for p in prs if isinstance(p, dict) and isinstance(p.get("number"), int)
                   and str(p.get("headRefName", "")).startswith(prefix)]
        for pr in sorted(nightly, key=lambda p: p["number"]):
            number, state, head = pr["number"], pr.get("state"), pr.get("headRefName")
            if state == "OPEN":
                result["pendingPrs"].append(number)
                continue
            if number in ledger["reconciledPrs"]:
                continue
            if state == "CLOSED":
                pr_ledger = read_pr_ledger(ctx, number)
                if pr_ledger is not None and merge_closed_pr(ledger, pr_ledger, number, head, run_id, result):
                    ledger["declinedStreak"] += 1
            if state in ("CLOSED", "MERGED"):
                ledger["reconciledPrs"] = sorted(set(ledger["reconciledPrs"]) | {number})
        # R3
        reconcile_issues(ctx, ledger, run_id, result)
    else:
        # R2'
        result["pendingPrs"].extend(pending_remote_branches(ctx, ledger))

    # R4
    for item in ledger["items"]:
        if item.get("status") not in ("open", "needs-decision"):
            continue
        paths = [strip_line(loc) for loc in item.get("locations") or []]
        if paths and not any((ctx.root / p).exists() for p in paths):
            item["status"] = "stale"
            item["reason"] = "all location files are gone"
            item["updatedRun"] = run_id
            result["stale"].append(item["id"])
    return result


def read_pr_ledger(ctx: Context, number: int) -> dict | None:
    fetched = ctx.git("fetch", "--quiet", "origin", f"refs/pull/{number}/head", check=False)
    if fetched.returncode != 0:
        return None
    shown = ctx.git("show", f"FETCH_HEAD:{ctx.rel('ledger.json')}", check=False)
    if shown.returncode != 0:
        return None
    try:
        data = json.loads(shown.stdout)
    except json.JSONDecodeError:
        return None
    return normalize_ledger(data) if isinstance(data, dict) else None


def _same_item(base_items: list, item: dict) -> dict | None:
    """The base item matching a PR-side item: same ID and title first, then same title and locations."""
    for base in base_items:
        if base.get("id") == item.get("id") and base.get("title") == item.get("title"):
            return base
    for base in base_items:
        if base.get("title") == item.get("title") and \
                sorted(base.get("locations") or []) == sorted(item.get("locations") or []):
            return base
    return None


def _same_finding(base_findings: list, finding: dict) -> dict | None:
    for base in base_findings:
        if base.get("id") == finding.get("id") and base.get("title") == finding.get("title"):
            return base
    for base in base_findings:
        if base.get("title") == finding.get("title") and base.get("location") == finding.get("location"):
            return base
    return None


def _allocate(records: list, wanted: str, prefix: str, next_key: str, ledger: dict) -> str:
    """Return wanted if it is free, else a new ID on collision, and advance the next number."""
    used = {r.get("id") for r in records}
    if wanted in used or id_number(wanted) == 0:
        number = ledger[next_key]
        while f"{prefix}-{number:04d}" in used:
            number += 1
        wanted = f"{prefix}-{number:04d}"
    ledger[next_key] = max(ledger[next_key], id_number(wanted) + 1)
    return wanted


def merge_closed_pr(ledger: dict, pr_ledger: dict, number: int, head: str, run_id: str, result: dict) -> bool:
    """Merge the ledger of a PR closed without merging into the base; return whether anything was declined."""
    declined_any = False
    ledger["nextId"] = max(ledger["nextId"], pr_ledger.get("nextId") or 1)
    ledger["nextFindingId"] = max(ledger["nextFindingId"], pr_ledger.get("nextFindingId") or 1)
    for item in sorted((i for i in pr_ledger.get("items") or [] if isinstance(i, dict)),
                       key=lambda i: str(i.get("id"))):
        same = _same_item(ledger["items"], item)
        implemented = item.get("status") == "pr-open" and item.get("branch") == head
        if implemented:
            if same is not None and same.get("status") in ("done", "declined"):
                continue  # adopted via a local merge, or the decline is already recorded
            target = same
            if target is None:
                target = copy.deepcopy(item)
                target["id"] = _allocate(ledger["items"], str(item.get("id")), "D", "nextId", ledger)
                ledger["items"].append(target)
            target["status"] = "declined"
            target["reason"] = f"PR #{number} was closed without merging"
            target["pr"] = number
            target["updatedRun"] = run_id
            result["declined"].append(target["id"])
            declined_any = True
        elif item.get("status") in ("open", "needs-decision") and same is None:
            imported = copy.deepcopy(item)
            imported["id"] = _allocate(ledger["items"], str(item.get("id")), "D", "nextId", ledger)
            ledger["items"].append(imported)
            result["imported"].append(imported["id"])
    for finding in sorted((f for f in pr_ledger.get("findings") or [] if isinstance(f, dict)),
                          key=lambda f: str(f.get("id"))):
        if _same_finding(ledger["findings"], finding) is not None:
            continue
        imported = copy.deepcopy(finding)
        imported["id"] = _allocate(ledger["findings"], str(finding.get("id")), "F", "nextFindingId", ledger)
        ledger["findings"].append(imported)
        result["imported"].append(imported["id"])
    ledger["items"].sort(key=lambda i: id_number(str(i.get("id"))))
    ledger["findings"].sort(key=lambda f: id_number(str(f.get("id"))))
    return declined_any


def reconcile_issues(ctx: Context, ledger: dict, run_id: str, result: dict) -> None:
    approve = ctx.config["issues"]["approveLabel"]
    for item in ledger["items"]:
        if item.get("status") != "needs-decision" or not item.get("issue"):
            continue
        issue = gh_json(ctx, ["issue", "view", str(item["issue"]), "--json", "state,stateReason,labels"])
        if not isinstance(issue, dict):
            continue
        state, reason = issue.get("state"), issue.get("stateReason")
        labels = {lbl.get("name") for lbl in issue.get("labels") or [] if isinstance(lbl, dict)}
        if state == "CLOSED" and reason == "NOT_PLANNED":
            item["status"] = "declined"
            item["reason"] = f"issue #{item['issue']} was closed as not planned"
            result["declined"].append(item["id"])
        elif state == "CLOSED" and reason == "COMPLETED":
            item["status"] = "done"
            result["done"].append(item["id"])
        elif state == "OPEN" and approve in labels:
            item["status"] = "open"
            item["attempts"] = 0
            item["reason"] = None
            result["reopened"].append(item["id"])
        else:
            continue
        item["updatedRun"] = run_id
    for finding in ledger["findings"]:
        if finding.get("status") == "closed" or not finding.get("issue"):
            continue
        issue = gh_json(ctx, ["issue", "view", str(finding["issue"]), "--json", "state,stateReason,labels"])
        if isinstance(issue, dict) and issue.get("state") == "CLOSED":
            finding["status"] = "closed"


def pending_remote_branches(ctx: Context, ledger: dict) -> list:
    prefix = ctx.config["branchPrefix"]
    proc = ctx.git("ls-remote", "--heads", "origin", f"{prefix}*", check=False)
    if proc.returncode != 0:
        return []
    known = {item.get("branch") for item in ledger["items"] if item.get("branch")}
    pending = []
    for line in proc.stdout.splitlines():
        parts = line.split()
        if len(parts) != 2 or not parts[1].startswith("refs/heads/"):
            continue
        sha, name = parts[0], parts[1][len("refs/heads/"):]
        if not name.startswith(prefix) or name in known or ctx.is_ancestor(sha):
            continue
        pending.append(f"branch:{name}")
    return sorted(pending)


# ---------------------------------------------------------------- Run mode


def changed_files(ctx: Context, since: str) -> list:
    """Files changed in since..HEAD, excluding the exclude globs and the ledger directory."""
    proc = ctx.git("diff", "--name-only", f"{since}..HEAD")
    excludes = list(ctx.config["scan"]["exclude"])
    ledger_prefix = f"{ctx.rel_dir}/" if ctx.rel_dir else None
    files = []
    for path in proc.stdout.splitlines():
        path = path.strip()
        if not path or (ledger_prefix and path.startswith(ledger_prefix)) or is_excluded(path, excludes):
            continue
        files.append(path)
    return sorted(set(files))


def eligible_backlog(ctx: Context, ledger: dict) -> list:
    """Backlog for automatic implementation: open, high or medium, attempts below the limit."""
    limit = ctx.caps["maxAttempts"]
    return [i for i in ledger["items"]
            if i.get("status") == "open" and i.get("priority") in ("high", "medium")
            and (i.get("attempts") or 0) < limit]


def backlog_counts(ledger: dict) -> dict:
    counts = {"high": 0, "medium": 0, "low": 0, "needsDecision": 0}
    for item in ledger["items"]:
        if item.get("status") == "open" and item.get("priority") in counts:
            counts[item["priority"]] += 1
        elif item.get("status") == "needs-decision":
            counts["needsDecision"] += 1
    return counts


def full_scan_reasons(ctx: Context, ledger: dict, changed: int | None) -> list:
    """Reasons for a full scan. changed is None when no diff can be taken from the last scan commit."""
    scan = ledger["scan"]
    reasons = []
    last_full = scan.get("lastFullScanAt")
    if not last_full:
        reasons.append("no full scan on record")
    else:
        try:
            age = ctx.now - parse_time(last_full)
        except UsageError:
            age = None
        days = ctx.config["scan"]["fullIntervalDays"]
        if age is None:
            reasons.append("cannot parse the time of the last full scan")
        elif age >= dt.timedelta(days=days):
            reasons.append(f"{days} or more days since the last full scan")
    if changed is None:
        if scan.get("lastScanCommit"):
            reasons.append("the last scan commit is not in history")
        elif last_full:
            reasons.append("no scan commit on record")
    elif changed > ctx.config["scan"]["incrementalMaxFiles"]:
        reasons.append(f"{changed} changed files exceed the incremental scan limit"
                       f" of {ctx.config['scan']['incrementalMaxFiles']}")
    return reasons


def decide_mode(pending: list, declined_streak: int, full_reasons: list, changed: int,
                backlog: int, caps: dict) -> tuple:
    """Decide the run mode and its reasons from the first rule below that matches.

    1. blocked: an unmerged nightly PR exists. Since the ledger rides in the PR, stacking more would
       implement the same items twice and lengthen the review queue (stacking PRs is rejected)
    2. suspended: `maxDeclinedStreak` declines in a row. Proposals that keep getting declined are
       the biggest waste, so stop until a human reviews the config and runs `resume`
    3. full: first full scan, last one `fullIntervalDays` or more ago, last scan commit not in
       history, or changed files exceed `incrementalMaxFiles`
    4. drain: backlog to implement is at least the per-run cap `itemsPerRun` (work it off unscanned)
    5. incremental: there are changed files
    6. drain: there is backlog
    7. noop

    Most of the cost is the full inventory; there is no reason to scan everything every night while
    backlog remains. Left to agent judgment it would not reproduce across runs, so decide it here.
    """
    if pending:
        return "blocked", [f"unmerged nightly PRs exist: {', '.join(map(str, pending))}"]
    if declined_streak >= caps["maxDeclinedStreak"]:
        return "suspended", [f"{declined_streak} nightly PRs declined in a row (run resume to continue)"]
    if full_reasons:
        return "full", list(full_reasons)
    if backlog >= caps["itemsPerRun"]:
        return "drain", [f"backlog of {backlog} is at least the per-run cap of {caps['itemsPerRun']}"]
    if changed > 0:
        return "incremental", [f"{changed} files changed since the last scan"]
    if backlog > 0:
        return "drain", [f"{backlog} backlog items remain"]
    return "noop", ["no backlog and no changes"]


# ---------------------------------------------------------------- Commands


def manual_base_sha(ctx: Context, base_branch: str, current: str) -> str:
    """Check the starting point of a manual run and return the SHA at the tip of the base branch.

    Manual work happens on a work branch (in a worktree), so being on the base branch is not
    required. Instead, the work branch must be cut from the latest base and its ledger must still
    match the base. Reconcile step R1 treats `pr-open` items in this ledger as having reached the
    base and marks them `done`, so if the work branch already set items to `pr-open`, unmerged
    items would be mistaken for adopted ones.
    """
    proc = ctx.git("rev-parse", "--verify", "--quiet", f"refs/heads/{base_branch}^{{commit}}",
                   check=False)
    base_sha = proc.stdout.strip()
    if proc.returncode != 0 or not base_sha:
        raise EnvError(f"the base branch {base_branch} does not exist")
    if not ctx.is_ancestor(base_sha):
        raise EnvError(f"the work branch {current} is not cut from the latest {base_branch}")
    if ctx.git("diff", "--quiet", base_sha, "HEAD", "--", ctx.rel("ledger.json"),
               check=False).returncode != 0:
        raise EnvError("the work branch's ledger differs from the base branch "
                       "(run preflight --manual at the start of the work)")
    return base_sha


def cmd_preflight(ctx: Context, args: argparse.Namespace) -> int:
    config = ctx.config  # loading it also sets _config_raw
    errors = validate_config(ctx._config_raw, config) + validate_ledger(ctx.ledger)
    if errors:
        raise EnvError("validation failed: " + "; ".join(errors))
    base_branch = ctx.config["baseBranch"]
    current = ctx.git("rev-parse", "--abbrev-ref", "HEAD").stdout.strip()
    if not args.manual and current != base_branch:
        raise EnvError(f"not on the base branch {base_branch} (currently {current})")
    if ctx.git("status", "--porcelain").stdout.strip():
        raise EnvError("the working tree has uncommitted changes")
    if args.manual:
        base_sha = manual_base_sha(ctx, base_branch, current)
    else:
        base_sha = ctx.git("rev-parse", "HEAD").stdout.strip()
    run_id = ctx.now.strftime("%Y-%m-%d")
    # preflight starts a new run, so it does not carry over an old run state's runId
    ctx._state = {"startedAt": iso(ctx.now), "runId": run_id}

    ledger = ctx.ledger
    rec = reconcile(ctx, ledger, use_gh=not args.no_gh)

    since = ledger["scan"].get("lastScanCommit")
    changed_list: list = []
    changed: int | None = None
    if since and ctx.git("cat-file", "-e", f"{since}^{{commit}}", check=False).returncode == 0 \
            and ctx.is_ancestor(since):
        changed_list = changed_files(ctx, since)
        changed = len(changed_list)
    full_reasons = full_scan_reasons(ctx, ledger, changed)
    eligible = len(eligible_backlog(ctx, ledger))
    mode, reasons = decide_mode(rec["pendingPrs"], ledger["declinedStreak"], full_reasons,
                                changed or 0, eligible, ctx.caps)
    ledger_changed = ctx.save_ledger()
    ctx.changed_path.parent.mkdir(parents=True, exist_ok=True)
    ctx.changed_path.write_text("".join(f"{p}\n" for p in changed_list), encoding="utf-8")

    # In a manual run the mode is for information only: a person decides whether to stop, and
    # the branch is the one the person cut
    branch = current if args.manual else f"{ctx.config['branchPrefix']}{ctx.now.strftime('%Y%m%d')}"
    output = {
        "mode": mode,
        "reasons": reasons,
        "manual": bool(args.manual),
        "runId": run_id,
        "branch": branch,
        "base": {"branch": base_branch, "sha": base_sha},
        "backlog": backlog_counts(ledger),
        "scan": {
            "fullDue": bool(full_reasons),
            "since": since if changed is not None else None,
            "changedFiles": changed or 0,
            "changedFilesPath": str(ctx.changed_path),
        },
        "reconcile": rec,
        "caps": dict(ctx.caps),
        "ledgerChanged": ledger_changed,
    }
    state = {
        "root": str(ctx.root),
        "startedAt": iso(ctx.now),
        "runId": run_id,
        "branch": output["branch"],
        "baseBranch": base_branch,
        "baseSha": base_sha,
        "mode": mode,
        "manual": bool(args.manual),
        "reasons": reasons,
        "scan": output["scan"],
        "reconcile": rec,
        "jscpd": {"before": None, "after": None},
        "issuesSet": 0,
    }
    ctx.save_state(state)
    emit(output)
    return 0


def item_by_id(ctx: Context, item_id: str) -> dict:
    for item in ctx.ledger["items"]:
        if item.get("id") == item_id:
            return item
    raise UsageError(f"no item {item_id}")


def finding_by_id(ctx: Context, finding_id: str) -> dict:
    for finding in ctx.ledger["findings"]:
        if finding.get("id") == finding_id:
            return finding
    raise UsageError(f"no finding {finding_id}")


def split_csv(text: str | None) -> list:
    return [part.strip() for part in (text or "").split(",") if part.strip()]


def cmd_list(ctx: Context, args: argparse.Namespace) -> int:
    statuses, priorities = split_csv(args.status), split_csv(args.priority)
    for status in statuses:
        if status not in ITEM_STATUSES:
            raise UsageError(f"unknown status {status}")
    for priority in priorities:
        if priority not in PRIORITIES:
            raise UsageError(f"unknown priority {priority}")
    items = [i for i in ctx.ledger["items"]
             if (not statuses or i.get("status") in statuses)
             and (not priorities or i.get("priority") in priorities)]
    if args.format == "json":
        emit(items)
    elif args.format == "compact":
        for item in items:
            first = (item.get("locations") or [""])[0]
            sys.stdout.write("\t".join([item["id"], item.get("status", ""), item.get("priority", ""),
                                        item.get("title", ""), first]) + "\n")
    else:
        sys.stdout.write("| ID | Status | Priority | Title | Locations |\n| --- | --- | --- | --- | --- |\n")
        for item in items:
            locs = ", ".join(f"`{loc}`" for loc in item.get("locations") or [])
            sys.stdout.write(f"| {item['id']} | {item.get('status')} | {item.get('priority')} | "
                             f"{md_cell(item.get('title', ''))} | {locs} |\n")
    return 0


def md_cell(text: str) -> str:
    return str(text).replace("|", "\\|").replace("\n", " ")


def check_priority(priority: str) -> None:
    if priority not in PRIORITIES:
        raise UsageError(f"priority must be one of {' / '.join(PRIORITIES)}")


def cmd_add(ctx: Context, args: argparse.Namespace) -> int:
    check_priority(args.priority)
    if args.lens < 1:
        raise UsageError("--lens must be >= 1")
    locations = split_csv(args.locations)
    if not locations:
        raise UsageError("--locations needs at least one location")
    if args.status == "needs-decision" and not args.reason:
        raise UsageError("adding with needs-decision requires --reason")
    ledger = ctx.ledger
    item_id = _allocate(ledger["items"], "", "D", "nextId", ledger)
    run_id = ctx.run_id
    ledger["items"].append({
        "id": item_id, "title": args.title, "lens": args.lens, "priority": args.priority,
        "status": args.status, "locations": locations, "plan": args.plan, "impact": args.impact,
        "createdRun": run_id, "updatedRun": run_id, "attempts": 0,
        "branch": None, "commit": None, "pr": None, "issue": None, "reason": args.reason,
    })
    ctx.save_ledger()
    emit({"id": item_id})
    return 0


def cmd_add_finding(ctx: Context, args: argparse.Namespace) -> int:
    ledger = ctx.ledger
    finding_id = _allocate(ledger["findings"], "", "F", "nextFindingId", ledger)
    ledger["findings"].append({
        "id": finding_id, "title": args.title, "location": args.location, "note": args.note,
        "status": "open", "issue": None, "createdRun": ctx.run_id,
    })
    ctx.save_ledger()
    emit({"id": finding_id})
    return 0


def note_issue_set(ctx: Context) -> None:
    state = ctx.fresh_state()
    if state is not None:
        state["issuesSet"] = int(state.get("issuesSet") or 0) + 1
        ctx.save_state(state)


def cmd_set(ctx: Context, args: argparse.Namespace) -> int:
    """Update an item. Findings (F-) accept only --issue and --status open|issue|closed.

    A --status equal to the current one is not a transition; only the other fields are updated.
    When going from pr-open back to open (the implementation was withdrawn), branch / commit are
    cleared. If kept, reconciliation without gh would treat that branch as processed.
    """
    if FINDING_ID_RE.match(args.id):
        finding = finding_by_id(ctx, args.id)
        if args.status and args.status not in FINDING_STATUSES:
            raise UsageError(f"finding status must be one of {' / '.join(FINDING_STATUSES)}")
        if args.issue is not None:
            finding["issue"] = args.issue
            finding["status"] = "issue"
            note_issue_set(ctx)
        if args.status:
            finding["status"] = args.status
        ctx.save_ledger()
        emit(finding)
        return 0

    item = item_by_id(ctx, args.id)
    current = item.get("status")
    target = args.status
    if target is not None and target != current:
        if target not in TRANSITIONS.get(current, ()):
            raise UsageError(f"{args.id}: cannot change from {current} to {target}")
        if target == "pr-open" and not (args.commit and args.branch):
            raise UsageError("pr-open requires --commit and --branch")
        if target in ("needs-decision", "declined") and not args.reason:
            raise UsageError(f"{target} requires --reason")
        if current == "pr-open" and target == "open":
            item["branch"] = None
            item["commit"] = None
        if target == "open" and not args.reason:
            item["reason"] = None
        item["status"] = target
    if args.priority is not None:
        check_priority(args.priority)
        item["priority"] = args.priority
    if args.reason is not None:
        item["reason"] = args.reason
    if args.commit is not None:
        item["commit"] = args.commit
    if args.branch is not None:
        item["branch"] = args.branch
    if args.issue is not None:
        item["issue"] = args.issue
        note_issue_set(ctx)
    if args.attempt:
        item["attempts"] = int(item.get("attempts") or 0) + 1
        limit = ctx.caps["maxAttempts"]
        if item["attempts"] >= limit and item["status"] == "open":
            item["status"] = "needs-decision"
            if not args.reason:
                item["reason"] = f"automatic implementation failed after {limit} attempts"
    item["updatedRun"] = ctx.run_id
    ctx.save_ledger()
    emit(item)
    return 0


def cmd_set_scan(ctx: Context, args: argparse.Namespace) -> int:
    scan = ctx.ledger["scan"]
    scan["lastScanCommit"] = args.commit
    if args.mode == "full":
        scan["lastFullScanAt"] = iso(ctx.now)
        scan["lastFullScanCommit"] = args.commit
    ctx.save_ledger()
    emit(scan)
    return 0


def pr_open_items(ctx: Context) -> list:
    """Items set to pr-open in this run. Preflight reconciliation turns earlier pr-open items into done."""
    return [i for i in ctx.ledger["items"] if i.get("status") == "pr-open"]


def cmd_pick(ctx: Context, args: argparse.Namespace) -> int:
    room = max(0, ctx.caps["itemsPerRun"] - len(pr_open_items(ctx)))
    limit = room if args.limit is None else min(max(0, args.limit), room)
    items = sorted(eligible_backlog(ctx, ctx.ledger),
                   key=lambda i: (PRIORITY_RANK[i["priority"]], id_number(i["id"])))
    emit(items[:limit])
    return 0


def require_state(ctx: Context) -> dict:
    state = ctx.state
    if not state or not state.get("startedAt"):
        raise EnvError(f"no run state (run preflight first): {ctx.state_path}")
    return state


def elapsed_minutes(ctx: Context, state: dict) -> float:
    return round((ctx.now - parse_time(state["startedAt"])).total_seconds() / 60, 1)


def cmd_budget(ctx: Context, args: argparse.Namespace) -> int:
    """Decide whether a new item may be started, using countable proxies.

    Neither the agent nor the script can read token consumption during a run, so stop on elapsed
    minutes (`caps.minutes`) and the number of items put into this run's PR (`caps.itemsPerRun`).
    If `stop` is true, do not start a new item (an item in progress may be finished).
    """
    state = require_state(ctx)
    caps = ctx.caps
    elapsed = elapsed_minutes(ctx, state)
    implemented = len(pr_open_items(ctx))
    reasons = []
    if elapsed >= caps["minutes"]:
        reasons.append(f"elapsed {elapsed} min reached the cap of {caps['minutes']} min")
    if implemented >= caps["itemsPerRun"]:
        reasons.append(f"{implemented} implemented items reached the cap of {caps['itemsPerRun']}")
    emit({"elapsedMin": elapsed, "implemented": implemented, "stop": bool(reasons),
          "reasons": reasons, "caps": {"minutes": caps["minutes"], "itemsPerRun": caps["itemsPerRun"]}})
    return 0


def _report_name(ctx: Context, name: str) -> str:
    path = Path(name)
    if path.is_absolute():
        try:
            return os.path.relpath(path.resolve(), ctx.root).replace(os.sep, "/")
        except ValueError:
            return name
    return name.replace(os.sep, "/")


def cmd_measure(ctx: Context, args: argparse.Namespace) -> int:
    """Run jscpd with a fixed config; return and record only absolute clone and duplicated-line counts.

    The primary metrics are the ledger backlog (high + medium) and the cumulative adoptions and
    declines; jscpd is secondary. jscpd only sees token matches (lens 1), so neither the duplication
    rate nor thresholds go into the output or the records
    (targeting the rate pressures cheap moves such as wrong abstractions or extra excludes).
    The config (jscpd.json) and version are pinned in the repository so counts compare across nights.
    The run goes on even if measurement fails, so a failure returns null and error with exit code 0.
    """
    measure = ctx.config["measure"]
    result: dict = {"label": args.label, "clones": None, "duplicatedLines": None}
    out_dir = tempfile.mkdtemp(prefix="dedupe-jscpd-")
    try:
        report = None
        config_path = ctx.dir / measure["config"]
        if measure.get("tool") != "jscpd":
            result["error"] = f"unsupported measure tool {measure.get('tool')}"
        elif not config_path.exists():
            result["error"] = f"jscpd config not found: {config_path}"
        else:
            npx = os.environ.get("DEDUPE_NPX", "npx")
            cmd = [npx, "--yes", f"jscpd@{measure['version']}", "--silent", "--reporters", "json",
                   "--config", str(config_path), "--output", out_dir, str(ctx.root)]
            try:
                proc = run(cmd, cwd=ctx.root, timeout=MEASURE_TIMEOUT_SEC)
            except FileNotFoundError:
                proc = None
                result["error"] = f"{npx} not found"
            except subprocess.TimeoutExpired:
                proc = None
                result["error"] = f"did not finish within {MEASURE_TIMEOUT_SEC} seconds"
            except OSError as exc:
                proc = None
                result["error"] = f"cannot run {npx}: {exc}"
            if proc is not None:
                report_path = Path(out_dir) / "jscpd-report.json"
                if proc.returncode != 0:
                    tail = (proc.stderr or proc.stdout).strip().splitlines()[-1:] or [""]
                    result["error"] = f"jscpd failed with exit code {proc.returncode}: {tail[0]}"
                elif not report_path.exists():
                    result["error"] = "jscpd-report.json was not produced"
                else:
                    try:
                        report = json.loads(report_path.read_text(encoding="utf-8"))
                    except (json.JSONDecodeError, OSError) as exc:
                        result["error"] = f"cannot read jscpd-report.json: {exc}"
        if isinstance(report, dict):
            duplicates = [d for d in report.get("duplicates") or [] if isinstance(d, dict)]
            total = ((report.get("statistics") or {}).get("total") or {})
            clones = total.get("clones")
            result["clones"] = clones if isinstance(clones, int) else len(duplicates)
            lines = total.get("duplicatedLines")
            result["duplicatedLines"] = lines if isinstance(lines, int) else None
            if args.changed_since:
                result["seeds"] = clone_seeds(ctx, duplicates, args.changed_since)
    finally:
        shutil.rmtree(out_dir, ignore_errors=True)

    state = ctx.state
    result["recorded"] = False
    if state and state.get("startedAt"):
        state.setdefault("jscpd", {"before": None, "after": None})
        state["jscpd"][args.label] = {"clones": result["clones"], "duplicatedLines": result["duplicatedLines"]}
        ctx.save_state(state)
        result["recorded"] = True
    emit(result)
    return 0


def clone_seeds(ctx: Context, duplicates: list, since: str) -> list:
    """Format clones touching changed files, most tokens first, up to SEED_LIMIT of them."""
    proc = ctx.git("diff", "--name-only", since, check=False)
    changed = set(proc.stdout.split()) if proc.returncode == 0 else set()
    rows = []
    for dup in duplicates:
        first, second = dup.get("firstFile") or {}, dup.get("secondFile") or {}
        a, b = _report_name(ctx, str(first.get("name", ""))), _report_name(ctx, str(second.get("name", "")))
        if a not in changed and b not in changed:
            continue
        tokens = dup.get("tokens") or 0
        rows.append((-tokens, a, first.get("start"), b, second.get("start"),
                     f"{a}:{first.get('start')} <=> {b}:{second.get('start')} ({dup.get('lines')}L/{tokens}tok)"))
    rows.sort(key=lambda r: (r[0], r[1], str(r[2]), r[3], str(r[4])))
    return [r[5] for r in rows[:SEED_LIMIT]]


def cmd_issue_candidates(ctx: Context, args: argparse.Namespace) -> int:
    if ctx.config["issues"]["mode"] == "off":
        emit([])
        return 0
    state = ctx.fresh_state()
    already = int(state.get("issuesSet") or 0) if state else 0
    room = max(0, ctx.caps["issuesPerRun"] - already)
    candidates = []
    for item in ctx.ledger["items"]:
        if item.get("status") == "needs-decision" and not item.get("issue"):
            candidates.append({"kind": "item", **item})
    for finding in ctx.ledger["findings"]:
        if finding.get("status") == "open" and not finding.get("issue"):
            candidates.append({"kind": "finding", **finding})
    emit(candidates[:room])
    return 0


# ---------------------------------------------------------------- render


def render_issue(ctx: Context, record_id: str) -> str:
    approve = ctx.config["issues"]["approveLabel"]
    if FINDING_ID_RE.match(record_id):
        finding = finding_by_id(ctx, record_id)
        return "\n".join([
            "A non-duplication finding from the nightly dedupe scan. It has not been handled automatically.",
            "",
            "## Location",
            f"- `{finding.get('location')}`",
            "",
            "## Details",
            str(finding.get("note") or ""),
            "",
            "## How to close",
            "Close this once it is handled or judged unnecessary. The next run closes the ledger record too.",
            "",
            f"<!-- dedupe-ledger: {record_id} -->",
            "",
        ])
    item = item_by_id(ctx, record_id)
    locations = [f"- `{loc}`" for loc in item.get("locations") or []]
    return "\n".join([
        f"A duplication found by the nightly dedupe run that was not implemented automatically ({record_id}, "
        f"priority {item.get('priority')}, lens {item.get('lens')}).",
        "",
        "## Duplication",
        str(item.get("title") or ""),
        "",
        "## Locations",
        *locations,
        "",
        "## Plan",
        str(item.get("plan") or ""),
        "",
        "## Impact",
        str(item.get("impact") or ""),
        "",
        "## Why it was not implemented automatically",
        str(item.get("reason") or ""),
        "",
        "## How to give a verdict",
        "How this issue is closed goes straight back into the ledger, and the next run follows it.",
        "",
        "- **Close as not planned** → declined. This duplication will not be proposed again",
        f"- **Add the `{approve}` label** → the next run implements it automatically",
        "- **Close as completed** → the ledger records it as done",
        "",
        f"<!-- dedupe-ledger: {record_id} -->",
        "",
    ])


def read_runs(ctx: Context) -> list:
    if not ctx.runs_path.exists():
        return []
    runs = []
    for line in ctx.runs_path.read_text(encoding="utf-8").splitlines():
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(row, dict):
            runs.append(row)
    return runs


def _num(value: Any) -> str:
    return "-" if value is None else str(value)


def render_trend(ctx: Context, last: int) -> str:
    rows = read_runs(ctx)[-last:] if last > 0 else []
    lines = ["| Date | mode | Backlog high | Backlog medium | Adopted total | Declined total | Clones | Duplicated lines |",
             "| --- | --- | --- | --- | --- | --- | --- | --- |"]
    for row in rows:
        backlog = row.get("backlog") or {}
        totals = row.get("totals") or {}
        jscpd = row.get("jscpd") or {}
        measured = jscpd.get("after") or jscpd.get("before") or {}
        lines.append(f"| {row.get('runId')} | {row.get('mode')} | {_num(backlog.get('high'))} | "
                     f"{_num(backlog.get('medium'))} | {_num(totals.get('done'))} | "
                     f"{_num(totals.get('declined'))} | {_num(measured.get('clones'))} | "
                     f"{_num(measured.get('duplicatedLines'))} |")
    if not rows:
        lines.append("| (no records) | | | | | | | |")
    return "\n".join(lines) + "\n"


def render_pr(ctx: Context) -> str:
    state = ctx.fresh_state() or {}
    run_id = ctx.run_id
    ledger = ctx.ledger
    out = ["## Implemented items", "", "| ID | Priority | Title | Locations | Commit |", "| --- | --- | --- | --- | --- |"]
    implemented = pr_open_items(ctx)
    for item in implemented:
        locs = ", ".join(f"`{loc}`" for loc in item.get("locations") or [])
        out.append(f"| {item['id']} | {item.get('priority')} | {md_cell(item.get('title', ''))} | "
                   f"{locs} | {item.get('commit') or ''} |")
    if not implemented:
        out.append("| (none) | | | | |")
    added = [i for i in ledger["items"] if i.get("createdRun") == run_id]
    out += ["", "## Items added in this run", ""]
    if added:
        out += ["| ID | Status | Priority | Title |", "| --- | --- | --- | --- |"]
        out += [f"| {i['id']} | {i.get('status')} | {i.get('priority')} | {md_cell(i.get('title', ''))} |"
                for i in added]
    else:
        out.append("None")
    rec = state.get("reconcile") or {}
    if rec.get("done") or rec.get("declined"):
        out += ["", "## Outcomes of earlier runs", "",
                f"- Adopted: {', '.join(rec.get('done') or []) or 'none'}",
                f"- Declined: {', '.join(rec.get('declined') or []) or 'none'}"]
    counts = backlog_counts(ledger)
    out += ["", "## Backlog", "",
            f"High {counts['high']} / Medium {counts['medium']} / Low {counts['low']} / "
            f"Needs decision {counts['needsDecision']}"]
    jscpd = state.get("jscpd") or {}
    before, after = jscpd.get("before") or {}, jscpd.get("after") or {}
    out += ["", "## Measurement (jscpd, secondary metric)", "",
            "| | Clones | Duplicated lines |", "| --- | --- | --- |",
            f"| before | {_num(before.get('clones'))} | {_num(before.get('duplicatedLines'))} |",
            f"| after | {_num(after.get('clones'))} | {_num(after.get('duplicatedLines'))} |",
            "", "## Trend (last 7 runs)", ""]
    return "\n".join(out) + "\n" + render_trend(ctx, 7)


def cmd_render(ctx: Context, args: argparse.Namespace) -> int:
    if args.what == "issue":
        if not args.id:
            raise UsageError("render issue requires an ID")
        sys.stdout.write(render_issue(ctx, args.id))
    elif args.what == "pr":
        sys.stdout.write(render_pr(ctx))
    else:
        sys.stdout.write(render_trend(ctx, args.last))
    return 0


# ---------------------------------------------------------------- record-run / resume / validate


def cmd_record_run(ctx: Context, args: argparse.Namespace) -> int:
    state = ctx.fresh_state() or {}
    ledger = ctx.ledger
    run_id = ctx.run_id
    items = ledger["items"]
    base_sha = state.get("baseSha")
    if not base_sha:
        proc = ctx.git("rev-parse", "HEAD", check=False)
        base_sha = proc.stdout.strip() or None
    scan_state = state.get("scan") or {}
    rec = state.get("reconcile") or {}
    jscpd = state.get("jscpd") or {}
    # A manual run's elapsed time includes waiting for approval and is not comparable with
    # unattended runs, so it is not recorded
    manual = bool(state.get("manual")) or args.mode == "manual"
    timed = bool(state.get("startedAt")) and not manual
    row = {
        "runId": run_id,
        "mode": args.mode,
        "baseSha": base_sha,
        "durationMin": elapsed_minutes(ctx, state) if timed else None,
        "scan": {
            "mode": args.mode if args.mode in ("full", "incremental") else None,
            "changedFiles": scan_state.get("changedFiles", 0),
            "agents": args.agents,
        },
        "items": {
            "new": sum(1 for i in items if i.get("createdRun") == run_id),
            "implemented": len(pr_open_items(ctx)),
            "reverted": args.reverted,
            "needsDecisionNew": sum(1 for i in items if i.get("status") == "needs-decision"
                                    and i.get("updatedRun") == run_id),
        },
        "reconcile": {"done": len(rec.get("done") or []), "declined": len(rec.get("declined") or [])},
        "backlog": backlog_counts(ledger),
        "totals": {"done": sum(1 for i in items if i.get("status") == "done"),
                   "declined": sum(1 for i in items if i.get("status") == "declined")},
        "jscpd": {"before": jscpd.get("before"), "after": jscpd.get("after")},
        "gates": args.gates,
        "issuesCreated": args.issues_created,
        "branch": state.get("branch"),
        "notes": args.notes,
    }
    with ctx.runs_path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(row, ensure_ascii=False) + "\n")
    emit(row)
    return 0


def cmd_resume(ctx: Context, args: argparse.Namespace) -> int:
    ctx.ledger["declinedStreak"] = 0
    ctx.save_ledger()
    emit({"declinedStreak": 0})
    return 0


def cmd_validate(ctx: Context, args: argparse.Namespace) -> int:
    config = ctx.config
    errors = validate_config(ctx._config_raw, config) + validate_ledger(ctx.ledger)
    emit({"ok": not errors, "errors": errors})
    return 0 if not errors else 1


# ---------------------------------------------------------------- CLI


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--dir", help="ledger directory (default: this script's location)")
    parser.add_argument("--now", help="current time (ISO 8601; for tests)")
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--dir", default=argparse.SUPPRESS, help=argparse.SUPPRESS)
    common.add_argument("--now", default=argparse.SUPPRESS, help=argparse.SUPPRESS)
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("preflight", parents=[common], help="reconcile and decide the run mode")
    p.add_argument("--no-gh", action="store_true")
    p.add_argument("--manual", action="store_true",
                   help="manual run: run at the start of the work, on a work branch cut from the latest base")
    p.set_defaults(func=cmd_preflight)

    p = sub.add_parser("list", parents=[common], help="list items")
    p.add_argument("--status")
    p.add_argument("--priority")
    p.add_argument("--format", choices=("json", "table", "compact"), default="json")
    p.set_defaults(func=cmd_list)

    p = sub.add_parser("add", parents=[common], help="add an item")
    p.add_argument("--title", required=True)
    p.add_argument("--lens", type=int, required=True)
    p.add_argument("--priority", required=True)
    p.add_argument("--locations", required=True)
    p.add_argument("--plan", required=True)
    p.add_argument("--impact", required=True)
    p.add_argument("--status", choices=("open", "needs-decision"), default="open")
    p.add_argument("--reason")
    p.set_defaults(func=cmd_add)

    p = sub.add_parser("add-finding", parents=[common], help="add a non-duplication finding")
    p.add_argument("--title", required=True)
    p.add_argument("--location", required=True)
    p.add_argument("--note", required=True)
    p.set_defaults(func=cmd_add_finding)

    p = sub.add_parser("set", parents=[common], help="update an item")
    p.add_argument("id")
    p.add_argument("--status")
    p.add_argument("--priority")
    p.add_argument("--reason")
    p.add_argument("--commit")
    p.add_argument("--branch")
    p.add_argument("--issue", type=int)
    p.add_argument("--attempt", action="store_true")
    p.set_defaults(func=cmd_set)

    p = sub.add_parser("set-scan", parents=[common], help="update the scan record")
    p.add_argument("--mode", choices=("full", "incremental"), required=True)
    p.add_argument("--commit", required=True)
    p.set_defaults(func=cmd_set_scan)

    p = sub.add_parser("pick", parents=[common], help="items to implement in this run")
    p.add_argument("--limit", type=int)
    p.set_defaults(func=cmd_pick)

    p = sub.add_parser("budget", parents=[common], help="whether a cap has been reached")
    p.set_defaults(func=cmd_budget)

    p = sub.add_parser("measure", parents=[common], help="measure with jscpd")
    p.add_argument("--label", choices=("before", "after"), required=True)
    p.add_argument("--changed-since")
    p.set_defaults(func=cmd_measure)

    p = sub.add_parser("issue-candidates", parents=[common], help="items and findings that should become issues")
    p.set_defaults(func=cmd_issue_candidates)

    p = sub.add_parser("render", parents=[common], help="issue / PR body or trend table")
    p.add_argument("what", choices=("issue", "pr", "trend"))
    p.add_argument("id", nargs="?")
    p.add_argument("--last", type=int, default=7)
    p.set_defaults(func=cmd_render)

    p = sub.add_parser("record-run", parents=[common], help="append one line to runs.jsonl")
    p.add_argument("--mode", required=True)
    p.add_argument("--gates", choices=("pass", "baseline-same", "fail"), required=True)
    p.add_argument("--agents", type=int, default=0)
    p.add_argument("--reverted", type=int, default=0)
    p.add_argument("--issues-created", type=int, default=0)
    p.add_argument("--notes")
    p.set_defaults(func=cmd_record_run)

    p = sub.add_parser("resume", parents=[common], help="lift suspended")
    p.set_defaults(func=cmd_resume)

    p = sub.add_parser("validate", parents=[common], help="validate config.json and ledger.json")
    p.set_defaults(func=cmd_validate)
    return parser


def main(argv: list | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        ctx = Context(args.dir, args.now)
        return args.func(ctx, args)
    except UsageError as exc:
        print(f"ledger: {exc}", file=sys.stderr)
        return 2
    except EnvError as exc:
        print(f"ledger: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
