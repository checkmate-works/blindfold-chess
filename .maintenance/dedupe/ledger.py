#!/usr/bin/env python3
"""夜間の重複解消ループの台帳を、エージェントの判断を挟まずに読み書きする。

使い方:
    python3 .maintenance/dedupe/ledger.py <command> [options]

対象リポジトリには `.maintenance/dedupe/ledger.py` として写され、同じディレクトリの
`config.json`（方針）・`ledger.json`（項目と走査の記録）・`runs.jsonl`（実行ごとの数値）を
読み書きする。台帳ディレクトリはこのスクリプトのある場所で、`--dir` で上書きできる。
写した先で単体で動くよう、標準ライブラリ以外も、隣のファイルも import しない
（Python 3.9 で動かす）。

台帳を対象リポジトリの中に置き、Git で管理する理由:
    クラウドの VM は毎回新規 clone で、状態はリポジトリか GitHub にしか残せない。
    ファイルなら GitHub 以外でも同じに動き、台帳の差分が実装と同じ PR でレビューできる。
    issue を台帳にする案は、公開イベントが増え、決定的に読み書きしにくいので採らない。
    リポジトリの外に置く案は、クラウドの実行から届かないので採らない。

実行中だけ要る状態（開始時刻・ベース SHA・mode・突き合わせ結果・計測値）は、作業ツリーを
汚さないよう `<一時ディレクトリ>/dedupe-nightly-<ルートの sha1 先頭 12 桁>.json` に置く。
`preflight` が作り、`measure`・`budget`・`record-run`・`render pr` が読む。

標準出力は指定が無ければ JSON。終了コードは 0 = 成功、1 = 環境・検証の失敗、
2 = 使い方の誤り・許されない状態遷移。`--now ISO` は全コマンドで受け、時刻に依存する
判定（全体走査の期日・経過分・runId）をテストで固定できるようにしている。

外部コマンド: git は PATH のもの。gh は環境変数 `DEDUPE_GH`（既定 `gh`）、npx は
`DEDUPE_NPX`（既定 `npx`）で差し替えられる。gh が無い・失敗する・`--no-gh` のときは
`ghAvailable: false` として、Git だけで判定できる範囲で続ける。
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

# 許される状態遷移。done は採用済みで終端。declined は人の却下なので、人が明示的に
# open へ戻す以外では動かさない（再提案しないための防波堤）
TRANSITIONS = {
    "open": ("pr-open", "needs-decision", "stale", "declined"),
    "pr-open": ("open", "done", "declined"),
    "needs-decision": ("open", "declined", "done", "stale"),
    "declined": ("open",),
    "stale": ("open",),
    "done": (),
}

# config.json の既定値。欠けたキーはここから補う（辞書は 1 段ずつ merge、リストは置き換え）。
# caps は実行中のトークン消費の代理指標。トークン消費はエージェントからもスクリプトからも
# 読めないので、数えられるもの（項目数・経過分・走査エージェント数・issue 数・試行回数・
# 却下の連続数）で止める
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
# 実行状態の runId を引き継ぐのは、preflight からこの時間以内に限る（日付をまたいで
# 実行が続いても項目の createdRun が同じ実行に揃うように。古い状態ファイルは使わない）
RUN_STATE_MAX_AGE = dt.timedelta(hours=24)


class UsageError(Exception):
    """使い方の誤り・許されない状態遷移（終了コード 2）。"""


class EnvError(Exception):
    """環境・検証の失敗（終了コード 1）。"""


# ---------------------------------------------------------------- 入出力の下回り


def parse_time(text: str | None) -> dt.datetime:
    """ISO 8601 を tz 付きの datetime にする。tz が無ければローカル時刻とみなす。"""
    if text is None:
        return dt.datetime.now().astimezone()
    try:
        value = dt.datetime.fromisoformat(text.strip().replace("Z", "+00:00"))
    except ValueError as exc:
        raise UsageError(f"時刻を解釈できない: {text}") from exc
    if value.tzinfo is None:
        value = value.astimezone()
    return value


def iso(value: dt.datetime) -> str:
    return value.isoformat(timespec="seconds")


def dump_json(obj: Any) -> str:
    return json.dumps(obj, indent=2, ensure_ascii=False) + "\n"


def write_if_changed(path: Path, text: str) -> bool:
    """内容が変わるときだけ書く（変更の無い実行で mtime と差分を動かさない）。"""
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
    """実行状態ファイルの置き場。リポジトリの中に置かず作業ツリーを汚さない。"""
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
    """`**/` を「0 段以上のディレクトリ」として fnmatch で扱える形に展開する。

    fnmatch の `*` は `/` もまたぐので、`**/` は「消す」か「`*/` にする」の 2 通りで足りる
    （`**/node_modules/**` を先頭の `node_modules/x` にも深い `a/node_modules/x` にも当てる）。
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


# ---------------------------------------------------------------- 文脈


class Context:
    """台帳ディレクトリ・リポジトリルート・現在時刻・設定と台帳を束ねる。"""

    def __init__(self, directory: str | None, now: str | None):
        self.dir = Path(directory or Path(__file__).resolve().parent).resolve()
        self.now = parse_time(now)
        self.root = self._find_root()
        rel = os.path.relpath(self.dir, self.root).replace(os.sep, "/")
        # 台帳ディレクトリの位置は決め打ちせず、ルートからの相対で求める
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
                raise EnvError(f"git {' '.join(args)} を実行できない: {exc}") from exc
            return subprocess.CompletedProcess(args, 1, "", str(exc))
        if check and proc.returncode != 0:
            raise EnvError(f"git {' '.join(args)} が失敗した: {proc.stderr.strip()}")
        return proc

    def is_ancestor(self, sha: str, of: str = "HEAD") -> bool:
        return self.git("merge-base", "--is-ancestor", sha, of, check=False).returncode == 0

    # --- 設定と台帳

    @property
    def config(self) -> dict:
        if self._config is None:
            raw: Any = {}
            if self.config_path.exists():
                try:
                    raw = json.loads(self.config_path.read_text(encoding="utf-8"))
                except json.JSONDecodeError as exc:
                    raise EnvError(f"config.json を読めない: {exc}") from exc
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
            raise EnvError(f"ledger.json を読めない: {exc}") from exc
        if not isinstance(data, dict):
            raise EnvError("ledger.json の最上位がオブジェクトでない")
        return normalize_ledger(data)

    def save_ledger(self) -> bool:
        return write_if_changed(self.ledger_path, dump_json(self.ledger))

    # --- 実行状態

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
        """preflight から RUN_STATE_MAX_AGE 以内の実行状態だけを返す。"""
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
    """欠けた最上位キーを既定値で補う（形の検査は validate が行う）。"""
    ledger = empty_ledger()
    ledger.update(data)
    scan = empty_ledger()["scan"]
    if isinstance(data.get("scan"), dict):
        scan.update(data["scan"])
    ledger["scan"] = scan
    return ledger


# ---------------------------------------------------------------- 検査


def _is_int(value: Any, minimum: int = 0) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value >= minimum


def validate_config(raw: Any, config: dict) -> list:
    errors = []
    if raw is None:
        return ["config.json が無い"]
    if not isinstance(raw, dict):
        return ["config.json の最上位がオブジェクトでない"]
    if config.get("schema") != SCHEMA:
        errors.append(f"config.schema は {SCHEMA}")
    for key in ("baseBranch", "branchPrefix"):
        if not isinstance(config.get(key), str) or not config[key]:
            errors.append(f"config.{key} は空でない文字列")
    gates = config.get("gates")
    if not isinstance(gates, list):
        errors.append("config.gates は配列")
    else:
        for i, gate in enumerate(gates):
            if not (isinstance(gate, dict) and isinstance(gate.get("name"), str)
                    and isinstance(gate.get("command"), str)):
                errors.append(f"config.gates[{i}] は name と command（文字列）を持つ")
    scan = config.get("scan")
    if not isinstance(scan, dict):
        errors.append("config.scan はオブジェクト")
    else:
        if not (isinstance(scan.get("exclude"), list) and all(isinstance(p, str) for p in scan["exclude"])):
            errors.append("config.scan.exclude は文字列の配列")
        if not _is_int(scan.get("fullIntervalDays"), 1):
            errors.append("config.scan.fullIntervalDays は 1 以上の整数")
        if not _is_int(scan.get("incrementalMaxFiles"), 0):
            errors.append("config.scan.incrementalMaxFiles は 0 以上の整数")
    caps = config.get("caps")
    if not isinstance(caps, dict):
        errors.append("config.caps はオブジェクト")
    else:
        for key in DEFAULT_CONFIG["caps"]:
            minimum = 0 if key == "issuesPerRun" else 1
            if not _is_int(caps.get(key), minimum):
                errors.append(f"config.caps.{key} は {minimum} 以上の整数")
    restricted = config.get("restricted")
    if not (isinstance(restricted, list) and all(isinstance(r, str) for r in restricted)):
        errors.append("config.restricted は文字列の配列")
    issues = config.get("issues")
    if not isinstance(issues, dict):
        errors.append("config.issues はオブジェクト")
    else:
        if issues.get("mode") not in ISSUE_MODES:
            errors.append(f"config.issues.mode は {' / '.join(ISSUE_MODES)} のどれか")
        for key in ("label", "approveLabel"):
            if not isinstance(issues.get(key), str) or not issues[key]:
                errors.append(f"config.issues.{key} は空でない文字列")
    measure = config.get("measure")
    if not isinstance(measure, dict):
        errors.append("config.measure はオブジェクト")
    else:
        for key in ("tool", "version", "config"):
            if not isinstance(measure.get(key), str) or not measure[key]:
                errors.append(f"config.measure.{key} は空でない文字列")
    return errors


def validate_ledger(ledger: dict) -> list:
    errors = []
    if ledger.get("schema") != SCHEMA:
        errors.append(f"ledger.schema は {SCHEMA}")
    if ledger.get("kind") != "dedupe":
        errors.append('ledger.kind は "dedupe"')
    for key in ("nextId", "nextFindingId"):
        if not _is_int(ledger.get(key), 1):
            errors.append(f"ledger.{key} は 1 以上の整数")
    if not _is_int(ledger.get("declinedStreak"), 0):
        errors.append("ledger.declinedStreak は 0 以上の整数")
    prs = ledger.get("reconciledPrs")
    if not (isinstance(prs, list) and all(_is_int(n, 1) for n in prs)):
        errors.append("ledger.reconciledPrs は PR 番号の配列")
    scan = ledger.get("scan")
    for key in ("lastFullScanAt", "lastFullScanCommit", "lastScanCommit"):
        if scan.get(key) is not None and not isinstance(scan.get(key), str):
            errors.append(f"ledger.scan.{key} は文字列か null")
    items = ledger.get("items")
    if not isinstance(items, list):
        errors.append("ledger.items は配列")
        items = []
    seen = set()
    for i, item in enumerate(items):
        where = f"ledger.items[{i}]"
        if not isinstance(item, dict):
            errors.append(f"{where} はオブジェクト")
            continue
        item_id = item.get("id")
        if not (isinstance(item_id, str) and ITEM_ID_RE.match(item_id)):
            errors.append(f"{where}.id は D-0001 形式")
        elif item_id in seen:
            errors.append(f"{where}.id {item_id} が重複している")
        else:
            seen.add(item_id)
            next_id = ledger.get("nextId")
            if _is_int(next_id, 1) and id_number(item_id) >= next_id:
                errors.append(f"{where}.id {item_id} が nextId 以上")
        if item.get("status") not in ITEM_STATUSES:
            errors.append(f"{where}.status は {' / '.join(ITEM_STATUSES)} のどれか")
        if item.get("priority") not in PRIORITIES:
            errors.append(f"{where}.priority は {' / '.join(PRIORITIES)} のどれか")
        if not (isinstance(item.get("locations"), list) and all(isinstance(x, str) for x in item["locations"])):
            errors.append(f"{where}.locations は文字列の配列")
        if not isinstance(item.get("title"), str):
            errors.append(f"{where}.title は文字列")
        if not _is_int(item.get("lens"), 1):
            errors.append(f"{where}.lens は 1 以上の整数")
        if not _is_int(item.get("attempts"), 0):
            errors.append(f"{where}.attempts は 0 以上の整数")
        if item.get("issue") is not None and not _is_int(item.get("issue"), 1):
            errors.append(f"{where}.issue は issue 番号か null")
        if item.get("pr") is not None and not _is_int(item.get("pr"), 1):
            errors.append(f"{where}.pr は PR 番号か null")
    findings = ledger.get("findings")
    if not isinstance(findings, list):
        errors.append("ledger.findings は配列")
        findings = []
    seen = set()
    for i, finding in enumerate(findings):
        where = f"ledger.findings[{i}]"
        if not isinstance(finding, dict):
            errors.append(f"{where} はオブジェクト")
            continue
        finding_id = finding.get("id")
        if not (isinstance(finding_id, str) and FINDING_ID_RE.match(finding_id)):
            errors.append(f"{where}.id は F-0001 形式")
        elif finding_id in seen:
            errors.append(f"{where}.id {finding_id} が重複している")
        else:
            seen.add(finding_id)
        if finding.get("status") not in FINDING_STATUSES:
            errors.append(f"{where}.status は {' / '.join(FINDING_STATUSES)} のどれか")
        if finding.get("issue") is not None and not _is_int(finding.get("issue"), 1):
            errors.append(f"{where}.issue は issue 番号か null")
    return errors


# ---------------------------------------------------------------- gh


def gh_json(ctx: Context, args: list) -> Any:
    """gh を実行して JSON を返す。gh が無い・失敗する・JSON でないときは None。"""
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


# ---------------------------------------------------------------- 突き合わせ


def reconcile(ctx: Context, ledger: dict, use_gh: bool = True) -> dict:
    """前回までの実行の結末を台帳に戻す。順序に意味があるので R1 → R4 の順で行う。

    R1 採用の判定: ベースブランチの台帳で `pr-open` の項目は `done` にする。台帳の更新は
       実装と同じ PR に乗るので、台帳の行がコードと一緒にベースへ運ばれていれば採用された
       ことになる。マージコミット・squash・ローカルマージのどれでも同じ判定になり、gh が
       無くても動く。PR の状態で判定すると、ローカルでマージしてクローズ扱いになった PR を
       却下と誤る。コミットの祖先判定は squash で外れる。1 件でもあれば却下の連続数を 0 に戻す。
    R2 却下の判定（gh あり）: `branchPrefix` で始まる PR のうち、`OPEN` は保留（blocked の根拠）。
       `CLOSED` で未処理のものは `refs/pull/N/head` から PR 側の台帳を読み（ブランチ削除後も
       読める）、PR 側で `pr-open` かつその head の項目を、ベースで `done` でなければ
       `declined` にする。人の却下を次回に伝える唯一の経路で、以後は再提案しない。
       R1 の後に行うので、ローカルマージで `done` になった項目を `declined` に戻さない。
       PR 側にだけある残件・気付きは取り込む（同じ ID・同じ題名なら二重に足さない）。
    R2' 保留の判定（gh なし）: リモートの夜間ブランチのうち、ベースの祖先でもなく台帳の
       どの項目の `branch` にも現れないものは、状態を確かめられないので保留にする。
    R3 issue の結末（gh あり）: 自動で実装できず人に渡した `needs-decision` の項目は、issue を
       閉じる操作がそのまま判定になる。not planned で閉じた → `declined`、completed で
       閉じた → `done`、開いたまま承認ラベルが付いた → `open`（試行回数を 0 に戻す）。
       気付きは issue が閉じていれば `closed`。
    R4 消えた箇所: `open` / `needs-decision` の項目で、箇所のファイルが 1 つも無いものは
       `stale`。

    同じ入力に対して同じ結果になり、処理済みの PR は `reconciledPrs` で読み飛ばすので、
    何度走っても項目も却下の連続数も増えない。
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
            item["reason"] = "箇所のファイルがすべて無くなった"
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
    """PR 側の項目に当たるベースの項目。同じ ID・同じ題名、次に同じ題名・同じ箇所。"""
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
    """wanted が空いていればそれを、衝突すれば新しい ID を返し、次の番号を進める。"""
    used = {r.get("id") for r in records}
    if wanted in used or id_number(wanted) == 0:
        number = ledger[next_key]
        while f"{prefix}-{number:04d}" in used:
            number += 1
        wanted = f"{prefix}-{number:04d}"
    ledger[next_key] = max(ledger[next_key], id_number(wanted) + 1)
    return wanted


def merge_closed_pr(ledger: dict, pr_ledger: dict, number: int, head: str, run_id: str, result: dict) -> bool:
    """マージされずに閉じた PR の台帳をベースに取り込み、却下が出たかを返す。"""
    declined_any = False
    ledger["nextId"] = max(ledger["nextId"], pr_ledger.get("nextId") or 1)
    ledger["nextFindingId"] = max(ledger["nextFindingId"], pr_ledger.get("nextFindingId") or 1)
    for item in sorted((i for i in pr_ledger.get("items") or [] if isinstance(i, dict)),
                       key=lambda i: str(i.get("id"))):
        same = _same_item(ledger["items"], item)
        implemented = item.get("status") == "pr-open" and item.get("branch") == head
        if implemented:
            if same is not None and same.get("status") in ("done", "declined"):
                continue  # ローカルマージで採用済み、または却下を記録済み
            target = same
            if target is None:
                target = copy.deepcopy(item)
                target["id"] = _allocate(ledger["items"], str(item.get("id")), "D", "nextId", ledger)
                ledger["items"].append(target)
            target["status"] = "declined"
            target["reason"] = f"PR #{number} がマージされずに閉じられた"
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
            item["reason"] = f"issue #{item['issue']} が not planned で閉じられた"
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


# ---------------------------------------------------------------- 実行の種類


def changed_files(ctx: Context, since: str) -> list:
    """since..HEAD の変更ファイルから、除外 glob と台帳ディレクトリを除いたもの。"""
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
    """自動で実装する対象の残件: open・高か中・試行回数が上限未満。"""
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
    """全体走査にすべき根拠。changed が None なのは前回の走査コミットから差分を取れないとき。"""
    scan = ledger["scan"]
    reasons = []
    last_full = scan.get("lastFullScanAt")
    if not last_full:
        reasons.append("全体走査の記録が無い")
    else:
        try:
            age = ctx.now - parse_time(last_full)
        except UsageError:
            age = None
        days = ctx.config["scan"]["fullIntervalDays"]
        if age is None:
            reasons.append("全体走査の時刻を読めない")
        elif age >= dt.timedelta(days=days):
            reasons.append(f"前回の全体走査から {days} 日以上たった")
    if changed is None:
        if scan.get("lastScanCommit"):
            reasons.append("前回の走査コミットが履歴に無い")
        elif last_full:
            reasons.append("走査コミットの記録が無い")
    elif changed > ctx.config["scan"]["incrementalMaxFiles"]:
        reasons.append(f"変更ファイルが {changed} 件で増分走査の上限"
                       f" {ctx.config['scan']['incrementalMaxFiles']} を超える")
    return reasons


def decide_mode(pending: list, declined_streak: int, full_reasons: list, changed: int,
                backlog: int, caps: dict) -> tuple:
    """実行の種類と根拠を、上から最初に当たったもので決める。

    1. blocked: 未マージの夜間 PR がある。台帳が PR に乗る以上、積み増すと同じ項目を
       二重に実装し、レビュー待ちも増える（PR を積み重ねる案は採らない）
    2. suspended: 却下が `maxDeclinedStreak` 本続いた。採用されない提案を出し続けるのが
       最も無駄なので、人が設定を見直して `resume` するまで止まる
    3. full: 全体走査が初回・`fullIntervalDays` 以上前・前回の走査コミットが履歴に無い・
       変更ファイルが `incrementalMaxFiles` を超える
    4. drain: 実装対象の残件が 1 回の上限 `itemsPerRun` 以上（走査せずに消化する）
    5. incremental: 変更ファイルがある
    6. drain: 残件がある
    7. noop

    費用の大半は全体の棚卸しで、残件があるのに毎晩全体を走査する理由が無い。
    エージェントの判断に任せると実行ごとに再現しないので、ここで決定的に決める。
    """
    if pending:
        return "blocked", [f"未マージの夜間 PR がある: {', '.join(map(str, pending))}"]
    if declined_streak >= caps["maxDeclinedStreak"]:
        return "suspended", [f"夜間 PR の却下が {declined_streak} 回続いた（resume で再開）"]
    if full_reasons:
        return "full", list(full_reasons)
    if backlog >= caps["itemsPerRun"]:
        return "drain", [f"残件 {backlog} 件が 1 回の上限 {caps['itemsPerRun']} 件以上"]
    if changed > 0:
        return "incremental", [f"前回の走査から {changed} 件のファイルが変わった"]
    if backlog > 0:
        return "drain", [f"残件が {backlog} 件ある"]
    return "noop", ["残件も変更も無い"]


# ---------------------------------------------------------------- コマンド


def cmd_preflight(ctx: Context, args: argparse.Namespace) -> int:
    config = ctx.config  # 読み込むと _config_raw も決まる
    errors = validate_config(ctx._config_raw, config) + validate_ledger(ctx.ledger)
    if errors:
        raise EnvError("検証に失敗した: " + "; ".join(errors))
    base_branch = ctx.config["baseBranch"]
    current = ctx.git("rev-parse", "--abbrev-ref", "HEAD").stdout.strip()
    if current != base_branch:
        raise EnvError(f"ベースブランチ {base_branch} にいない（現在 {current}）")
    if ctx.git("status", "--porcelain").stdout.strip():
        raise EnvError("作業ツリーに未コミットの変更がある")
    base_sha = ctx.git("rev-parse", "HEAD").stdout.strip()
    run_id = ctx.now.strftime("%Y-%m-%d")
    # preflight は新しい実行の始まりなので、古い実行状態の runId を引き継がない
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

    output = {
        "mode": mode,
        "reasons": reasons,
        "runId": run_id,
        "branch": f"{ctx.config['branchPrefix']}{ctx.now.strftime('%Y%m%d')}",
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
    raise UsageError(f"項目 {item_id} が無い")


def finding_by_id(ctx: Context, finding_id: str) -> dict:
    for finding in ctx.ledger["findings"]:
        if finding.get("id") == finding_id:
            return finding
    raise UsageError(f"気付き {finding_id} が無い")


def split_csv(text: str | None) -> list:
    return [part.strip() for part in (text or "").split(",") if part.strip()]


def cmd_list(ctx: Context, args: argparse.Namespace) -> int:
    statuses, priorities = split_csv(args.status), split_csv(args.priority)
    for status in statuses:
        if status not in ITEM_STATUSES:
            raise UsageError(f"状態 {status} は無い")
    for priority in priorities:
        if priority not in PRIORITIES:
            raise UsageError(f"優先度 {priority} は無い")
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
        sys.stdout.write("| ID | 状態 | 優先度 | 題名 | 箇所 |\n| --- | --- | --- | --- | --- |\n")
        for item in items:
            locs = ", ".join(f"`{loc}`" for loc in item.get("locations") or [])
            sys.stdout.write(f"| {item['id']} | {item.get('status')} | {item.get('priority')} | "
                             f"{md_cell(item.get('title', ''))} | {locs} |\n")
    return 0


def md_cell(text: str) -> str:
    return str(text).replace("|", "\\|").replace("\n", " ")


def check_priority(priority: str) -> None:
    if priority not in PRIORITIES:
        raise UsageError(f"優先度は {' / '.join(PRIORITIES)} のどれか")


def cmd_add(ctx: Context, args: argparse.Namespace) -> int:
    check_priority(args.priority)
    if args.lens < 1:
        raise UsageError("--lens は 1 以上")
    locations = split_csv(args.locations)
    if not locations:
        raise UsageError("--locations に 1 つ以上の箇所が要る")
    if args.status == "needs-decision" and not args.reason:
        raise UsageError("needs-decision で足すには --reason が要る")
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
    """項目を更新する。気付き（F-）は --issue と --status open|issue|closed だけ受ける。

    同じ状態への --status は遷移として扱わず、他の欄の更新だけを行う。pr-open から open へ
    戻すとき（実装を取り消したとき）は branch / commit を消す。残すと、gh の無い突き合わせが
    そのブランチを処理済みとみなしてしまう。
    """
    if FINDING_ID_RE.match(args.id):
        finding = finding_by_id(ctx, args.id)
        if args.status and args.status not in FINDING_STATUSES:
            raise UsageError(f"気付きの状態は {' / '.join(FINDING_STATUSES)} のどれか")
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
            raise UsageError(f"{args.id}: {current} から {target} へは変えられない")
        if target == "pr-open" and not (args.commit and args.branch):
            raise UsageError("pr-open にするには --commit と --branch が要る")
        if target in ("needs-decision", "declined") and not args.reason:
            raise UsageError(f"{target} にするには --reason が要る")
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
                item["reason"] = f"自動実装を {limit} 回試して失敗した"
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
    """今回 pr-open にした項目。preflight の突き合わせで前回までの pr-open は done になる。"""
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
        raise EnvError(f"実行状態が無い（先に preflight を実行する）: {ctx.state_path}")
    return state


def elapsed_minutes(ctx: Context, state: dict) -> float:
    return round((ctx.now - parse_time(state["startedAt"])).total_seconds() / 60, 1)


def cmd_budget(ctx: Context, args: argparse.Namespace) -> int:
    """新しい項目を始めてよいかを、数えられる代理指標で判定する。

    実行中のトークン消費はエージェントからもスクリプトからも読めないので、経過分
    （`caps.minutes`）と今回 PR に入れた項目数（`caps.itemsPerRun`）で止める。
    `stop` が真なら新しい項目を始めない（途中の項目は仕上げてよい）。
    """
    state = require_state(ctx)
    caps = ctx.caps
    elapsed = elapsed_minutes(ctx, state)
    implemented = len(pr_open_items(ctx))
    reasons = []
    if elapsed >= caps["minutes"]:
        reasons.append(f"経過 {elapsed} 分が上限 {caps['minutes']} 分に達した")
    if implemented >= caps["itemsPerRun"]:
        reasons.append(f"実装済み {implemented} 件が上限 {caps['itemsPerRun']} 件に達した")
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
    """jscpd を固定設定で回し、クローン数と重複行数の絶対数だけを返して記録する。

    主指標は台帳の残件数（高 + 中）と採用・却下の累計で、jscpd は副指標。jscpd は
    トークン一致（レンズ 1）しか映さないので、重複率と閾値は出力にも記録にも入れない
    （重複率を目標にすると、誤った共通化や除外の追加という安い手段に圧力がかかる）。
    設定（jscpd.json）とバージョンをリポジトリに固定するのは、別の晩の数と比べるため。
    計測できなくても実行は続けるので、失敗は null と error を返して終了コード 0 にする。
    """
    measure = ctx.config["measure"]
    result: dict = {"label": args.label, "clones": None, "duplicatedLines": None}
    out_dir = tempfile.mkdtemp(prefix="dedupe-jscpd-")
    try:
        report = None
        config_path = ctx.dir / measure["config"]
        if measure.get("tool") != "jscpd":
            result["error"] = f"計測ツール {measure.get('tool')} には対応していない"
        elif not config_path.exists():
            result["error"] = f"jscpd の設定が無い: {config_path}"
        else:
            npx = os.environ.get("DEDUPE_NPX", "npx")
            cmd = [npx, "--yes", f"jscpd@{measure['version']}", "--silent", "--reporters", "json",
                   "--config", str(config_path), "--output", out_dir, str(ctx.root)]
            try:
                proc = run(cmd, cwd=ctx.root, timeout=MEASURE_TIMEOUT_SEC)
            except FileNotFoundError:
                proc = None
                result["error"] = f"{npx} が見つからない"
            except subprocess.TimeoutExpired:
                proc = None
                result["error"] = f"{MEASURE_TIMEOUT_SEC} 秒で終わらなかった"
            except OSError as exc:
                proc = None
                result["error"] = f"{npx} を実行できない: {exc}"
            if proc is not None:
                report_path = Path(out_dir) / "jscpd-report.json"
                if proc.returncode != 0:
                    tail = (proc.stderr or proc.stdout).strip().splitlines()[-1:] or [""]
                    result["error"] = f"jscpd が終了コード {proc.returncode} で失敗した: {tail[0]}"
                elif not report_path.exists():
                    result["error"] = "jscpd-report.json が出力されなかった"
                else:
                    try:
                        report = json.loads(report_path.read_text(encoding="utf-8"))
                    except (json.JSONDecodeError, OSError) as exc:
                        result["error"] = f"jscpd-report.json を読めない: {exc}"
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
    """変更ファイルに掛かるクローンを、トークン数の多い順に SEED_LIMIT 件まで整形する。"""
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
            "夜間の重複解消の走査で見つけた、重複以外の気付きです。自動では対応していません。",
            "",
            "## 箇所",
            f"- `{finding.get('location')}`",
            "",
            "## 内容",
            str(finding.get("note") or ""),
            "",
            "## 閉じ方",
            "対応した・不要と判断したら閉じてください。次回の実行で台帳の記録も閉じます。",
            "",
            f"<!-- dedupe-ledger: {record_id} -->",
            "",
        ])
    item = item_by_id(ctx, record_id)
    locations = [f"- `{loc}`" for loc in item.get("locations") or []]
    return "\n".join([
        f"夜間の重複解消で見つけた重複のうち、自動では実装しなかった項目です（{record_id}、"
        f"優先度 {item.get('priority')}、レンズ {item.get('lens')}）。",
        "",
        "## 重複の内容",
        str(item.get("title") or ""),
        "",
        "## 箇所",
        *locations,
        "",
        "## 解消方針",
        str(item.get("plan") or ""),
        "",
        "## 影響",
        str(item.get("impact") or ""),
        "",
        "## 自動で実装しなかった理由",
        str(item.get("reason") or ""),
        "",
        "## 判定の伝え方",
        "この issue の閉じ方がそのまま台帳に戻り、次回の実行が従います。",
        "",
        "- **not planned で閉じる** → 却下。以後この重複は提案しません",
        f"- **`{approve}` ラベルを付ける** → 次回の実行で自動で実装します",
        "- **completed で閉じる** → 対応済みとして台帳を閉じます",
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
    lines = ["| 日付 | mode | 残件 高 | 残件 中 | 採用累計 | 却下累計 | クローン数 | 重複行数 |",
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
        lines.append("| （記録なし） | | | | | | | |")
    return "\n".join(lines) + "\n"


def render_pr(ctx: Context) -> str:
    state = ctx.fresh_state() or {}
    run_id = ctx.run_id
    ledger = ctx.ledger
    out = ["## 実装した項目", "", "| ID | 優先度 | 題名 | 箇所 | コミット |", "| --- | --- | --- | --- | --- |"]
    implemented = pr_open_items(ctx)
    for item in implemented:
        locs = ", ".join(f"`{loc}`" for loc in item.get("locations") or [])
        out.append(f"| {item['id']} | {item.get('priority')} | {md_cell(item.get('title', ''))} | "
                   f"{locs} | {item.get('commit') or ''} |")
    if not implemented:
        out.append("| （なし） | | | | |")
    added = [i for i in ledger["items"] if i.get("createdRun") == run_id]
    out += ["", "## 今回足した項目", ""]
    if added:
        out += ["| ID | 状態 | 優先度 | 題名 |", "| --- | --- | --- | --- |"]
        out += [f"| {i['id']} | {i.get('status')} | {i.get('priority')} | {md_cell(i.get('title', ''))} |"
                for i in added]
    else:
        out.append("なし")
    rec = state.get("reconcile") or {}
    if rec.get("done") or rec.get("declined"):
        out += ["", "## 前回までの結末", "",
                f"- 採用: {', '.join(rec.get('done') or []) or 'なし'}",
                f"- 却下: {', '.join(rec.get('declined') or []) or 'なし'}"]
    counts = backlog_counts(ledger)
    out += ["", "## 残件", "",
            f"高 {counts['high']} / 中 {counts['medium']} / 低 {counts['low']} / "
            f"判断待ち {counts['needsDecision']}"]
    jscpd = state.get("jscpd") or {}
    before, after = jscpd.get("before") or {}, jscpd.get("after") or {}
    out += ["", "## 計測（jscpd、副指標）", "",
            "| | クローン数 | 重複行数 |", "| --- | --- | --- |",
            f"| before | {_num(before.get('clones'))} | {_num(before.get('duplicatedLines'))} |",
            f"| after | {_num(after.get('clones'))} | {_num(after.get('duplicatedLines'))} |",
            "", "## 推移（直近 7 回）", ""]
    return "\n".join(out) + "\n" + render_trend(ctx, 7)


def cmd_render(ctx: Context, args: argparse.Namespace) -> int:
    if args.what == "issue":
        if not args.id:
            raise UsageError("render issue には ID が要る")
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
    row = {
        "runId": run_id,
        "mode": args.mode,
        "baseSha": base_sha,
        "durationMin": elapsed_minutes(ctx, state) if state.get("startedAt") else None,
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
    parser.add_argument("--dir", help="台帳ディレクトリ（既定: このスクリプトの場所）")
    parser.add_argument("--now", help="現在時刻（ISO 8601。テスト用）")
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--dir", default=argparse.SUPPRESS, help=argparse.SUPPRESS)
    common.add_argument("--now", default=argparse.SUPPRESS, help=argparse.SUPPRESS)
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("preflight", parents=[common], help="突き合わせと実行の種類の決定")
    p.add_argument("--no-gh", action="store_true")
    p.set_defaults(func=cmd_preflight)

    p = sub.add_parser("list", parents=[common], help="項目の一覧")
    p.add_argument("--status")
    p.add_argument("--priority")
    p.add_argument("--format", choices=("json", "table", "compact"), default="json")
    p.set_defaults(func=cmd_list)

    p = sub.add_parser("add", parents=[common], help="項目を足す")
    p.add_argument("--title", required=True)
    p.add_argument("--lens", type=int, required=True)
    p.add_argument("--priority", required=True)
    p.add_argument("--locations", required=True)
    p.add_argument("--plan", required=True)
    p.add_argument("--impact", required=True)
    p.add_argument("--status", choices=("open", "needs-decision"), default="open")
    p.add_argument("--reason")
    p.set_defaults(func=cmd_add)

    p = sub.add_parser("add-finding", parents=[common], help="重複以外の気付きを足す")
    p.add_argument("--title", required=True)
    p.add_argument("--location", required=True)
    p.add_argument("--note", required=True)
    p.set_defaults(func=cmd_add_finding)

    p = sub.add_parser("set", parents=[common], help="項目を更新する")
    p.add_argument("id")
    p.add_argument("--status")
    p.add_argument("--priority")
    p.add_argument("--reason")
    p.add_argument("--commit")
    p.add_argument("--branch")
    p.add_argument("--issue", type=int)
    p.add_argument("--attempt", action="store_true")
    p.set_defaults(func=cmd_set)

    p = sub.add_parser("set-scan", parents=[common], help="走査の記録を更新する")
    p.add_argument("--mode", choices=("full", "incremental"), required=True)
    p.add_argument("--commit", required=True)
    p.set_defaults(func=cmd_set_scan)

    p = sub.add_parser("pick", parents=[common], help="今回実装する項目")
    p.add_argument("--limit", type=int)
    p.set_defaults(func=cmd_pick)

    p = sub.add_parser("budget", parents=[common], help="上限に達したか")
    p.set_defaults(func=cmd_budget)

    p = sub.add_parser("measure", parents=[common], help="jscpd で計測する")
    p.add_argument("--label", choices=("before", "after"), required=True)
    p.add_argument("--changed-since")
    p.set_defaults(func=cmd_measure)

    p = sub.add_parser("issue-candidates", parents=[common], help="issue にすべき項目・気付き")
    p.set_defaults(func=cmd_issue_candidates)

    p = sub.add_parser("render", parents=[common], help="issue / PR 本文・推移表")
    p.add_argument("what", choices=("issue", "pr", "trend"))
    p.add_argument("id", nargs="?")
    p.add_argument("--last", type=int, default=7)
    p.set_defaults(func=cmd_render)

    p = sub.add_parser("record-run", parents=[common], help="runs.jsonl に 1 行追記する")
    p.add_argument("--mode", required=True)
    p.add_argument("--gates", choices=("pass", "baseline-same", "fail"), required=True)
    p.add_argument("--agents", type=int, default=0)
    p.add_argument("--reverted", type=int, default=0)
    p.add_argument("--issues-created", type=int, default=0)
    p.add_argument("--notes")
    p.set_defaults(func=cmd_record_run)

    p = sub.add_parser("resume", parents=[common], help="suspended を解く")
    p.set_defaults(func=cmd_resume)

    p = sub.add_parser("validate", parents=[common], help="config.json と ledger.json を検査する")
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
