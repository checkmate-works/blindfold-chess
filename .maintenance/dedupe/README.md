# Duplicate-code maintenance

This directory tracks duplication and decisions using [dedupe-refactor](https://github.com/k0kishima/dedupe-refactor).
Nothing here runs by itself: every change to the ledger is made by a person, or by an agent a person
started, on a work branch that goes through review.

## Files

| File | What it is |
| --- | --- |
| `ledger.json` | This repository's data: candidates, decisions and findings |
| `runs.jsonl` | This repository's data: one line of figures per run |
| `config.json`, `jscpd.json` | This repository's settings: base branch, exclusions, clone detection |
| `ledger.py` | Copy: the script that reads and writes the ledger |
| `procedure.md` | Copy: the procedure and the judgment criteria |
| `README.md`, `LICENSE` | Copy: this guide and the license of the copies |
| `vendor.json` | Where the copies came from (source, version, commit) and their SHA-256 |

Do not edit the copies by hand; the next update overwrites them. Do not edit `ledger.json` or
`runs.jsonl` by hand either; only `ledger.py` writes them.

## Reading the ledger

- `D-0001`: an **item**, a candidate for consolidation with a priority and a resolution approach
  - `open`: not started; nothing implements it until someone approves it
  - `pr-open`: implemented, not yet confirmed to have reached the base branch
  - `needs-decision`: waiting for a maintainer's decision
  - `done`: adopted
  - `declined`: turned down by a maintainer; not proposed again
  - `withdrawn`: dropped because verification found no grounds for consolidating
  - `stale`: the code is gone, or the withdrawal expired because the code changed
- `K-0001`: a **decision not to consolidate**, with its reason (`active`, or `expired` once overturned
  or the code has changed a lot)
- `F-0001`: a **finding** other than duplication, such as a suspected bug

## Contributing

Look for low priority work; high and medium items are the likeliest to be in progress already.
Check open PRs. Prefer a tested change in 1–3 files with an existing helper and no external setup.
If nothing fits, suggest a new rule with two examples. Low priority does not imply easy.

```sh
python3 .maintenance/dedupe/ledger.py list --kind items --status open --priority low --format table
```

- **Send code and tests only.** Leave `.maintenance/dedupe/` to maintainers. Parallel edits
  conflict, and the ledger records what the maintainers decided.
- **In the PR description**, give the item's ID (or say that it is not in the ledger) and the number
  of independent implementations before and after, including the shared definition.
  Name its file and symbol, the reason these places must change together and tests you ran.
  For example, two copies plus an existing helper become 3 → 1. Report recurrences by old ID.
- `list` only reads. Do not run the other `ledger.py` commands; most of them write files.
- The skill is optional. Changes made by hand are just as welcome.
- Before proposing something new, check it against the `declined` items and the `K-` decisions. If you
  disagree with one, open an issue saying why instead of sending a PR.

## For maintainers

After an outside or scheduled PR merges, update the base and cut a new work branch. Run the
following there (`ledger.py` is short for `python3 .maintenance/dedupe/ledger.py`):

```sh
ledger.py preflight
ledger.py set <ID> --status pr-open --outside-pr <number> --commit <SHA> --target "path#symbol" --sites-before <N> --sites-after <M> --reason "<what was approved>"
ledger.py record-run --gates pass --scan-mode none
```

Use the merged SHA on base. Verify counts, diff and checks. Held items require an approval reason.
Use `unverified` for no checks, `baseline-same` for unchanged failures, `fail` for new ones. Add missing items first
(use `--recurrence-of` for a verified recurrence). Commit `ledger.json` and `runs.jsonl` and
merge the branch; the next `preflight` turns the item into `done`. If you turn down the idea itself, not
just that PR, record it with `ledger.py set <ID> --status declined --reason "<why>"` instead.
For a rejected implementation leave the idea open. If an item became `done` but its code did not
land, put it back with `ledger.py set <ID> --status open --reason "<what happened>"`.
See the [procedure and judgment criteria](procedure.md).

## License

The MIT License in `LICENSE` covers only the files listed under `files` in `vendor.json`. The ledger,
the run records and the settings belong to this repository and are under its own license.
