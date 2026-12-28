#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Read and write the dedupe ledger without involving agent judgment.

Usage:
    python3 .maintenance/dedupe/ledger.py <command> [options]

Copied into the target repository as `.maintenance/dedupe/ledger.py`. It reads and writes
`config.json` (settings), `ledger.json` (items, decisions and scan records) and `runs.jsonl`
(per-run figures) in the same directory. The ledger directory is where this script lives; `--dir`
overrides it. So that it runs standalone wherever it is copied, it imports nothing outside the
standard library and no sibling files (runs on Python 3.9).

Source: https://github.com/k0kishima/dedupe-refactor

Why the ledger lives inside the target repository under Git:
    A fresh clone, another machine and another person all need what earlier runs decided. A file
    works on any host, and ledger diffs are reviewed in the same PR as the code.
    Using issues as the ledger is rejected: it adds public events and is hard to read and write
    deterministically.

Every run is started by a person and stops for that person's approval. `preflight` runs on a work
branch at the start, and `record-run` appends one row at the end. Earlier versions also had an
unattended mode in which a scheduled agent treated high and medium items as approved. It was removed
on 2026-12-28: the approval moved from before the change to after it, quiet nights produced state-only
PRs for a person to merge, and a review of consecutive nights found four ways for the loop to stall or
repeat work without leaving a record. A person who wants work done overnight can hand an approved item
to any scheduler as an issue (`render issue`); the approval then still happens first.

State needed only during a run (run ID, base SHA, reconcile results, measurements) is kept in the
Git directory (`git rev-parse --git-path dedupe-run.json`), so the working tree stays clean and
the file is private to the checkout. `DEDUPE_STATE_DIR` overrides the location. The state belongs
to the branch `preflight` ran on and has no time limit: a run that waits days for approval is still
the same run. A ledger edit also carries a temporary pendingRun checkpoint to recover that run
after a clone. record-run removes the checkpoint. Only the local state stores detector evidence.

The ledger holds three kinds of records (schema 3):
    Item D-0001     A candidate for consolidation. It has a priority, a resolution approach and an
                    impact. It ends as done (adopted), declined (a person turned it down),
                    withdrawn (the agent withdrew it on verification) or stale (the location
                    vanished or the withdrawal expired).
    Finding F-0001  An observation other than duplication (a suspected bug, etc.).
    Decision K-0001 A decision not to consolidate (`keep`). It carries the locations, the reason, and
                    the run and commit that made the decision; its status is active or expired.

Decisions not to consolidate are recorded because most of the decisions made during an inventory are
of this kind, and if they survive only in conversation, the next full scan finds the same candidate
and has to decide again (on 2026-12-04, in a TypeScript monorepo of about 73,000 lines, most of the
decisions of a scan by 5 scan agents and about 520,000 tokens were of this kind). They are a separate
record rather than a new item status because something that never became a candidate (excluded before
it reached the table) has no priority or resolution approach, and mixing it into items would leave a
path by which it is counted as a candidate somewhere in the backlog.

declined and withdrawn are kept apart so that the declined total in the trend table counts human
decisions only. The declined total is read as a signal to revisit the exclusions, so mixing in what
the agent dropped on its own verification would give a false signal (on 2026-12-04, in a TypeScript
monorepo of about 73,000 lines, 3 items dropped by the verification after approval and before
implementation could only be recorded as declined, and the declined total showed 3). Distinguishing
them by the reason field is rejected: every aggregate that counts by status would have to look at the
distinction, and missing it would mix them silently. Like a decision not to consolidate, a withdrawal
expires when the locations change substantially after the decision (it becomes stale, and the next
scan revisits it). A human rejection never expires (it does not move until a person sets it back to
open).

Schema 1 and 2 ledgers are read as schema 3 on load, and writing makes them schema 3. Schema 3 drops
the bookkeeping of unattended runs (`reconciledPrs`, `declinedStreak`) and changes how detector pairs
are matched to decisions (`cloneMatching` in runs.jsonl). An older ledger.py rejects a schema 3 ledger
at validation, so a copy that was not updated stops rather than proceeding with the old rules. Keys of
`config.json` that only unattended runs used (`gates`, `caps`, `restricted`, `issues`,
`branchPrefix`) are ignored. For items that were recorded as declined back in schema 1, when they were
really withdrawals, use `migrate --withdrawn <ID,...>` to reassign them.

Stdout is JSON unless specified otherwise. Exit codes: 0 = success, 1 = environment or validation
failure, 2 = usage error or disallowed state transition. Every command accepts `--now ISO` so that
time-dependent decisions (the full-scan due date) can be pinned in tests.

External commands: git comes from PATH. npx can be replaced with the env var `DEDUPE_NPX` (default
`npx`). The script never contacts a hosting service.
"""

from __future__ import annotations

import argparse
from collections import Counter
import copy
import datetime as dt
import fnmatch
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from typing import Any
import uuid

# config.json and ledger.json each count their own schema. config.json is repository-specific and is
# not overwritten after deployment, so a change to the ledger's shape does not raise the config schema
# (raising it would make the deployed config.json fail validation and stop preflight)
CONFIG_SCHEMA = 1
LEDGER_SCHEMA = 3
# Schemas of old ledgers that can be converted to the current shape on load
UPGRADABLE_SCHEMAS = (1, 2)
# Top-level keys that only unattended runs wrote. Dropped on load so that they do not linger
RETIRED_LEDGER_KEYS = ("reconciledPrs", "declinedStreak")
ITEM_STATUSES = ("open", "pr-open", "done", "declined", "withdrawn", "needs-decision", "stale")
FINDING_STATUSES = ("open", "issue", "closed")
KEPT_STATUSES = ("active", "expired")
PRIORITIES = ("high", "medium", "low")
ITEM_ID_RE = re.compile(r"^D-(\d{4,})$")
FINDING_ID_RE = re.compile(r"^F-(\d{4,})$")
KEPT_ID_RE = re.compile(r"^K-(\d{4,})$")
LINE_SUFFIX_RE = re.compile(r":\d+(?:-\d+)?$")
# How large a change expires a decision not to consolidate (changed lines per file / lines at the time
# of the decision). The reasoning is in the docstring of judgment_drift
JUDGMENT_CHURN_RATIO = 0.5
# Item statuses that count as already handled by the ledger and are therefore left out of the undecided
# clone count. stale means the location vanished or a withdrawal expired, and counts as not handled
JUDGED_ITEM_STATUSES = ("open", "pr-open", "declined", "withdrawn", "needs-decision")

# Allowed state transitions. declined is a human rejection, so it never moves unless a person
# explicitly sets it back to open (a guard against re-proposing it). withdrawn is what the agent
# withdrew on verification, and it can only be entered from open (needs-decision awaits a human
# decision, so the agent does not withdraw it; pr-open is reverted to open first and then withdrawn).
# withdrawn -> stale is expiry, and only reconciliation does it. needs-decision -> pr-open needs
# --reason recording the person's approval (cmd_set).
# done -> open corrects an adoption that did not hold: the ledger row reaches the base branch even when
# a reviewer reverted that item's commit inside the PR, and without a way back the item stayed adopted
# and counted forever. It needs --reason and keeps a `reopened` record. A copy that came back after a
# real adoption is not this case: record it as a new item with `add --recurrence-of`.
TRANSITIONS = {
    "open": ("pr-open", "needs-decision", "stale", "declined", "withdrawn"),
    "pr-open": ("open", "declined"),
    "needs-decision": ("open", "pr-open", "declined", "stale"),
    "declined": ("open",),
    "withdrawn": ("open",),
    "stale": ("open",),
    "done": ("open",),
}

# Defaults for config.json. Missing keys are filled from here (dicts merge one level at a time,
# lists are replaced). Unknown keys are ignored, so a config.json deployed by an earlier version
# keeps working
DEFAULT_CONFIG: dict = {
    "schema": CONFIG_SCHEMA,
    "baseBranch": "main",
    "scan": {"exclude": ["**/node_modules/**"], "fullIntervalDays": 30, "incrementalMaxFiles": 80},
    "measure": {"tool": "jscpd", "version": "5.4.3", "config": "jscpd.json"},
}

MEASURE_TIMEOUT_SEC = 180
SEED_LIMIT = 20
# How detector pairs are tied to ledger records (clone_key). Recorded on every run row so that the
# undecided series is compared only within one rule
CLONE_MATCHING = "fragment-occurrences-v3"
_UNSET: Any = object()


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


def run(
    cmd: list, cwd: Path | None = None, timeout: float | None = 60
) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd, cwd=str(cwd) if cwd else None, capture_output=True, text=True, timeout=timeout
    )


def state_dir() -> str | None:
    """An explicit location for the run state (`DEDUPE_STATE_DIR`). None means the Git directory."""
    return os.environ.get("DEDUPE_STATE_DIR") or None


def deep_merge(base: dict, override: dict) -> dict:
    merged = copy.deepcopy(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            merged[key] = deep_merge(merged[key], value)
        else:
            merged[key] = copy.deepcopy(value)
    return merged


def strip_line(location: str) -> str:
    path = LINE_SUFFIX_RE.sub("", location.strip())
    return path[2:] if path.startswith("./") else path


def id_number(item_id: str) -> int:
    match = ITEM_ID_RE.match(item_id) or FINDING_ID_RE.match(item_id) or KEPT_ID_RE.match(item_id)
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
        self.ledger_schema_on_disk: Any = None
        self._state: dict | None = None
        self._fresh: Any = _UNSET
        self._state_path: Path | None = None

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

    def git(
        self, *args: str, check: bool = True, timeout: float = 120
    ) -> subprocess.CompletedProcess:
        try:
            proc = run(["git", *args], cwd=self.root, timeout=timeout)
        except (OSError, subprocess.SubprocessError) as exc:
            if check:
                raise EnvError(f"git {' '.join(args)} could not be run: {exc}") from exc
            return subprocess.CompletedProcess(args, 1, "", str(exc))
        if check and proc.returncode != 0:
            raise EnvError(f"git {' '.join(args)} failed: {proc.stderr.strip()}")
        return proc

    def branch(self) -> str:
        return self.git("symbolic-ref", "--quiet", "--short", "HEAD", check=False).stdout.strip()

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
            self._config = (
                deep_merge(DEFAULT_CONFIG, raw)
                if isinstance(raw, dict)
                else copy.deepcopy(DEFAULT_CONFIG)
            )
        return self._config

    @property
    def ledger(self) -> dict:
        if self._ledger is None:
            self._ledger = self.load_ledger()
        return self._ledger

    def load_ledger(self) -> dict:
        if not self.ledger_path.is_file():
            raise EnvError(
                "ledger.json is missing; restore the tracked file or use ledger_setup.py for a new deployment"
            )
        try:
            data = json.loads(self.ledger_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise EnvError(f"cannot read ledger.json: {exc}") from exc
        if not isinstance(data, dict):
            raise EnvError("ledger.json top level is not an object")
        if not all(key in data for key in ("schema", "nextId", "items")):
            raise EnvError("incomplete ledger.json; restore the original ledger before continuing")
        self.ledger_schema_on_disk = data.get("schema")
        return normalize_ledger(data)

    def save_ledger(self) -> bool:
        """Keep a portable checkpoint only while the ledger has unfinished edits.

        A new clone loses the checkout's state. Persist identity, reconciliation and scan
        facts alongside those edits, never machine paths or detector evidence. An old
        checkout must not silently attribute edits to a date or another run.
        """
        state = self.fresh_state()
        pending = self.ledger.get("pendingRun")
        if pending is not None and (
            not isinstance(pending, dict) or not state or pending.get("runId") != state["runId"]
        ):
            raise EnvError(
                "unfinished ledger edits: use preflight --continue on the original branch"
            )
        if state:
            checkpoint = {
                key: state[key]
                for key in ("runId", "branch", "baseBranch", "baseSha", "startedAt", "reconcile")
            }
            checkpoint["scanned"] = state.get("scanned")
            checkpoint["changedFiles"] = state["scan"]["changedFiles"]
            checkpoint["since"] = state["scan"]["since"]
            checkpoint["scanHead"] = state["scanHead"]
            self.ledger["pendingRun"] = checkpoint
        return write_if_changed(self.ledger_path, dump_json(self.ledger))

    # --- Run state

    @property
    def state_path(self) -> Path:
        """Where the run state is kept. Inside the Git directory, so it is per checkout (each worktree
        has its own), outside the working tree, and not in a temp directory that other users of the
        machine can write to."""
        if self._state_path is None:
            digest = hashlib.sha1(str(self.root).encode("utf-8")).hexdigest()[:12]
            override = state_dir()
            proc = (
                None
                if override
                else self.git("rev-parse", "--git-path", "dedupe-run.json", check=False)
            )
            if override:
                if not Path(override).is_absolute() or Path(override).resolve().is_relative_to(
                    self.root
                ):
                    raise EnvError(
                        "DEDUPE_STATE_DIR must be an absolute path outside the working tree"
                    )
                self._state_path = Path(override) / f"dedupe-run-{digest}.json"
            elif proc is not None and proc.returncode == 0 and proc.stdout.strip():
                self._state_path = (self.root / proc.stdout.strip()).resolve()
            else:
                raise EnvError("cannot locate the checkout Git directory for run state")
        return self._state_path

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
        self._fresh = _UNSET
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        write_if_changed(self.state_path, dump_json(state))

    def fresh_state(self) -> dict | None:
        """Return the run state only while it belongs to the run in progress on this branch.

        The run is the one `preflight` started: same branch, its base commit still in this history,
        and not yet recorded by `record-run`. There is no time limit. A limit of 24 hours used to end
        the state while a person was still deciding on the table, after which the run could neither
        be recorded nor restarted (preflight refuses a branch whose ledger already changed).
        """
        if self._fresh is _UNSET:
            state = self.state
            fresh = None
            if state and state.get("runId") and state.get("baseSha") and not state.get("recorded"):
                if "scanHead" not in state:
                    raise EnvError(
                        "unfinished run from an older script; finish with that version or "
                        "use preflight --restart on a clean work branch"
                    )
                current = self.branch()
                if state.get("branch") == current and self.is_ancestor(state["baseSha"]):
                    fresh = state
            self._fresh = fresh
        return self._fresh

    @property
    def run_id(self) -> str:
        state = self.fresh_state()
        if state and state.get("runId"):
            return state["runId"]
        return self.now.strftime("%Y-%m-%d")


def empty_ledger() -> dict:
    return {
        "schema": LEDGER_SCHEMA,
        "kind": "dedupe",
        "nextId": 1,
        "nextFindingId": 1,
        "nextKeptId": 1,
        "scan": {"lastFullScanAt": None, "lastFullScanCommit": None, "lastScanCommit": None},
        "items": [],
        "findings": [],
        "kept": [],
    }


def normalize_ledger(data: dict) -> dict:
    """Fill missing top-level keys with defaults and read an old schema as the current shape.

    validate checks the shape. Schema 2 added `nextKeptId` and `kept`; schema 3 dropped the keys in
    RETIRED_LEDGER_KEYS. Neither changes what a record means, so an old ledger is read as the current
    one without a migration command.
    """
    ledger = empty_ledger()
    ledger.update(data)
    scan = empty_ledger()["scan"]
    if isinstance(data.get("scan"), dict):
        scan.update(data["scan"])
    ledger["scan"] = scan
    if ledger.get("schema") in UPGRADABLE_SCHEMAS:
        ledger["schema"] = LEDGER_SCHEMA
    if ledger.get("schema") == LEDGER_SCHEMA:
        for key in RETIRED_LEDGER_KEYS:
            ledger.pop(key, None)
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
    if config.get("schema") != CONFIG_SCHEMA:
        errors.append(f"config.schema must be {CONFIG_SCHEMA}")
    if not isinstance(config.get("baseBranch"), str) or not config["baseBranch"]:
        errors.append("config.baseBranch must be a non-empty string")
    scan = config.get("scan")
    if not isinstance(scan, dict):
        errors.append("config.scan must be an object")
    else:
        if not (
            isinstance(scan.get("exclude"), list)
            and all(isinstance(p, str) for p in scan["exclude"])
        ):
            errors.append("config.scan.exclude must be an array of strings")
        if not _is_int(scan.get("fullIntervalDays"), 1):
            errors.append("config.scan.fullIntervalDays must be an integer >= 1")
        if not _is_int(scan.get("incrementalMaxFiles"), 0):
            errors.append("config.scan.incrementalMaxFiles must be an integer >= 0")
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
    if ledger.get("schema") != LEDGER_SCHEMA:
        errors.append(
            f"ledger.schema must be {LEDGER_SCHEMA} (this ledger.py can read "
            f"{' / '.join(map(str, (*UPGRADABLE_SCHEMAS, LEDGER_SCHEMA)))})"
        )
    if "pendingRun" in ledger:
        p = ledger["pendingRun"]
        if not (
            isinstance(p, dict)
            and all(
                isinstance(p.get(k), str) and p[k]
                for k in ("branch", "baseBranch", "startedAt", "runId", "baseSha")
            )
            and re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", p["baseSha"])
            and re.fullmatch(r"\d{4}-\d{2}-\d{2}-[0-9a-f]{12}", p["runId"])
            and all(
                isinstance(sha, str) and re.fullmatch(r"[0-9a-f]{7,64}", sha)
                for sha in (p.get("scanHead"), p.get("since") or p["baseSha"])
            )
            and p.get("scanned") in (None, "full", "incremental")
            and _is_int(p.get("changedFiles"))
            and isinstance(p.get("reconcile"), dict)
            and all(isinstance(p["reconcile"].get(k), list) for k in ("done", "expired", "stale"))
        ):
            errors.append("ledger.pendingRun is invalid")
    if ledger.get("kind") != "dedupe":
        errors.append('ledger.kind must be "dedupe"')
    for key in ("nextId", "nextFindingId", "nextKeptId"):
        if not _is_int(ledger.get(key), 1):
            errors.append(f"ledger.{key} must be an integer >= 1")
    scan = ledger["scan"]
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
            next_id = ledger.get("nextId", 0)
            if _is_int(next_id, 1) and id_number(item_id) >= next_id:
                errors.append(f"{where}.id {item_id} is not below nextId")
        if item.get("status") not in ITEM_STATUSES:
            errors.append(f"{where}.status must be one of ({' / '.join(ITEM_STATUSES)})")
        if item.get("priority") not in PRIORITIES:
            errors.append(f"{where}.priority must be one of ({' / '.join(PRIORITIES)})")
        if not (
            isinstance(item.get("locations"), list)
            and all(isinstance(x, str) for x in item["locations"])
        ):
            errors.append(f"{where}.locations must be an array of strings")
        if not isinstance(item.get("title"), str):
            errors.append(f"{where}.title must be a string")
        if not _is_int(item.get("lens"), 1):
            errors.append(f"{where}.lens must be an integer >= 1")
        if item.get("attempts") is not None and not _is_int(item.get("attempts"), 0):
            errors.append(f"{where}.attempts must be an integer >= 0")
        if item.get("issue") is not None and not _is_int(item.get("issue"), 1):
            errors.append(f"{where}.issue must be an issue number or null")
        if item.get("pr") is not None and not _is_int(item.get("pr"), 1):
            errors.append(f"{where}.pr must be a PR number or null")
        sites = (item.get("sitesBefore"), item.get("sitesAfter"))
        if sites != (None, None) and sites_error(*sites):
            errors.append(f"{where}.sitesBefore / sitesAfter: {sites_error(*sites)}")
        if item.get("target") is not None and not isinstance(item["target"], str):
            errors.append(f"{where}.target must be a string")
        reviews = item.get("reviews", [])
        if not isinstance(reviews, list) or not all(
            isinstance(r, dict) and r.get("outcome") in ("maintained", "retired") for r in reviews
        ):
            errors.append(f"{where}.reviews must contain follow-up observations")
    adopted = {
        i["id"]
        for i in items
        if isinstance(i, dict) and i.get("status") == "done" and isinstance(i.get("id"), str)
    }
    for item in items:
        if isinstance(item, dict) and item.get("recurrenceOf") is not None:
            parent = item["recurrenceOf"]
            if not isinstance(parent, str) or parent not in adopted or parent == item.get("id"):
                errors.append("recurrenceOf must reference another adopted item")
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
            errors.append(f"{where}.status must be one of ({' / '.join(FINDING_STATUSES)})")
        if finding.get("issue") is not None and not _is_int(finding.get("issue"), 1):
            errors.append(f"{where}.issue must be an issue number or null")
    kept = ledger.get("kept")
    if not isinstance(kept, list):
        errors.append("ledger.kept must be an array")
        kept = []
    seen = set()
    for i, record in enumerate(kept):
        where = f"ledger.kept[{i}]"
        if not isinstance(record, dict):
            errors.append(f"{where} must be an object")
            continue
        kept_id = record.get("id")
        if not (isinstance(kept_id, str) and KEPT_ID_RE.match(kept_id)):
            errors.append(f"{where}.id must look like K-0001")
        elif kept_id in seen:
            errors.append(f"{where}.id {kept_id} is duplicated")
        else:
            seen.add(kept_id)
            next_id = ledger.get("nextKeptId", 0)
            if _is_int(next_id, 1) and id_number(kept_id) >= next_id:
                errors.append(f"{where}.id {kept_id} is not below nextKeptId")
        if record.get("status") not in KEPT_STATUSES:
            errors.append(f"{where}.status must be one of ({' / '.join(KEPT_STATUSES)})")
        if not (
            isinstance(record.get("locations"), list)
            and record["locations"]
            and all(isinstance(x, str) for x in record["locations"])
        ):
            errors.append(f"{where}.locations must be an array of one or more strings")
        for key in ("title", "reason"):
            if not isinstance(record.get(key), str) or not record[key]:
                errors.append(f"{where}.{key} must be a non-empty string")
        if record.get("lens") is not None and not _is_int(record.get("lens"), 1):
            errors.append(f"{where}.lens must be an integer >= 1 or null")
        if record.get("decidedCommit") is not None and not isinstance(
            record.get("decidedCommit"), str
        ):
            errors.append(f"{where}.decidedCommit must be a string or null")
    for record in items + kept:
        if isinstance(record, dict):
            keys = record.get("cloneKeys", [])
            if not isinstance(keys, list) or not all(isinstance(k, str) for k in keys):
                errors.append("cloneKeys must be a list of strings")
            pairs = record.get("clonePairs", [])
            if not isinstance(pairs, list) or not all(
                isinstance(pair, list) and len(pair) == 3 and all(isinstance(x, str) for x in pair)
                for pair in pairs
            ):
                errors.append("clonePairs must contain two locations and a key per pair")
    return errors


# ---------------------------------------------------------------- Reconciliation


def reconcile(ctx: Context, ledger: dict) -> dict:
    """Feed the outcomes of earlier runs back into the ledger, using only what Git shows.

    R1 adoption: items that are `pr-open` in the base branch's ledger become `done`. Ledger updates
       ride in the same branch as the implementation, so if the ledger line reached the base, the
       work was merged. Merge commits, squash and local merges all give the same verdict. Judging by
       PR state would mistake a PR closed after a local merge for a rejection, and ancestry checks
       fail after a squash. The row can arrive without its code when a reviewer reverts one item
       inside the PR; that is corrected by hand with `set <ID> --status open --reason ...`.
    R2 vanished locations: `open` / `needs-decision` items none of whose location files exist become
       `stale`.
    R3 expiry of decisions: active decisions not to consolidate, and withdrawn items, whose locations
       changed substantially after the decision (judgment_drift) get the decision set to `expired`
       and the item set to `stale`. The next scan revisits them.

    A rejection is recorded by the person who made it (`set <ID> --status declined`). Earlier versions
    also read rejections from closed PRs of unattended runs; that went away with those runs.
    The same input gives the same result.
    """
    run_id = ctx.run_id
    result: dict = {"done": [], "stale": [], "expired": []}

    for item in ledger["items"]:
        if item.get("status") == "pr-open":
            item["status"] = "done"
            item["updatedRun"] = run_id
            result["done"].append(item["id"])

    for item in ledger["items"]:
        if item.get("status") not in ("open", "needs-decision"):
            continue
        paths = [strip_line(loc) for loc in item.get("locations") or []]
        if paths and not any((ctx.root / p).exists() for p in paths):
            if item["status"] == "needs-decision":
                item["pendingDecision"] = item.get("reason") or "awaiting human judgment"
            item["status"] = "stale"
            item["reason"] = "all location files are gone"
            item["updatedRun"] = run_id
            result["stale"].append(item["id"])

    for record in ledger["kept"]:
        if record.get("status") != "active":
            continue
        drift = judgment_drift(ctx, record.get("locations") or [], record.get("decidedCommit"))
        if drift:
            record["status"] = "expired"
            record["expiredRun"] = run_id
            record["expiredReason"] = drift
            result["expired"].append(record["id"])
    for item in ledger["items"]:
        if item.get("status") != "withdrawn":
            continue
        drift = judgment_drift(ctx, item.get("locations") or [], item.get("decidedCommit"))
        if drift:
            item["status"] = "stale"
            item["reason"] = (
                f"the locations changed after the withdrawal (to be revisited): {drift}"
            )
            item["updatedRun"] = run_id
            result["expired"].append(item["id"])
    result["expired"].sort(key=lambda record_id: (record_id[0], id_number(record_id)))
    return result


def judgment_drift(ctx: Context, locations: list, commit: str | None) -> str | None:
    """Return the gist of a large change to the locations since the decision. Return None if nothing changed or it cannot be determined.

    Measured from the commit at the time of the decision, the decision is considered expired when any
    location file is gone or the changed lines (the larger of added and deleted) reach
    JUDGMENT_CHURN_RATIO of the line count at the time of the decision.

    It measures per file because a location has only a start line and no range. Line numbers shift
    with every edit, so measuring by overlap of line ranges would expire a decision on a small edit
    and defeat the point of keeping it. In exchange, a rewrite of only part of a large file does not
    expire it (a known trade-off). Expiring by age (N days) is rejected because it would make people
    revisit decisions about code that has not changed. If the commit at the time of the decision is
    not available locally (a shallow clone, etc.), it cannot be determined, so the decision is not
    expired. Erring toward expiry would make a shallow-clone environment revisit every decision on
    every run.
    """
    if not commit or ctx.git("cat-file", "-e", f"{commit}^{{commit}}", check=False).returncode != 0:
        return None
    files = sorted({strip_line(loc) for loc in locations if strip_line(loc)})
    missing = [path for path in files if not (ctx.root / path).is_file()]
    if missing:
        return f"a location file is gone: {', '.join(missing)}"
    proc = ctx.git("diff", "--numstat", "--no-renames", commit, "HEAD", "--", *files, check=False)
    if proc.returncode != 0:
        return None
    for line in proc.stdout.splitlines():
        parts = line.split("\t", 2)
        if len(parts) != 3 or not parts[0].isdigit() or not parts[1].isdigit():
            continue  # binary files have no line count
        added, deleted, path = int(parts[0]), int(parts[1]), parts[2]
        try:
            now_lines = len(
                (ctx.root / path).read_text(encoding="utf-8", errors="replace").splitlines()
            )
        except OSError:
            continue
        before_lines = max(now_lines - added + deleted, 1)
        if max(added, deleted) / before_lines >= JUDGMENT_CHURN_RATIO:
            return (
                f"{path} changed substantially since the decision"
                f" (+{added} -{deleted}, {before_lines} lines at the time of the decision)"
            )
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


# ---------------------------------------------------------------- Scan range


def changed_files(ctx: Context, since: str, head: str = "HEAD") -> list:
    """Files changed in since..HEAD, excluding the exclude globs and the ledger directory."""
    proc = ctx.git("diff", "--name-only", f"{since}..{head}")
    excludes = list(ctx.config["scan"]["exclude"])
    ledger_prefix = f"{ctx.rel_dir}/" if ctx.rel_dir else None
    files = []
    for path in proc.stdout.splitlines():
        path = path.strip()
        if (
            not path
            or (ledger_prefix and path.startswith(ledger_prefix))
            or is_excluded(path, excludes)
        ):
            continue
        files.append(path)
    return sorted(set(files))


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
            reasons.append(f"at least {days} days have passed since the last full scan")
    if changed is None:
        if scan.get("lastScanCommit"):
            reasons.append("the last scan commit is not in history")
        elif last_full:
            reasons.append("no scan commit on record")
    elif changed > ctx.config["scan"]["incrementalMaxFiles"]:
        reasons.append(
            f"the number of changed files ({changed}) exceeds the incremental scan limit"
            f" of {ctx.config['scan']['incrementalMaxFiles']} files"
        )
    return reasons


# ---------------------------------------------------------------- Commands


def base_ref(ctx: Context, base_branch: str) -> str:
    """A clone of a topic branch may have only origin's tracking ref for the base."""
    for ref in (f"refs/heads/{base_branch}", f"refs/remotes/origin/{base_branch}"):
        if (
            ctx.git("rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}", check=False).returncode
            == 0
        ):
            return ref
    raise EnvError(
        f"missing {base_branch} and origin/{base_branch}; fetch and verify the base first"
    )


def work_base_sha(ctx: Context, base_branch: str, current: str) -> str:
    """Only reconcile the base ledger. A work branch's own pr-open entries are unmerged."""
    base_sha = ctx.git("rev-parse", base_ref(ctx, base_branch)).stdout.strip()
    if not ctx.is_ancestor(base_sha):
        raise EnvError(f"the work branch {current} is not cut from the latest {base_branch} commit")
    if (
        ctx.git(
            "diff", "--quiet", base_sha, "HEAD", "--", ctx.rel("ledger.json"), check=False
        ).returncode
        != 0
    ):
        raise EnvError(
            "the work branch's ledger differs from the base branch (run preflight at the "
            "start of the work; to reopen a run whose state was lost, use preflight --continue)"
        )
    return base_sha


def cmd_preflight(ctx: Context, args: argparse.Namespace) -> int:
    """Start a run: reconcile, report what a scan should cover, and open the run state.

    `scan.fullDue` and `scan.reasons` are advice. The person decides the range; the default for a
    run is a full scan.

    `--continue` reopens a run on a work branch whose ledger already changed, for when the run state
    was lost (another machine, a fresh clone, a removed Git directory). It skips reconciliation:
    the `pr-open` rows on this branch are this run's own and have not reached the base. Without it
    such a run could be neither recorded nor restarted. Uncommitted changes are allowed, since they
    are the work in progress.
    """
    config = ctx.config  # loading it also sets _config_raw
    errors = validate_config(ctx._config_raw, config) + validate_ledger(ctx.ledger)
    if errors:
        raise EnvError("validation failed: " + "; ".join(errors))
    base_branch = config["baseBranch"]
    current = ctx.branch()
    if not current or current == base_branch:
        raise UsageError("preflight requires a work branch, not the base branch or detached HEAD")
    ledger = ctx.ledger
    pending = ledger.get("pendingRun")
    resumed = bool(args.resume)
    state = None if args.restart else ctx.fresh_state()
    if ctx.state and not ctx.state.get("recorded") and not args.restart:
        if not state or not resumed:
            raise EnvError(
                "an unfinished run exists: use preflight --continue on its branch, "
                "or --restart on a clean branch to discard local state"
            )
    if resumed:
        check_run_history(ctx)
        checkpoint = state or pending
        if (
            not checkpoint
            or checkpoint["branch"] != current
            or checkpoint["baseBranch"] != base_branch
        ):
            raise UsageError("no unfinished run for this branch and base")
        run_id = checkpoint["runId"]
        if any(row.get("runId") == run_id for row in read_runs(ctx)):
            raise UsageError("this run is already recorded")
        base_sha = checkpoint["baseSha"]
        if not ctx.is_ancestor(base_sha) or not ctx.is_ancestor(
            base_sha, base_ref(ctx, base_branch)
        ):
            raise EnvError("the original base is no longer in both histories")
        if pending and pending["runId"] != run_id:
            raise EnvError("checkout and ledger belong to different runs")
        if (
            not pending
            and ctx.git(
                "diff", "--quiet", base_sha, "--", ctx.rel("ledger.json"), check=False
            ).returncode
        ):
            raise EnvError("unattributed ledger changes; restore the run checkpoint first")
        if state:
            emit(
                {
                    "runId": run_id,
                    "branch": current,
                    "base": {"branch": base_branch, "sha": base_sha},
                    "backlog": backlog_counts(ledger),
                    "scan": state["scan"],
                    "reconcile": state["reconcile"],
                    "ledgerChanged": False,
                    "continued": True,
                }
            )
            return 0
        rec = checkpoint["reconcile"]
    else:
        if ctx.git("status", "--porcelain").stdout.strip():
            raise EnvError("the working tree has uncommitted changes")
        base_sha = work_base_sha(ctx, base_branch, current)
        if pending:
            raise EnvError(
                "unfinished ledger edits; use preflight --continue on the original branch"
            )
        run_id = f"{ctx.now.date()}-{uuid.uuid4().hex[:12]}"
        ctx._fresh = {"runId": run_id}
        rec = reconcile(ctx, ledger)

    # From here on `pending` is set exactly when an interrupted run is being resumed without local state
    scan_head = pending["scanHead"] if pending else ctx.git("rev-parse", "HEAD").stdout.strip()
    since = pending.get("since") if pending else ledger["scan"].get("lastScanCommit")
    changed_list: list = []
    changed: int | None = None
    if (
        since
        and ctx.git("cat-file", "-e", f"{since}^{{commit}}", check=False).returncode == 0
        and ctx.is_ancestor(since)
    ):
        changed_list = changed_files(ctx, since, scan_head)
        changed = len(changed_list)
    full_reasons = full_scan_reasons(ctx, ledger, changed)
    ledger_changed = not resumed and ctx.ledger_path.read_text(encoding="utf-8") != dump_json(
        ledger
    )
    ctx.changed_path.parent.mkdir(parents=True, exist_ok=True)
    ctx.changed_path.write_text("".join(f"{p}\n" for p in changed_list), encoding="utf-8")

    output = {
        "runId": run_id,
        "branch": current,
        "base": {"branch": base_branch, "sha": base_sha},
        "backlog": backlog_counts(ledger),
        "scan": {
            "fullDue": bool(full_reasons),
            "reasons": full_reasons,
            "since": since if changed is not None else None,
            "changedFiles": changed or 0,
            "changedFilesPath": str(ctx.changed_path),
        },
        "reconcile": rec,
        "ledgerChanged": ledger_changed,
        "continued": resumed,
    }
    state = {
        "root": str(ctx.root),
        "scanHead": scan_head,
        "startedAt": iso(ctx.now),
        "runId": run_id,
        "branch": current,
        "baseBranch": base_branch,
        "baseSha": base_sha,
        "scan": output["scan"],
        "reconcile": rec,
        "jscpd": {"before": None, "after": None},
    }
    if pending:
        state.update(scanned=pending.get("scanned"), startedAt=pending["startedAt"], recovered=True)
        state["scan"]["changedFiles"] = pending["changedFiles"]
    ctx.save_state(state)
    if ledger_changed:
        ctx.save_ledger()
    emit(output)
    return 0


def item_by_id(ctx: Context, item_id: str) -> dict:
    for item in ctx.ledger["items"]:
        if item.get("id") == item_id:
            return item
    raise UsageError(f"item {item_id} does not exist")


def finding_by_id(ctx: Context, finding_id: str) -> dict:
    for finding in ctx.ledger["findings"]:
        if finding.get("id") == finding_id:
            return finding
    raise UsageError(f"finding {finding_id} does not exist")


def kept_by_id(ctx: Context, kept_id: str) -> dict:
    for record in ctx.ledger["kept"]:
        if record.get("id") == kept_id:
            return record
    raise UsageError(f"decision {kept_id} does not exist")


def split_csv(text: str | None) -> list:
    return [part.strip() for part in (text or "").split(",") if part.strip()]


def one_line(text: Any) -> str:
    return " ".join(str(text or "").split())


def record_reason(record: dict) -> str:
    """The reason to show in a list. For an expired decision, the reason for expiry is appended to the decision's reason."""
    reason = one_line(record.get("reason"))
    if record.get("status") == "expired" and record.get("expiredReason"):
        reason = f"{reason} (expired: {one_line(record['expiredReason'])})"
    if record.get("target"):
        reason += f" [target: {one_line(record['target'])}]"
    if record.get("recurrenceOf"):
        reason += f" [recurrence of {record['recurrenceOf']}]"
    return reason.strip()


def cmd_list(ctx: Context, args: argparse.Namespace) -> int:
    """List items and decisions not to consolidate. By default (`--kind all`) both are shown.

    The check against re-proposing candidates should take just one read of this list. compact prints,
    on one tab-separated line, the ID, status, priority (`-` for a decision), title, all locations
    and the reason. All locations are shown because the second and later locations of a candidate
    can hit a known record. The reason is shown so that the same candidate is not raised again
    without reading why it was declined, withdrawn or decided against.
    """
    statuses, priorities = split_csv(args.status), split_csv(args.priority)
    known = ITEM_STATUSES + KEPT_STATUSES
    for status in statuses:
        if status not in known:
            raise UsageError(f"status {status} is unknown")
    for priority in priorities:
        if priority not in PRIORITIES:
            raise UsageError(f"priority {priority} is unknown")
    records = []
    if args.kind in ("all", "items"):
        records += ctx.ledger["items"]
    if args.kind in ("all", "kept"):
        records += ctx.ledger["kept"]
    records = [
        r
        for r in records
        if (not statuses or r.get("status") in statuses)
        and (not priorities or r.get("priority") in priorities)
    ]
    if args.format == "json":
        emit(records)
    elif args.format == "compact":
        for record in records:
            sys.stdout.write(
                "\t".join(
                    [
                        record["id"],
                        record.get("status", ""),
                        record.get("priority") or "-",
                        one_line(record.get("title")),
                        ", ".join(record.get("locations") or []),
                        record_reason(record),
                    ]
                )
                + "\n"
            )
    else:
        sys.stdout.write(
            "| ID | Status | Priority | Title | Locations | Reason |\n| --- | --- | --- | --- | --- | --- |\n"
        )
        for record in records:
            locs = ", ".join(f"`{loc}`" for loc in record.get("locations") or [])
            sys.stdout.write(
                f"| {record['id']} | {record.get('status')} | {record.get('priority') or '-'} | "
                f"{md_cell(record.get('title', ''))} | {locs} | "
                f"{md_cell(record_reason(record))} |\n"
            )
    return 0


def md_cell(text: str) -> str:
    return str(text).replace("|", "\\|").replace("\n", " ")


def check_priority(priority: str) -> None:
    if priority not in PRIORITIES:
        raise UsageError(f"priority must be one of ({' / '.join(PRIORITIES)})")


def cmd_add(ctx: Context, args: argparse.Namespace) -> int:
    check_priority(args.priority)
    if not 1 <= args.lens <= 5:
        raise UsageError("--lens must be 1 through 5")
    locations = split_csv(args.locations)
    if not locations:
        raise UsageError("--locations needs at least one location")
    if args.status == "needs-decision" and not (args.reason or "").strip():
        raise UsageError("adding with needs-decision requires --reason")
    ledger = ctx.ledger
    item_id = _allocate(ledger["items"], "", "D", "nextId", ledger)
    run_id = ctx.run_id
    if args.recurrence_of and item_by_id(ctx, args.recurrence_of)["status"] != "done":
        raise UsageError("--recurrence-of needs an adopted item")
    ledger["items"].append(
        {
            **matched_clones(ctx, locations),
            "recurrenceOf": args.recurrence_of,
            "id": item_id,
            "title": args.title,
            "lens": args.lens,
            "priority": args.priority,
            "status": args.status,
            "locations": locations,
            "plan": args.plan,
            "impact": args.impact,
            "createdRun": run_id,
            "updatedRun": run_id,
            "branch": None,
            "commit": None,
            "pr": None,
            "issue": None,
            "reason": args.reason,
            "sitesBefore": None,
            "sitesAfter": None,
        }
    )
    ctx.save_ledger()
    emit({"id": item_id})
    return 0


def judgment_commit(ctx: Context) -> str | None:
    """The commit at the time a decision was made. It is the starting point for expiry (judgment_drift).

    Use the base SHA returned by preflight if there is run state, otherwise the merge-base of HEAD
    and the base branch. Commits on a work branch vanish on a squash merge and do not exist in a
    freshly cloned cloud environment, so using one as the starting point would make expiry
    impossible to determine. A commit on the base stays in history whichever way it is merged. Use
    HEAD only when neither can be obtained.
    """
    state = ctx.fresh_state()
    if state and state.get("baseSha"):
        return state["baseSha"]
    base = ctx.config["baseBranch"]
    proc = ctx.git("merge-base", "HEAD", f"refs/heads/{base}", check=False)
    if proc.returncode == 0 and proc.stdout.strip():
        return proc.stdout.strip()
    proc = ctx.git("rev-parse", "HEAD", check=False)
    return proc.stdout.strip() or None


def cmd_keep(ctx: Context, args: argparse.Namespace) -> int:
    """Record a decision not to consolidate. If an active decision with the same title and locations exists, return it instead of adding another.

    Refuse locations whose file does not exist. Left as a typo, it would expire immediately at the next preflight.
    """
    locations = split_csv(args.locations)
    if not locations:
        raise UsageError("--locations needs at least one location")
    if not args.title.strip():
        raise UsageError("--title is empty")
    if not args.reason.strip():
        raise UsageError("--reason needs the reason for not consolidating")
    if args.lens is not None and args.lens < 1:
        raise UsageError("--lens must be 1 or greater")
    missing = sorted(
        {strip_line(loc) for loc in locations if not (ctx.root / strip_line(loc)).is_file()}
    )
    if missing:
        raise UsageError(f"no such location file: {', '.join(missing)}")
    ledger = ctx.ledger
    for record in ledger["kept"]:
        if (
            record.get("status") == "active"
            and record.get("title") == args.title
            and sorted(record.get("locations") or []) == sorted(locations)
        ):
            emit({"id": record["id"], "existing": True})
            return 0
    kept_id = _allocate(ledger["kept"], "", "K", "nextKeptId", ledger)
    ledger["kept"].append(
        {
            **matched_clones(ctx, locations),
            "id": kept_id,
            "title": args.title,
            "lens": args.lens,
            "locations": locations,
            "reason": args.reason,
            "status": "active",
            "decidedRun": ctx.run_id,
            "decidedCommit": judgment_commit(ctx),
            "expiredRun": None,
            "expiredReason": None,
        }
    )
    ctx.save_ledger()
    emit({"id": kept_id})
    return 0


def set_kept(ctx: Context, args: argparse.Namespace) -> int:
    """Change the status of a decision not to consolidate. Accepts only `--status` and `--reason`.

    Expiring needs `--reason` (the reason for expiry). Use it when a human overturns a decision.
    Returning it to active is for when an expired decision was reviewed and reached the same
    conclusion. It counts as decided anew, so the run and commit of the decision are updated to now
    (if `--reason` is given, the reason for the decision is rewritten too).
    """
    record = kept_by_id(ctx, args.id)
    other = [
        args.priority,
        args.commit,
        args.branch,
        args.issue,
        args.sites_before,
        args.sites_after,
    ]
    if any(value is not None for value in other):
        raise UsageError("a decision (K-) accepts only --status and --reason")
    if args.status not in KEPT_STATUSES:
        raise UsageError(
            f"the status of a decision must be one of {' / '.join(KEPT_STATUSES)} (--status is required)"
        )
    if args.status == "expired":
        if not args.reason:
            raise UsageError("expiring requires --reason (the reason for expiry)")
        record["status"] = "expired"
        record["expiredRun"] = ctx.run_id
        record["expiredReason"] = args.reason
    else:
        record["status"] = "active"
        record.update(matched_clones(ctx, record["locations"]))
        record["decidedRun"] = ctx.run_id
        record["decidedCommit"] = judgment_commit(ctx)
        record["expiredRun"] = None
        record["expiredReason"] = None
        if args.reason:
            record["reason"] = args.reason
    ctx.save_ledger()
    emit(record)
    return 0


def cmd_add_finding(ctx: Context, args: argparse.Namespace) -> int:
    ledger = ctx.ledger
    finding_id = _allocate(ledger["findings"], "", "F", "nextFindingId", ledger)
    ledger["findings"].append(
        {
            "id": finding_id,
            "title": args.title,
            "location": args.location,
            "note": args.note,
            "status": "open",
            "issue": None,
            "createdRun": ctx.run_id,
        }
    )
    ctx.save_ledger()
    emit({"id": finding_id})
    return 0


def sites_error(before: Any, after: Any) -> str | None:
    """Return the reason if the pair of site counts before and after consolidation is invalid."""
    if not (_is_int(before, 2) and _is_int(after, 0)):
        return "a pair of integers: 2 or more before consolidation, 0 or more after"
    if after >= before:
        return "the count after consolidation must be less than the count before"
    return None


def sites_reduced(item: dict) -> int:
    """Number of sites removed by consolidation (before - after). 0 for an item with no record or a malformed one."""
    if sites_error(item.get("sitesBefore"), item.get("sitesAfter")) is not None:
        return 0
    return item["sitesBefore"] - item["sitesAfter"]


def check_outside_pr(ctx: Context, args: argparse.Namespace) -> None:
    """Refuse `--outside-pr` unless the merged commit can be tied to the base as of preflight.

    Each condition has its own message. One shared message for all of them left the person guessing
    which of the eight it was.
    """
    state = ctx.fresh_state()
    if not state:
        raise UsageError("--outside-pr: run preflight on this work branch first")
    if state["branch"] == ctx.config["baseBranch"]:
        raise UsageError("--outside-pr: record it on a work branch, not on the base branch")
    if args.outside_pr < 1 or args.status != "pr-open" or not ITEM_ID_RE.match(args.id):
        raise UsageError(
            "--outside-pr: use it as `set <D-ID> --status pr-open --outside-pr <PR number>`"
        )
    if not re.fullmatch(r"[a-fA-F0-9]{7,64}", args.commit or ""):
        raise UsageError("--outside-pr: --commit must be the SHA of the merged commit")
    if not ctx.is_ancestor(args.commit, state["baseSha"]):
        raise UsageError(
            f"--outside-pr: {args.commit} is not on the base branch as of preflight "
            "(update the base, cut a new work branch and run preflight again)"
        )


def check_implementation(ctx: Context, args: argparse.Namespace) -> None:
    """Check the original commit before squash can replace it. Only reconcile confirms adoption."""
    state = ctx.fresh_state()
    if not state or not state["branch"] or state["branch"] == ctx.config["baseBranch"]:
        raise UsageError("pr-open requires preflight on this work branch")
    if args.branch is None:
        args.branch = state["branch"]
    if args.branch != state["branch"]:
        raise UsageError("--branch must name the current branch carrying the ledger row")
    if args.outside_pr is not None:
        return  # check_outside_pr verified the merged commit on base
    if not re.fullmatch(r"[a-fA-F0-9]{7,64}", args.commit or ""):
        raise UsageError("pr-open requires --commit with the implementation SHA")
    if not ctx.is_ancestor(args.commit) or ctx.is_ancestor(args.commit, state["baseSha"]):
        raise UsageError("--commit must be on this branch and not already on the preflight base")
    paths = ctx.git(
        "diff-tree", "--root", "--no-commit-id", "--name-only", "-r", "-z", args.commit
    ).stdout.split("\0")
    if not any(p and not p.startswith(ctx.rel_dir + "/") for p in paths):
        raise UsageError("--commit must include changes outside the ledger directory")


def cmd_unlink_recurrence(ctx: Context, args: argparse.Namespace) -> int:
    """Correct a mistaken link before reopening its parent. A decline alone proves no mistake."""
    item = item_by_id(ctx, args.id)
    if not item.get("recurrenceOf") or not args.reason.strip():
        raise UsageError("unlink-recurrence needs a linked item and a nonblank correction reason")
    item.setdefault("removedRecurrences", []).append(
        {"run": ctx.run_id, "recurrenceOf": item["recurrenceOf"], "reason": args.reason}
    )
    item["recurrenceOf"] = None
    ctx.save_ledger()
    emit(item)
    return 0


def cmd_set(ctx: Context, args: argparse.Namespace) -> int:
    """Update an item. Findings (F-) accept only --issue and --status open|issue|closed.
    Decisions (K-) are passed to set_kept.

    A --status equal to the current one is not a transition; only the other fields are updated.
    When going back to open from pr-open (the implementation was withdrawn) or from done (the
    adoption did not hold), branch / commit / site counts / target are cleared, so that the totals
    stop counting it.

    declined is for when a person turned it down, and withdrawn is for when the agent withdrew it on
    verification (both need --reason). Moving to withdrawn leaves the commit at the time of the
    decision as the starting point for expiry.

    needs-decision can move directly to pr-open when a person approved it in the table and it was
    implemented. --reason must record that approval. There used to be no such transition, and on
    2026-12-05, in a TypeScript monorepo of about 73,000 lines, it was refused. A two-step route
    through open is rejected: it would leave no record of the approval and erase the reason the item
    was awaiting a decision.

    Moving to pr-open needs the site counts before and after consolidation
    (`--sites-before 3 --sites-after 1`). jscpd does not reflect the resolution of duplication such
    as "reimplementing the same rule" or "the same calling convention" (lenses 2 to 5), and the
    backlog (high + medium) is only what remains of the count the scan found. On 2026-12-04, in a
    TypeScript monorepo of about 73,000 lines, implementing 2 items took jscpd's duplicated lines from 2,329 to 2,328 and the backlog from 0 to
    0, so the effect showed up nowhere. A site count taken per item builds up the resolution of any
    lens on the same yardstick. The trend table shows the sum of (before - after) over adopted (done)
    items. It is not a sum of "before" so that 3 -> 1 and 3 -> 2 stay distinguishable. Recording a
    reduction in line count is rejected: lines added for the extracted function, type or import make
    the sign unstable, and it does not represent the value of consolidation (fewer places to fix). It
    is required because an optional field gets forgotten and the total silently comes out small. Site
    counts can also be added to an already adopted item later.
    """
    if args.reason is not None and not args.reason.strip():
        raise UsageError("--reason must not be blank")
    if args.outside_pr is not None:
        check_outside_pr(ctx, args)
    if (args.target or args.review) and not ITEM_ID_RE.match(args.id):
        raise UsageError("--target and --review apply only to items")
    if KEPT_ID_RE.match(args.id):
        return set_kept(ctx, args)
    if FINDING_ID_RE.match(args.id):
        finding = finding_by_id(ctx, args.id)
        if args.status and args.status not in FINDING_STATUSES:
            raise UsageError(f"finding status must be one of ({' / '.join(FINDING_STATUSES)})")
        if args.issue is not None:
            finding["issue"] = args.issue
            finding["status"] = "issue"
        if args.status:
            finding["status"] = args.status
        ctx.save_ledger()
        emit(finding)
        return 0

    item = item_by_id(ctx, args.id)
    current = item.get("status")
    target = args.status
    if (args.commit is not None or args.branch is not None) and not (
        target == "pr-open" and current != target
    ):
        raise UsageError("--branch and --commit are only set when entering pr-open")
    if args.outside_pr is not None:
        if current not in ("open", "stale", "needs-decision"):
            raise UsageError("outside adoption requires an open, stale or needs-decision item")
        item["pr"] = args.outside_pr
        if item.get("pendingDecision") and not args.reason:
            raise UsageError("a stale held item needs --reason with the human approval")
        if current != "needs-decision" and args.reason is None:
            args.reason = f"outside PR #{args.outside_pr}"
    if args.review:
        if current != "done" or not args.reason or not args.reason.strip():
            raise UsageError("--review needs a done item and --reason with verification evidence")
        item.setdefault("reviews", []).append(
            {
                "run": ctx.run_id,
                "outcome": args.review,
                "reason": args.reason,
                "commit": judgment_commit(ctx),
            }
        )
        args.reason = None  # Preserve the reason the implementation was approved.
    if args.target is not None:
        if not args.target.strip() or (target or current) not in ("pr-open", "done"):
            raise UsageError("--target needs a shared implementation for a pr-open or done item")
        item["target"] = args.target
    sites_given = (args.sites_before, args.sites_after) != (None, None)
    if sites_given:
        if (target or current) not in ("done", "pr-open"):
            raise UsageError("site counts belong to a pr-open or done item")
        if args.sites_after == 0:
            raise UsageError("count the shared implementation in the after total")
        problem = sites_error(args.sites_before, args.sites_after)
        if problem:
            raise UsageError(f"--sites-before / --sites-after: {problem}")
    if target is not None and target != current:
        outside_stale = current == "stale" and args.outside_pr is not None
        if not outside_stale and target not in TRANSITIONS.get(current, ()):
            raise UsageError(f"{args.id}: {current} to {target} is not an allowed transition")
        if target == "pr-open":
            check_implementation(ctx, args)
            item["implementedRun"] = ctx.run_id
        if target == "pr-open" and not item.get("target"):
            raise UsageError("pr-open requires --target (shared implementation)")
        if target == "pr-open" and not sites_given:
            raise UsageError(
                "pr-open requires --sites-before and --sites-after (site counts before and after consolidation)"
            )
        if target in ("needs-decision", "declined", "withdrawn") and not args.reason:
            raise UsageError(f"{target} requires --reason")
        if (
            (current == "needs-decision" or item.get("pendingDecision"))
            and target in ("pr-open", "open")
            and not args.reason
        ):
            raise UsageError(
                "leaving needs-decision for implementation requires --reason (the human's approval)"
            )
        if target in ("pr-open", "open") and item.get("pendingDecision"):
            item.pop("pendingDecision")
        if current == "done" and target == "open":
            if not args.reason or not args.reason.strip():
                raise UsageError(
                    "reopening an adopted item requires --reason (why the adoption did not hold)"
                )
            if any(other.get("recurrenceOf") == args.id for other in ctx.ledger["items"]):
                raise UsageError(
                    f"{args.id} has a recurrence linked to it; work on that item instead"
                )
            previous = {
                key: item.get(key)
                for key in (
                    "branch",
                    "commit",
                    "pr",
                    "target",
                    "sitesBefore",
                    "sitesAfter",
                    "implementedRun",
                )
            }
            previous.update(
                run=ctx.run_id,
                reason=args.reason,
                previousReason=item.get("reason"),
                reviews=item.pop("reviews", []),
            )
            item.setdefault("reopened", []).append(previous)
        if current in ("pr-open", "done") and target in ("open", "declined"):
            item["pr"] = None
            item.pop("implementedRun", None)
            item["branch"] = None
            item["commit"] = None
            item["sitesBefore"] = None
            item["sitesAfter"] = None
            item.pop("target", None)
        if target == "open" and not args.reason:
            item["reason"] = None
        if target == "withdrawn":
            item["decidedCommit"] = judgment_commit(ctx)
        elif current == "withdrawn":
            item["decidedCommit"] = None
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
    if sites_given:
        item["sitesBefore"] = args.sites_before
        item["sitesAfter"] = args.sites_after
    item["updatedRun"] = ctx.run_id
    ctx.save_ledger()
    emit(item)
    return 0


def cmd_set_scan(ctx: Context, args: argparse.Namespace) -> int:
    """Record the scan range in the ledger and, if there is run state from preflight, keep it as the
    kind of scan for this run (record-run uses it for `scan.mode` in runs.jsonl)."""
    scan = ctx.ledger["scan"]
    scan["lastScanCommit"] = args.commit
    if args.mode == "full":
        scan["lastFullScanAt"] = iso(ctx.now)
        scan["lastFullScanCommit"] = args.commit
    state = ctx.fresh_state()
    if state is not None:
        state["scanned"] = args.mode
    ctx.save_ledger()
    if state is not None:
        ctx.save_state(state)
    emit(scan)
    return 0


def pr_open_items(ctx: Context) -> list:
    """Items set to pr-open in this run. Preflight reconciliation turns earlier pr-open items into done."""
    return [
        i
        for i in ctx.ledger["items"]
        if i.get("status") == "pr-open" and i.get("implementedRun") == ctx.run_id
    ]


def _report_name(ctx: Context, name: str) -> str:
    path = Path(name)
    if path.is_absolute():
        try:
            return os.path.relpath(path.resolve(), ctx.root).replace(os.sep, "/")
        except ValueError:
            return name
    name = name.replace(os.sep, "/")
    return name[2:] if name.startswith("./") else name


def cmd_measure(ctx: Context, args: argparse.Namespace) -> int:
    """Run jscpd with a fixed config; return and record only absolute counts of clones, undecided
    clones and duplicated lines.

    The effect metric is the number of sites removed by consolidating adopted items, and the
    progress metrics are the ledger backlog (high + medium) and the cumulative adoptions and
    declines; jscpd is secondary. jscpd only sees token matches (lens 1), so neither the duplication
    rate nor thresholds go into the output or the records
    (targeting the rate pressures cheap moves such as wrong abstractions or extra excludes).
    The config (jscpd.json) and version are pinned in the repository so counts compare across runs.
    The run goes on even if measurement fails, so a failure returns null and error with exit code 0.

    A pair is tied to a record when the record was made (clone_key, matched_clones), and only a live
    decision suppresses it: an open or held item, a rejection, a withdrawal or an active decision not
    to consolidate. Records without evidence stay visible for review, and an adoption never masks a
    copy that came back. The rule is named in `cloneMatching` of each run row; compare the undecided
    series only between rows with the same rule.

    `seeds` lists the undecided pairs in descending token count, up to SEED_LIMIT, and is passed to
    lens 1 of the scan. Passing handled pairs would make it decide on already-decided candidates
    again. With `--changed-since`, it narrows to pairs touching files changed since that commit.
    """
    measure = ctx.config["measure"]
    result: dict = {"label": args.label, "clones": None, "undecided": None, "duplicatedLines": None}
    evidence = []
    out_dir = tempfile.mkdtemp(prefix="dedupe-jscpd-")
    try:
        report = None
        config_path = ctx.dir / measure["config"]
        if measure.get("tool") != "jscpd":
            result["error"] = f"measure tool {measure.get('tool')} is not supported"
        elif not config_path.exists():
            result["error"] = f"jscpd config not found: {config_path}"
        else:
            npx = os.environ.get("DEDUPE_NPX", "npx")
            cmd = [
                npx,
                "--yes",
                f"jscpd@{measure['version']}",
                "--silent",
                "--reporters",
                "json",
                "--config",
                str(config_path),
                "--output",
                out_dir,
                str(ctx.root),
            ]
            try:
                proc = run(cmd, cwd=ctx.root, timeout=MEASURE_TIMEOUT_SEC)
            except FileNotFoundError:
                proc = None
                result["error"] = f"{npx} not found"
            except subprocess.TimeoutExpired:
                proc = None
                result["error"] = f"{MEASURE_TIMEOUT_SEC} seconds elapsed and it had not finished"
            except OSError as exc:
                proc = None
                result["error"] = f"{npx} cannot be run: {exc}"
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
            total = (report.get("statistics") or {}).get("total") or {}
            clones = total.get("clones")
            result["clones"] = clones if isinstance(clones, int) else len(duplicates)
            lines = total.get("duplicatedLines")
            result["duplicatedLines"] = lines if isinstance(lines, int) else None
            detected = []
            for dup in duplicates:
                pair = clone_pair(ctx, dup)
                ends = sorted([f"{pair[1]}:{pair[2]}", f"{pair[3]}:{pair[4]}"])
                key = clone_key([pair[1], pair[3]], dup.get("fragment"))
                if key:
                    evidence.append([*ends, key])
                detected.append((pair, (*ends, key)))
            judged = judged_clones(ctx.ledger, evidence)
            undecided = [pair for pair, identity in detected if identity not in judged]
            result["undecided"] = len(undecided)
            result["seeds"] = clone_seeds(ctx, undecided, args.changed_since)
    finally:
        shutil.rmtree(out_dir, ignore_errors=True)

    state = ctx.fresh_state()
    result["recorded"] = False
    if state and state.get("startedAt"):
        if args.label == "before":
            state["cloneEvidence"] = evidence
        state.setdefault("jscpd", {"before": None, "after": None})
        state["jscpd"][args.label] = {
            "clones": result["clones"],
            "undecided": result["undecided"],
            "duplicatedLines": result["duplicatedLines"],
        }
        ctx.save_state(state)
        result["recorded"] = True
    emit(result)
    return 0


def clone_key(paths: list, fragment: str | None) -> str | None:
    """Identify a detector pair by its two files and the duplicated text, not by line numbers.

    The first version of this key also contained both start lines. On 2026-12-28, with jscpd 5.4.3,
    adding one import line at the top of a file made every decision about that file stop matching
    while the duplicated code was untouched, and each refactoring did the same to the decisions next
    to it. The undecided count then rose with ordinary edits and no longer showed decisions building
    up. The start lines were there so that a returning copy would not be hidden, but that is already
    ensured by leaving adopted items out of the judged set (JUDGED_ITEM_STATUSES). A different
    fragment between the same two files has a different key, so it still surfaces. Matching by the
    file pair alone is rejected for that reason: it hid new copies between already judged files.
    Only a digest is stored; source text never goes into the ledger.
    """
    if not isinstance(fragment, str) or not fragment.strip():
        return None
    return hashlib.sha256(json.dumps([sorted(paths), fragment]).encode()).hexdigest()


def matched_clones(ctx: Context, locations: list) -> dict:
    """Store the actual pairs as well as stable keys. Source text stays out of the ledger."""
    evidence = (ctx.fresh_state() or {}).get("cloneEvidence", [])
    known = {loc.removeprefix("./") for loc in locations}
    pairs = [[a, b, key] for a, b, key in evidence if a in known and b in known]
    return {"cloneKeys": sorted({p[2] for p in pairs}), "clonePairs": pairs}


def judged_clones(ledger: dict, evidence: list) -> set:
    """A unique fragment can move. Repeated fragments require unambiguous, exact endpoints.

    With A:4 paired with B:4 and B:25, one decision used to hide both. If a third site
    appeared while the first pair moved, surface both for review instead of guessing.
    Legacy v2 keys still work for unique matches. A location alone never proves identity.
    """
    records = [i for i in ledger["items"] if i["status"] in JUDGED_ITEM_STATUSES]
    records.extend(k for k in ledger["kept"] if k["status"] == "active")
    keys = {key for record in records for key in record.get("cloneKeys", [])}
    exact = {tuple(p) for record in records for p in record.get("clonePairs", [])}
    occurrences = Counter(p[2] for p in evidence)
    identities = Counter(map(tuple, evidence))
    return {
        p
        for p, count in identities.items()
        if count == 1 and p[2] in keys and (occurrences[p[2]] == 1 or p in exact)
    }


def cmd_rebind(ctx: Context, args: argparse.Namespace) -> int:
    """Reattach a reviewed live decision to current seeds without changing the original verdict.

    A legacy digest cannot be converted without the source fragment. Require fresh detector
    evidence and an explicit reason. Keep the original locations for drift and audit.
    """
    record = kept_by_id(ctx, args.id) if KEPT_ID_RE.match(args.id) else item_by_id(ctx, args.id)
    if record["status"] not in (*JUDGED_ITEM_STATUSES, "active") or not args.reason.strip():
        raise UsageError("rebind requires a live decision and a nonblank review reason")
    locations = split_csv(args.locations)
    matched = matched_clones(ctx, locations)
    ends = {loc for pair in matched["clonePairs"] for loc in pair[:2]}
    if not ends or ends != {loc.removeprefix("./") for loc in locations}:
        raise UsageError("use both endpoints from this run's measure --label before")
    if not {strip_line(loc) for loc in ends} <= {strip_line(loc) for loc in record["locations"]}:
        raise UsageError("rebind is limited to files in the original decision")
    record.setdefault("cloneRebindings", []).append(
        {
            "run": ctx.run_id,
            "reason": args.reason,
            "previousKeys": record.get("cloneKeys", []),
            "previousPairs": record.get("clonePairs", []),
        }
    )
    record.update(matched)
    ctx.save_ledger()
    emit(record)
    return 0


def clone_pair(ctx: Context, dup: dict) -> tuple:
    """Turn one jscpd pair into (sort key, file A, start line A, file B, start line B, display text)."""
    first, second = dup.get("firstFile") or {}, dup.get("secondFile") or {}
    a, b = (
        _report_name(ctx, str(first.get("name", ""))),
        _report_name(ctx, str(second.get("name", ""))),
    )
    tokens = dup.get("tokens") or 0
    return (
        -tokens,
        a,
        first.get("start"),
        b,
        second.get("start"),
        f"{a}:{first.get('start')} <=> {b}:{second.get('start')} ({dup.get('lines')}L/{tokens}tok)",
    )


def clone_seeds(ctx: Context, pairs: list, since: str | None) -> list:
    """Format pairs, most tokens first, up to SEED_LIMIT of them. If since is given, only those touching changed files."""
    if since:
        proc = ctx.git("diff", "--name-only", since, check=False)
        changed = set(proc.stdout.split()) if proc.returncode == 0 else set()
        pairs = [p for p in pairs if p[1] in changed or p[3] in changed]
    rows = sorted(pairs, key=lambda r: (r[0], r[1], str(r[2]), r[3], str(r[4])))
    return [r[5] for r in rows[:SEED_LIMIT]]


# ---------------------------------------------------------------- render


def render_issue(ctx: Context, record_id: str) -> str:
    """The body of an issue that hands one record to a person (or to whatever the person schedules).

    The script does not create issues and does not read them back. The verdict returns to the ledger
    when someone records it on a work branch, which keeps the approval ahead of the change.
    """
    if FINDING_ID_RE.match(record_id):
        finding = finding_by_id(ctx, record_id)
        return "\n".join(
            [
                "A finding other than duplication, noted during a dedupe inventory. It has not been handled.",
                "",
                "## Location",
                f"- `{finding.get('location')}`",
                "",
                "## Details",
                str(finding.get("note") or ""),
                "",
                "## Handoff",
                "Leave .maintenance/dedupe/ unchanged. Report the finding ID and verification results.",
                "A maintainer records the outcome after review.",
                "",
                f"<!-- dedupe-ledger: {record_id} -->",
                "",
            ]
        )
    item = item_by_id(ctx, record_id)
    locations = [f"- `{loc}`" for loc in item.get("locations") or []]
    return "\n".join(
        [
            f"A duplication recorded by a dedupe inventory ({record_id}, "
            f"priority {item.get('priority')}, lens {item.get('lens')}, status {item.get('status')}).",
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
            "## Decision context",
            str(item.get("reason") or "Confirm the approved scope with the maintainer."),
            "",
            "## Handoff",
            "Send code and tests only. Leave .maintenance/dedupe/ unchanged.",
            "Preserve behavior. Stop if the rule, approval or verification is unclear.",
            f"In the PR give {record_id}, the shared rule, target file and symbol, independent sites",
            "before and after (include the shared definition), and checks run with results.",
            "A maintainer records the merged PR on a separate work branch after verifying the diff.",
            "",
            f"<!-- dedupe-ledger: {record_id} -->",
            "",
        ]
    )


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
    """The trend table for the last `last` runs. Columns missing from old rows become `-` (values as recorded at the time are not rewritten).

    The scan column comes from `scan.mode` in runs.jsonl (run_scan_kind) and tells full-scan runs
    from partial ones. The declined total is human decisions only; the withdrawn total is the number
    the agent dropped on verification.

    "Sites reduced, cumulative" is the sum of (sites before - sites after) over adopted items. It is
    past work, not the duplication that remains: a copy that comes back does not lower it. So the
    two columns next to it say how much of it has been looked at again. "Adoptions not reviewed" is
    the number of adopted items with no follow-up observation (`set --review`); silence is shown as
    unknown rather than left to read as success. "Recurrences" is the number of items recorded as a
    returning copy of an earlier adoption (`add --recurrence-of`).
    The total is counted when an item becomes done, so it does not appear on the row of the run that
    implemented it (pr-open); it accumulates from the row after the next reconciliation confirms the
    adoption (on 2026-12-05, in a TypeScript monorepo of about 73,000 lines, a row that implemented
    5 items showed 0). The figure for the implementing run is in `items.sitesReduced` of runs.jsonl.

    Undecided clones is the number of jscpd pairs the ledger has not yet handled (cmd_measure). A
    dagger marks a row counted under an earlier matching rule (`cloneMatching`), because that value
    cannot be compared with the unmarked ones.
    """
    rows = read_runs(ctx)[-last:] if last > 0 else []
    columns = [
        "Date",
        "mode",
        "Scan",
        "Backlog high",
        "Backlog medium",
        "Adopted total",
        "Sites reduced, cumulative (adopted)",
        "Adoptions not reviewed",
        "Recurrences",
        "Declined total",
        "Withdrawn total",
        "Clones",
        "Undecided clones",
        "Duplicated lines",
    ]
    lines = ["| " + " | ".join(columns) + " |", "|" + " --- |" * len(columns)]
    marked = False
    for row in rows:
        backlog = row.get("backlog") or {}
        totals = row.get("totals") or {}
        jscpd = row.get("jscpd") or {}
        measured = jscpd.get("after") or jscpd.get("before") or {}
        scan = row.get("scan") or {}
        undecided = _num(measured.get("undecided"))
        if undecided != "-" and row.get("cloneMatching") != CLONE_MATCHING:
            undecided += " †"
            marked = True
        cells = [
            str(row.get("runId"))[:10],
            row.get("mode"),
            _num(scan.get("mode")),
            _num(backlog.get("high")),
            _num(backlog.get("medium")),
            _num(totals.get("done")),
            _num(totals.get("sitesReduced")),
            _num(totals.get("unreviewed")),
            _num(totals.get("recurrences")),
            _num(totals.get("declined")),
            _num(totals.get("withdrawn")),
            _num(measured.get("clones")),
            undecided,
            _num(measured.get("duplicatedLines")),
        ]
        lines.append("| " + " | ".join(str(c) for c in cells) + " |")
    if not rows:
        lines.append("| (no records) |" + " |" * (len(columns) - 1))
    if marked:
        lines += [
            "",
            "† counted under an earlier matching rule; not comparable with the unmarked rows.",
        ]
    return "\n".join(lines) + "\n"


def cmd_render(ctx: Context, args: argparse.Namespace) -> int:
    if args.what == "issue":
        if not args.id:
            raise UsageError("render issue requires an ID")
        sys.stdout.write(render_issue(ctx, args.id))
    else:
        sys.stdout.write(render_trend(ctx, args.last))
    return 0


# ---------------------------------------------------------------- record-run / validate


SCAN_KINDS = ("full", "incremental", "scoped", "none")


def run_scan_kind(state: dict, args: argparse.Namespace) -> str:
    """The kind of scan for this run (SCAN_KINDS). Kept so the trend table can tell full-scan runs from partial ones.

    Uses what `--scan-mode` or `set-scan` of the same run recorded. If both are present and they
    disagree, it is refused (the ledger's scan record and runs.jsonl would say different things). If
    neither is present it is refused too: the range used to be recorded as `null`, and on 2026-12-05,
    in a TypeScript monorepo of about 73,000 lines, a full-scan run could not be told apart from a
    partial one in the trend table.
    `scoped` is a run limited to a directory or the like, and `set-scan` does not record it (neither
    the whole nor a diff was looked at). `none` is a run that scanned nothing.
    """
    recorded = state.get("scanned")
    given = args.scan_mode
    if given and recorded and given != recorded:
        raise UsageError(
            f"set-scan for this run recorded {recorded} (disagrees with --scan-mode {given})"
        )
    kind = given or recorded
    if kind:
        return kind
    raise UsageError(
        "record-run needs --scan-mode to give the scan range"
        f" ({' / '.join(SCAN_KINDS)}; not needed in a run that ran set-scan)"
    )


def outcomes(items: list, run_id: str) -> dict:
    """Gross historical counts and observed follow-ups. Unreviewed adoptions remain unknown."""
    done = [i for i in items if i["status"] == "done"]

    def group(field: str) -> dict:
        result = {}
        for item in done:
            bucket = result.setdefault(str(item[field]), {"adopted": 0, "sitesReduced": 0})
            bucket["adopted"] += 1
            bucket["sitesReduced"] += sites_reduced(item)
        return result

    return {
        "byPriority": group("priority"),
        "byLens": group("lens"),
        "missingCounts": sum(i.get("sitesBefore") is None for i in done),
        "newRecurrences": sum(
            bool(i.get("recurrenceOf")) and i.get("createdRun") == run_id for i in items
        ),
        "reviews": {
            status: sum(
                r["outcome"] == status and r.get("run") == run_id
                for i in done
                for r in i.get("reviews", [])
            )
            for status in ("maintained", "retired")
        },
        # The latest observation of each adopted item; "unreviewed" is the part nobody looked at again
        "latestReview": {
            status: sum(1 for i in done if (i.get("reviews") or [{}])[-1].get("outcome") == status)
            for status in ("maintained", "retired")
        },
        "unreviewed": sum(1 for i in done if not i.get("reviews")),
    }


def check_run_history(ctx: Context) -> None:
    """Never resume against a missing or shortened log and lose the duplicate-run guard."""
    if ctx.git("diff", "--quiet", "HEAD", "--", ctx.rel("runs.jsonl"), check=False).returncode:
        raise EnvError(
            "runs.jsonl differs from HEAD; check for a recorded run and restore history first"
        )


def cmd_record_run(ctx: Context, args: argparse.Namespace) -> int:
    state = ctx.fresh_state()
    if not state:
        raise EnvError(
            "record-run needs the run that preflight started on this branch (not started, "
            "already recorded, or on another branch; if the run state was lost, "
            "run preflight --continue)"
        )
    scan_kind = run_scan_kind(state, args)
    if any(row.get("runId") == state["runId"] for row in read_runs(ctx)):
        raise UsageError("this run is already recorded; start a new run with preflight")
    check_run_history(ctx)
    ledger = ctx.ledger
    errors = validate_ledger(ledger)
    if errors:
        raise EnvError("validation failed: " + "; ".join(errors))
    run_id = ctx.run_id
    pending = ledger.get("pendingRun")
    if pending and any(
        pending[key] != state[key] for key in ("runId", "branch", "baseSha", "baseBranch")
    ):
        raise EnvError("ledger checkpoint does not belong to this run")
    if (
        not pending
        and ctx.git(
            "diff", "--quiet", state["baseSha"], "--", ctx.rel("ledger.json"), check=False
        ).returncode
    ):
        raise EnvError("unattributed ledger changes; restore the run checkpoint first")
    items = ledger["items"]
    kept = ledger["kept"]
    scan_state = state.get("scan") or {}
    rec = state.get("reconcile") or {}
    jscpd = state.get("jscpd") or {}
    done = [i for i in items if i.get("status") == "done"]
    row = {
        "runId": run_id,
        "mode": args.mode,
        "recovered": state.get("recovered", False),
        "baseSha": state.get("baseSha"),
        "outcomes": outcomes(items, run_id),
        "cloneMatching": CLONE_MATCHING,
        "scan": {
            "mode": scan_kind,
            "changedFiles": scan_state.get("changedFiles", 0),
            "agents": args.agents,
        },
        "items": {
            "new": sum(1 for i in items if i.get("createdRun") == run_id),
            "implemented": len(pr_open_items(ctx)),
            "reverted": args.reverted,
            "needsDecisionNew": sum(
                1
                for i in items
                if i.get("status") == "needs-decision" and i.get("updatedRun") == run_id
            ),
            "withdrawn": sum(
                1 for i in items if i.get("status") == "withdrawn" and i.get("updatedRun") == run_id
            ),
            "kept": sum(
                1 for k in kept if k.get("status") == "active" and k.get("decidedRun") == run_id
            ),
            "sitesReduced": sum(sites_reduced(i) for i in pr_open_items(ctx)),
        },
        "reconcile": {
            "done": len(rec.get("done") or []),
            "stale": len(rec.get("stale") or []),
            "expired": len(rec.get("expired") or []),
        },
        "backlog": backlog_counts(ledger),
        # declined is human decisions only. An agent's withdrawal is counted separately as withdrawn.
        # sitesReduced is cumulative past work; unreviewed and recurrences say how far it was rechecked
        "totals": {
            "done": len(done),
            "declined": sum(1 for i in items if i.get("status") == "declined"),
            "withdrawn": sum(1 for i in items if i.get("status") == "withdrawn"),
            "kept": sum(1 for k in kept if k.get("status") == "active"),
            "sitesReduced": sum(sites_reduced(i) for i in done),
            "unreviewed": sum(1 for i in done if not i.get("reviews")),
            "recurrences": sum(1 for i in items if i.get("recurrenceOf")),
        },
        "jscpd": {"before": jscpd.get("before"), "after": jscpd.get("after")},
        "gates": args.gates,
        "branch": state.get("branch"),
        "notes": args.notes,
    }
    with ctx.runs_path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(row, ensure_ascii=False) + "\n")
    # The run is over: later commands must not be attributed to it or reuse its clone evidence
    if pending:
        del ledger["pendingRun"]
        write_if_changed(ctx.ledger_path, dump_json(ledger))
    state["recorded"] = True
    ctx.save_state(state)
    emit(row)
    return 0


def cmd_migrate(ctx: Context, args: argparse.Namespace) -> int:
    """Rewrite the ledger in the current schema and reassign the `--withdrawn` items from declined to withdrawn.

    A command a person runs deliberately. The schema conversion happens on load
    too, so rewriting alone is not strictly needed, but it lets the migration go into one commit. The
    items to reassign are those that, in schema 1, could only be recorded as declined when the agent
    withdrew them. The ledger cannot tell which ones were human decisions, so the IDs are given
    explicitly, and items that became declined through a PR or issue outcome (closed by a human) are
    refused. If any one is refused, nothing is written. Items that are already withdrawn are skipped,
    so running it repeatedly gives the same result.
    """
    ledger = ctx.ledger
    ids = split_csv(args.withdrawn)
    targets = []
    for item_id in ids:
        item = item_by_id(ctx, item_id)
        if item.get("status") == "withdrawn":
            continue
        if item.get("status") != "declined":
            raise UsageError(f"{item_id} is not declined ({item.get('status')})")
        if item.get("pr") or item.get("issue"):
            raise UsageError(
                f"{item_id} was declined by a PR / issue outcome (a human decision), so it is not reassigned"
            )
        targets.append(item)
    commit = judgment_commit(ctx) if targets else None
    for item in targets:
        item["status"] = "withdrawn"
        item["decidedCommit"] = commit
        item["updatedRun"] = ctx.run_id
    changed = ctx.save_ledger()
    emit(
        {
            "schema": ledger["schema"],
            "schemaOnDisk": ctx.ledger_schema_on_disk,
            "withdrawn": [i["id"] for i in targets],
            "ledgerChanged": changed,
        }
    )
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

    p = sub.add_parser(
        "preflight",
        parents=[common],
        help="start a run on a work branch cut from the latest base: reconcile and report the scan range",
    )
    # Accepted and ignored: every run is manual now, and nothing contacts a hosting service
    p.add_argument("--manual", action="store_true", help=argparse.SUPPRESS)
    p.add_argument("--no-gh", action="store_true", help=argparse.SUPPRESS)
    continuation = p.add_mutually_exclusive_group()
    continuation.add_argument(
        "--restart",
        action="store_true",
        help="discard unfinished checkout state on a clean work branch",
    )
    continuation.add_argument(
        "--continue",
        dest="resume",
        action="store_true",
        help="reopen a run on this work branch after its run state was lost (no reconciliation)",
    )
    p.set_defaults(func=cmd_preflight)

    p = sub.add_parser("list", parents=[common], help="list items and decisions not to consolidate")
    p.add_argument("--kind", choices=("all", "items", "kept"), default="all")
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
    p.add_argument("--recurrence-of", help="ID of the earlier adoption")
    p.set_defaults(func=cmd_add)

    p = sub.add_parser("add-finding", parents=[common], help="add a non-duplication finding")
    p.add_argument("--title", required=True)
    p.add_argument("--location", required=True)
    p.add_argument("--note", required=True)
    p.set_defaults(func=cmd_add_finding)

    p = sub.add_parser("keep", parents=[common], help="record a decision not to consolidate")
    p.add_argument("--title", required=True)
    p.add_argument("--locations", required=True)
    p.add_argument("--reason", required=True)
    p.add_argument("--lens", type=int)
    p.set_defaults(func=cmd_keep)

    p = sub.add_parser("set", parents=[common], help="update an item, finding or decision")
    p.add_argument("id")
    p.add_argument("--status")
    p.add_argument("--priority")
    p.add_argument("--reason")
    p.add_argument("--commit")
    p.add_argument("--branch")
    p.add_argument("--issue", type=int)
    p.add_argument("--outside-pr", type=int, help="record an already merged outside PR")
    p.add_argument("--target", help="shared implementation, e.g. src/prices.py#total")
    p.add_argument(
        "--review", choices=("maintained", "retired"), help="outcome of a follow-up inspection"
    )
    p.add_argument(
        "--sites-before",
        type=int,
        help="number of sites before consolidation (required when setting pr-open)",
    )
    p.add_argument(
        "--sites-after",
        type=int,
        help="number of sites after consolidation (required when setting pr-open)",
    )
    p.set_defaults(func=cmd_set)

    p = sub.add_parser(
        "rebind", parents=[common], help="attach a reviewed D/K decision to measured pairs"
    )
    p.add_argument("id")
    p.add_argument("--locations", required=True, help="all current pair endpoints, comma-separated")
    p.add_argument("--reason", required=True)
    p.set_defaults(func=cmd_rebind)

    p = sub.add_parser(
        "unlink-recurrence", parents=[common], help="correct a mistaken recurrence link"
    )
    p.add_argument("id")
    p.add_argument("--reason", required=True)
    p.set_defaults(func=cmd_unlink_recurrence)

    p = sub.add_parser("set-scan", parents=[common], help="update the scan record")
    p.add_argument("--mode", choices=("full", "incremental"), required=True)
    p.add_argument("--commit", required=True)
    p.set_defaults(func=cmd_set_scan)

    p = sub.add_parser("measure", parents=[common], help="measure with jscpd")
    p.add_argument("--label", choices=("before", "after"), required=True)
    p.add_argument("--changed-since")
    p.set_defaults(func=cmd_measure)

    p = sub.add_parser("render", parents=[common], help="issue body or trend table")
    p.add_argument("what", choices=("issue", "trend"))
    p.add_argument("id", nargs="?")
    p.add_argument("--last", type=int, default=7)
    p.set_defaults(func=cmd_render)

    p = sub.add_parser("record-run", parents=[common], help="append one line to runs.jsonl")
    p.add_argument("--mode", default="manual", help=argparse.SUPPRESS)
    p.add_argument(
        "--gates", choices=("pass", "baseline-same", "fail", "unverified"), required=True
    )
    p.add_argument("--agents", type=int, default=0)
    p.add_argument("--reverted", type=int, default=0)
    p.add_argument(
        "--scan-mode",
        choices=SCAN_KINDS,
        help="the range of this run's scan (required unless the run ran set-scan)",
    )
    p.add_argument("--notes")
    p.set_defaults(func=cmd_record_run)

    p = sub.add_parser(
        "migrate",
        parents=[common],
        help="rewrite the ledger in the current schema and reassign declined items to withdrawn (run by a human)",
    )
    p.add_argument(
        "--withdrawn", help="IDs of the declined items to reassign to withdrawn (comma-separated)"
    )
    p.set_defaults(func=cmd_migrate)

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
