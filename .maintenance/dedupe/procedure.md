# Dedupe refactoring

**Phase 0 (machine detection, optional) → Phase 1 (inventory) → Phase 2 (implementation).
Do not proceed to phase 2 without approval of phase 1.**

If an argument is given, interpret it as the target scope (directory / package).
Otherwise, the whole current repository. In monorepo or multi-repo setups, **stay within one
repository**.

When the target repository has `.maintenance/dedupe/ledger.json`, do steps 1–2 of "Running
manually in a repository that has a ledger" at the end before phase 0, and follow steps 3–6 of
the same section in the later phases.

---

## Phase 0: Machine detection (optional; continue even if it fails)

First list token-match-based clone candidates with jscpd and use them as seeds for phase 1.
**jscpd output is "candidates", not "findings"** — whether to adopt each one always goes
through the exclusion criteria of phase 1.

1. Set the timeout on the command-execution tool side (for Claude Code, the Bash tool's
   `timeout` parameter) to about 120 seconds and run it. Do not use the shell `timeout` command:
   it is not standard on macOS and fails to even start with exit 127. **Write nothing to the
   target repository** (do not commit or generate a config file either; output goes to the
   scratchpad):

   ```sh
   npx --yes jscpd@5 --silent --reporters json --mode weak \
     --output <scratchpad> \
     --ignore "**/node_modules/**,**/.venv/**,**/vendor/**,**/dist/**,**/*.lock,**/migrations/**" \
     <scope>
   ```

   Reflect phase 1's exclusions (generated code, vendored code, dependencies, lock files,
   migrations) in ignore to match the repository

2. The generated `jscpd-report.json` contains code fragments for each duplicate pair and can
   get large, so **do not read it whole**. Use jq to reduce it to the location info of roughly
   the top 20 by token count:

   ```sh
   jq -r '.duplicates | sort_by(-.tokens) | .[:20][] |
     "\(.firstFile.name):\(.firstFile.start) <=> \(.secondFile.name):\(.secondFile.start) (\(.lines)L/\(.tokens)tok)"' \
     <scratchpad>/jscpd-report.json
   ```

3. If `npx` is not on PATH (volta / nvm etc. may not be on a non-interactive shell's PATH),
   retry **once** through the user's shell initialization (equivalent of `~/.zshrc`)
   (e.g. `$SHELL -lic '<the command above>'`). If it is still unavailable, or the download or
   scan fails, **skip it silently without spending time on error reports** and proceed to the
   regular phase 1 scan (this procedure works in repositories without node tooling)
4. Do not use `--threshold`. **Do not make the duplication rate a pass criterion or a work
   target.** Token-match rate cannot measure "duplication of knowledge" (lenses 2–4 are
   invisible to it by nature), and turning it into a numeric target puts pressure on cheap
   moves such as wrong abstractions and extra ignores

---

## Phase 1: Inventory

### Detection

Read the target scope and look for duplication in the following order. Use grep / structural
search; do not list things from assumptions. Generated code, vendored code, dependency
directories (`node_modules` / `.venv` etc.), lock files and migrations are out of scope.

In environments that can run subagents in parallel, assign **one agent per lens below** and
have each scan the whole scope. **Do not parallelize by splitting directories** —
cross-file duplication (the most valuable thing to detect) would become invisible to every
agent.

Decide whether to launch scan agents by the size of the target. Each one carries a fixed cost
of reading the instructions and the scope, and since the lenses overlap, the same location gets
reported by several agents, which the main agent then has to re-check with grep. If the target
scope's main code (a rough line count excluding tests and generated files is enough) is
**under 10,000 lines, do not launch any; the main agent scans directly**. Only above that,
launch lens agents within the cap below (in 2026-11, launching 4 lens agents on a TS repository
with about 6,800 lines of main code consumed about 30% of the whole session's tokens on
scanning alone, and 2–3 agents reported the same candidates).

The total number of subagents is **capped at the number of lenses**. Do not launch any agents
other than lens agents under any label, such as per-area, per-directory or "supplementary
scan" (for the same reason as the splitting ban above, and because scanning cost grows in
proportion to the number of agents. On 2026-08-23, running without this cap launched 17 agents,
5 lens plus 12 per-area, and scanning alone consumed about 80% of that block's token cost).
Launch scan agents with a read-only agent type (Explore etc.), and if the launch mechanism
supports specifying the model and effort, specify a cheap model and low effort — the scan's job
is listing candidates, and the main agent does verification and implementation, so the harm of
lower capability is small. Include in each agent's instructions that it should "batch grep and
searches, and report within about 40 tool calls".

40 is a guideline for the upper limit, not an obligation to use it all. Because of that, cheap
models sometimes close their report well before the limit while self-reporting "unverified" or
"unscanned" parts (on 2026-11-12, in a repository with about 190,000 lines of main code, the
lens 1 agent given 33 seed pairs finished in 10 calls and the lens 4 agent in 9, returning
reports saying half the seeds and their own scan were entirely not done). If a report leaves
unverified or unscanned ranges, **ask the same agent to continue** before presenting the table
(only in environments that can resume an agent with its conversation intact. Do not launch a
new agent — to respect the cap). Resume each agent at most once; state any range still left
after that as "unscanned" after the table. If you only add a note without resuming, the
unscanned part tends to be skimmed over at approval time and treated as covered.

If phase 0 produced a candidate list, pass it to the lens 1 agent as seeds.
**Seeds are additional input and do not replace its own scan.** In that case lens 1's job
becomes "applying the exclusion criteria to the seeds" and "scanning near-identical neighbors
that jscpd cannot catch (reordered statements, minor modifications)". The other lenses (2–5)
target duplication invisible to jscpd, so they scan as usual whether or not there are seeds.

1. **Identical to near-identical code blocks** (from copy-paste, including ones differing only
   in variable names)
2. **Reimplementations of the same domain rule** (validation, conversion or decision logic in
   several places)
3. **The same calling convention for an external interface** (retries, error handling,
   formatting reimplemented in each place)
4. **Types / schemas that grew in parallel** (separate type definitions for the same concept)
5. **Duplicated test setup** (not turned into fixtures / factories)

### Exclusions (important)

Do **not list the following as duplication**. Consolidating them raises coupling and makes
things worse.

- **Coincidental duplication**: things that merely look alike right now but have different
  reasons to change (actors, lifecycles). DRY is about "duplication of knowledge", not
  "matching strings"
- **Only 2 places and the abstraction is not obvious**: rule of three. Waiting for a third
  place is cheaper
- **Consolidation would sprout flag arguments or conditionals**: that is evidence of two
  different things

Among the exclusions, list the confusing ones in a few lines at the end of the list as
"**Decided not to consolidate**" with reasons. This removes the cost of reconsidering the next
time the same question comes up. In a repository that has a ledger, also record these in the
ledger (step 4 of "Running manually in a repository that has a ledger" at the end). Listing them
only in the table leaves them in the conversation alone, and the next full scan finds the same
candidates and judges them again (a run on 2026-12-04 on a TS monorepo with about 73,000 lines
of main code, which used 5 scan agents and about 520,000 tokens, spent most of its judgments on
exactly this).

### Check before listing in the table

A scan agent's report is a list of candidates, not findings. Before listing anything in the
table, the main agent reads the code at each candidate's locations and checks the following
three points. A candidate that fails any one of them is not listed in the table; if it is
confusing, move it to "Decided not to consolidate" at the end.

1. **Does consolidating sprout flag arguments or conditionals?** Write out the branches,
   arguments and pre/post-processing that exist on only one side, and think through what the
   shared part would look like. If it needs a boolean argument or an `if (kind === ...)`, it
   falls under the third exclusion (two different things)
2. **Do lines or locations really go down?** Count in actual lines, including the extracted
   function, type and imports and the changes on the calling side. Do not list an estimate such
   as "about 3 fewer lines per file" as it is. Also count the locations before and after
   consolidation here (e.g. 3 → 1) and attach the count to the plan
3. **Is there a note saying not to share it?** Read the comments around the locations, the
   header at the top of the file, JSDoc and design documents for statements such as
   "deliberately kept separate" or "synchronized by hand". If there is one, do not list the
   candidate unless you have grounds to overturn that decision, and cite the note as the reason
   for not consolidating

The candidates are dropped before approval because dropping them after approval wastes a human
approval and a ledger record (on 2026-12-04, on a TS monorepo with about 73,000 lines of main
code, 3 low-priority candidates from a scan agent on a cheap model were listed in the table
after only a shallow check, and the check before implementation, after approval, found that all
3 had "no grounds for consolidation" and dropped them). This check is not delegated to the scan
agents for the same reason as "the main agent does verification and implementation" above:
leaving it to a cheap model repeats the same shallowness.

### Output

Present the following table and **stop**. Do not change code at this point.

| #   | Priority | Location | Duplication | Plan | Impact |
| --- | -------- | -------- | ----------- | ---- | ------ |

- **Location** in `path/to/file.py:123` form (make it clickable)
- **Plan** in one line ("extract a shared function into `X`", "converge on the type in `Y`",
  etc.), with the number of locations before and after consolidation (e.g. 3 → 1)
- **Impact**: a rough count of files touched, and whether tests cover them

Priority criteria:

- **High** — implementations scattered across 3 or more places / duplicated domain rules (the
  classic case where fixing only one side causes bugs) / cases where a fix has already landed
  on only one side and they are **diverging right now**
- **Medium** — 2–3 places, but the abstraction is obvious and the extraction target fits
  naturally into an existing module
- **Low** — test boilerplate, local formatting, nice-to-haves

Add a line after the table: whether high and medium may be implemented, or whether to narrow
the scope.

---

## Phase 2: Implementation

Work only on approved items. **This step is intentionally serial.** Deduplication gathers
several places into one extraction target, and parallelizing makes agents collide at that
target.

1. **Create a branch** (`refactor/dedupe-<scope>` etc.). Do not work directly on the default
   branch
2. **Decide the test strategy**: before starting, run the test suite once and record its
   duration and results
   - **Baseline**: record the list of failing test files and the failure count.
     Existing failures are unrelated to the refactoring, so **do not re-investigate them
     afterwards** (only list them in the completion report)
   - If the suite is slow (guideline: over 30 seconds), switch per-item checks to **runs
     limited to the changed modules and their dependents**, and run the full suite only once
     at the end
3. **1 item = 1 commit.** Proceed in the table's # order (high → medium).
   **At most 8 items per run** (or as the user specifies). Do not implement the excess; report
   it and leave it for the next run
   - Before each commit, run tests in the scope of the strategy above. The pass condition is
     not "green" but **"no new failures compared with the baseline"**. Only when a change
     touches an already-failing file, check closely that the failures in that file have not
     changed
   - If a new failure appears, resolve it before moving on. However, **if two attempts do not
     resolve it, revert that item's changes and mark it "skipped"** (do not keep at it)
   - Report progress in one line after each item (e.g. `3/8 done: extract formatOdds`)
   - The commit message states what was consolidated
     (`refactor: extract X shared by A and B`)
4. **Do not change behavior.** Do not fix bugs found during refactoring; report them instead
   (if you want to fix them, use a separate commit and PR from the refactoring)
5. **Do not push or merge. Do not create a PR either.** Keep everything local until explicitly
   asked

### Completion report

- Implemented items / skipped items (including reverts and items over the cap) and why
- Each commit's hash and a one-line summary, and the number of locations before and after
  consolidation (e.g. 3 → 1)
- Test results (difference from the baseline. **If there are new failures, write them honestly
  together with the output**)
- Only if phase 0 was run: the change in the number of clones detected by jscpd, **re-measured
  with the same flags**. Note that resolutions from lenses 2–5 do not show up in the number.
  Do not include the duplication rate (%)
- The list of tests that were already failing at baseline (state that they were not touched)
- Things found along the way but left out of scope (bugs, design concerns)

---

## Ongoing operation (ledger and unattended runs)

Placing `.maintenance/dedupe/` in the target repository keeps inventory results across runs in
a ledger (`ledger.json`) and lets the same procedure run unattended on a schedule. Only
`ledger.py` in the same directory reads and writes the ledger; do not edit it by hand.

### Running manually in a repository that has a ledger

The interactive procedure (stop at the phase 1 table and wait for approval, no push and no PR)
does not change. Stopping for approval is the intended design for manual runs. On top of it,
leave the same reconcile, measurements and run record as unattended runs, because if hand fixes
drop out of the trend table, the backlog can no longer be tracked with the same yardstick as the
nightly runs. Below, `ledger.py` is short for `python3 .maintenance/dedupe/ledger.py`.

1. **Reconcile on the work branch**: cut a work branch from the latest base branch
   (`baseBranch` in `config.json`; use this branch for step 1 of phase 2), and before changing
   anything run `ledger.py preflight --manual`. The outcomes of earlier PRs and issues flow back
   into the ledger and the run record starts. If the ledger was rewritten (`ledgerChanged`),
   include that change in the commit of step 6
   - It is refused once the ledger has changed on the work branch. Reconcile treats `pr-open`
     items in this ledger as having reached the base, so unmerged items would be mistaken for
     adopted ones
   - `mode` is for information only and does not stop manual work. `blocked` means a nightly PR
     is open, so tell the user before going on, to avoid implementing the same items as that PR
   - Do not narrow the scan range by `mode`. If there is no argument (scope), scan the whole
     repository even when `mode` is `incremental`. Scan only the diff (the list at
     `scan.changedFilesPath`) when the user asked for the diff only. A full scan is not
     exhaustive; each run leaves some things unseen. The 8 items that the full scan of sns on
     2026-12-05 (`incremental`, 39 changed files) newly found (5 implemented, 11 locations
     removed by consolidation) all had their locations neither in those 39 files nor in the same
     directories. They were things the previous full scan had missed, and a diff-only scan
     would have found none of them. Add candidates found outside the diff to the ledger like
     any other. Unattended runs default to the diff because no human can choose the cost of
     each night
   - If it fails (non-zero exit code), skip the records (steps 2, 5 and 6), go through phases
     0–2 only, and state in the completion report that nothing was recorded and why. Do not stop
     manual work for the sake of records
2. **Measure (before)**: `ledger.py measure --label before`. The settings and version are pinned,
   so the numbers compare with the nightly runs. The returned `seeds` are the clones not yet
   judged: pairs already handled in the ledger (where an item or a decision not to consolidate
   has both files among its locations) are excluded, so they can serve as the seeds of lens 1 in
   place of the phase 0 candidates. If you run phase 0 separately, pairs that were already judged
   come back as candidates. For a run that scans only the diff, add
   `--changed-since <scan.since returned by preflight>` (add the same value to `after` in
   step 5)
3. **Do not re-propose**: before phase 1, read `ledger.py list --format compact` and leave
   `declined` (rejected by a human) and `done` (adopted) items, and `active` decisions not to
   consolidate (`K-`), out of the table. Review `expired` decisions: they expired because the
   locations changed substantially after the decision (if the conclusion is the same, run
   `ledger.py set <K-ID> --status active`; if it changed, list the item in the table). If you
   launch scan agents, include the items of this list that are not to be listed in the table in
   each agent's instructions as "known items not to report". If agents report known candidates
   and the main agent drops them afterwards, the same judgment gets made twice, once in the scan
   and once in the reconcile
4. **Add to the ledger**: after presenting the inventory table, add only items not yet in the
   ledger with `ledger.py add`. Record each "decided not to consolidate" item at the end of the
   table one by one with `ledger.py keep --title ... --locations "path:line,path:line"
--reason "<why not to consolidate>"` (to overturn a decision, use
   `ledger.py set <K-ID> --status expired --reason "<why it was overturned>"`). Do not record
   locations you have not checked as a decision. The number of undecided clones in `measure`
   goes down because of these decisions, so recording them just to lower the number makes the
   number meaningless, the same as adding a jscpd exclusion.
   Add findings other than duplication (suspected bugs etc.) with `ledger.py add-finding`.
   Mark an item the human explicitly declined in the table with
   `ledger.py set <ID> --status declined --reason "<the human's reason>"` (leave items that were
   merely not chosen as `open`)

5. **Record the implementation**: record approved and implemented items with
   `ledger.py set <ID> --status pr-open --commit <SHA> --branch <branch>
--sites-before <locations before consolidation> --sites-after <locations after consolidation>`.
   Count the locations as the number of places where the same knowledge was implemented, before
   and after consolidation (3 reimplementations moved into one function are 3 and 1). This is so
   the effect of a resolution that shows up in neither jscpd nor the remaining items accumulates
   in the "locations removed by consolidation" column of the trend table.
   When you implement a `needs-decision` (awaiting a human decision) item that was approved in
   the table, add `--reason "approved by a human in the table: <what was decided>"` to the same
   `set` (it is refused without it. Do not route it through `open`: `open` is the state that
   unattended runs may implement automatically, and it would leave no record of the approval).
   Mark an item that you dropped in the check before implementation, after approval, because
   there turned out to be no grounds for consolidation, with
   `ledger.py set <ID> --status withdrawn --reason "<the failed point and the grounds>"`. Use
   `declined` only when a human declined it. The cumulative declined count in the trend table is
   read as "a signal to review the exclusions or `restricted`", so mixing in items you dropped
   after your own check would give a false signal
   After implementing, run `ledger.py measure --label after`. For a run that scanned the whole
   repository, run `ledger.py set-scan --mode full --commit <base.sha returned by preflight>`; for
   a run that scanned only the diff, run it the same way with `--mode incremental` (so the next
   nightly run does not repeat an inventory of the same range). A run narrowed to a directory or
   similar scope looked at neither the whole nor the diff and is not recorded
6. **Record the run and commit**: `ledger.py record-run --mode manual --gates <value>
--agents <number of scan agents> --reverted <number of reverted items> --notes "<note>"`.
   `--gates` is `pass` when everything passed, `baseline-same` when there are failures but the
   same as the baseline, and `fail` when new failures remain. The scan range is recorded from
   the `set-scan` in step 5. For a run where you did not run `set-scan`, add
   `--scan-mode scoped` (the scope was narrowed) or `--scan-mode none` (nothing was scanned and
   only the remaining items were implemented) (it is refused without one, so that the "scan"
   column of the trend table can tell these apart from full-scan runs). Put the updates of
   `ledger.json` and `runs.jsonl` into one commit at the end, and attach the
   `ledger.py render trend` table to the completion report. Commit even when no item was
   approved (the added items and the record remain)

Because the ledger line travels with the code, the next reconcile determines adoption by the
`pr-open` line reaching the base branch, regardless of the merge method (merge commit, squash or
local merge). If the work branch is not merged, the record does not reach the base either.

### Setting up unattended runs

The cloud runtime does not have the local skills, so the procedure, criteria and script are
copied into the target repository (`procedure.md` = the body of this document,
`runbook.md` = `nightly.md`, `ledger.py`). Keep the scheduled prompt to a few lines saying
"read the runbook and follow it" without embedding the body. Embedding it would mean recreating
the schedule every time the skill changes.

1. Check with `python3 <this skill's directory>/scripts/nightly_setup.py --repo <target>
--check-only` that it can be deployed (writes nothing)
2. Run the same command without `--check-only` to deploy (to specify gates, use
   `--gates "a,b"`; to refresh the copies, `--update`). Follow the "remaining steps" it prints
3. Check the gates, exclusions and `restricted` in `.maintenance/dedupe/config.json`. They
   decide what may be fixed automatically, so confirm them with the user
4. Commit to a working branch and send it for human review. Do not put it directly into the
   base branch
5. After it lands in the base, register the scheduled run. Use the output of
   `nightly_setup.py --print-prompt` as the prompt verbatim. Registration is a change to an
   external setting, so do it only with the user's explicit permission
6. Read the first run's log and confirm that `preflight` passed (exit code 0 and `mode`)

### Unattended run procedure

The procedure an unattended agent follows is in [nightly.md](nightly.md) (`runbook.md` in the
target repository). It treats "high" and "medium" priority as approved and implements them, and
only keeps "low" in the ledger.
