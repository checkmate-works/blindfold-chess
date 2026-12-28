# Corrections to the run records

Some lines of `runs.jsonl` hold figures that do not match what the run did. The lines stay as they
were written; this file says which figures to read differently, and how that was checked. It covers
the twelve runs from 2026-12-04 to 2026-12-28.

## Why the figures are off

Up to 2026-12-28 a run was identified by its date alone. When two runs happened on one day, the
second line counted everything recorded that day, so it includes the first run's new items and
decisions as well. Runs started with the current `ledger.py` have an ID of their own.

## How they were checked

For each line, the ledger at `baseSha` was compared with the ledger at the commit that first
contained the line. An item is new when its ID is only in the second. Status changes were read the
same way.

## Corrected figures

| Run (line)              | Base        | Recorded in | Figure                   | Written | Correct |
| ----------------------- | ----------- | ----------- | ------------------------ | ------: | ------: |
| 2026-12-22, second (5)  | `30f10b51c` | `525433920` | `items.new`              |      46 |      24 |
|                         |             |             | `items.kept`             |       8 |       4 |
|                         |             |             | `items.needsDecisionNew` |       1 |       0 |
|                         |             |             | `items.implemented`      |      47 |      48 |
|                         |             |             | `items.sitesReduced`     |     180 |     181 |
|                         |             |             | `backlog.needsDecision`  |       4 |       3 |
| 2026-12-26, second (9)  | `a7b85e2e2` | `b40a8d5b3` | `items.new`              |      72 |      26 |
|                         |             |             | `items.kept`             |      15 |       6 |
|                         |             |             | `items.withdrawn`        |       5 |       0 |
| 2026-12-27, second (11) | `0579fc976` | `bdb9419a7` | `items.new`              |      58 |      28 |
|                         |             |             | `items.kept`             |      16 |       8 |

New items over all twelve runs: 410 when the lines are added up, 312 in fact (D-0001 to D-0312).
Over the first eleven: 377 and 279. The difference is 98 in both cases.

Line 5 has a second cause. Its line fits a ledger in which D-0052 was still waiting for a decision,
while the ledger committed with it has D-0052 implemented (2 sites to 1). That one item accounts for
the last three rows of the run. The order is inferred from the figures: both files are in one
commit, so Git does not show the state in between.

`items.kept` also counts decisions that expired and were confirmed again in the same run. Line 8
(9 = 6 new + K-0013, K-0014, K-0017) and line 12 (9 = 8 new + K-0021) are correct in that sense.

Every `totals` figure of the twelve lines matches the ledger it was committed with.

## Site counts to recount

Older adoptions could be recorded with no site left (`sitesAfter` 0). The current rule counts the
shared definition: an existing one before and after, a new one only after. An adoption that switched
to an existing definition therefore keeps its difference, and one that added a definition reduced
one site less than recorded for each.

| Item   | Recorded | What the commit shows                                                                     |
| ------ | -------- | ----------------------------------------------------------------------------------------- |
| D-0122 | 2 to 0   | `4748455aa` adds `removeStorageFolderBestEffort`, so 2 to 1                               |
| D-0193 | 17 to 0  | `6bf81bbc0` adds two shared stubs (`MiniBoard`, the component barrel), so at least 2 left |
| D-0045 | 5 to 0   | `967a6146c` exports `stringField` beside the existing `readJsonObject`                    |
| D-0059 | 3 to 0   | `a1b202dd0` adds `lineMovesPreview`                                                       |
| D-0094 | 11 to 0  | `781ebe26c` adds `numberField` beside the existing `readJsonObject`                       |
| D-0252 | 3 to 0   | `312eb0804` adds `playableLine` around the existing `replayMoves`                         |

The first two overstate the reduction. The other four need a decision on whether the added function
is the shared rule or a separate one. None of the ledger rows has been changed.

## Adoptions that changed behaviour

These were recorded as consolidations and also changed what a user sees or when data is replaced.
They are listed so that a later review looks at the behaviour too; whether the change was right is
not judged here.

- D-0254 (`b535a1db3`): the app's article list now drops an answer that a later read has overtaken.
- D-0257 (`c7a1e4e20`): the app's puzzle solution writes Black's moves with three dots, not with the
  single ellipsis character.
