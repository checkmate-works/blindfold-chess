/**
 * Layer 1 of the migration ordering checks: invariants decided by the files
 * in `apps/web/drizzle/` alone (I1–I4). `schema-snapshot-drift.test.ts` holds
 * I5. Why the order matters and what the other layers compare against is in
 * the module TSDoc of `./order.ts`.
 *
 * Checks rejected here: a tag's 14-digit timestamp need not equal its `when`.
 * Five hand-written migrations already differ, and the migrator reads only
 * `when`.
 */
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';

import { readJournal } from './journal';
import { entriesBelowRunningMax, regenerateSteps } from './order';

const DRIZZLE_DIR = join(__dirname, '..', '..', '..', '..', 'drizzle');
const META_DIR = join(DRIZZLE_DIR, 'meta');

/** `prevId` of the first snapshot in a chain. */
const ROOT_SNAPSHOT_ID = '00000000-0000-0000-0000-000000000000';

/**
 * Journal entries allowed to have a `when` at or below an earlier entry's.
 *
 * Migration idx 4, `20260319194412_restructure_scoring_into_challenge_tables`,
 * carries a hand-written `when` of 1774000000000, about 14 hours after the
 * time in its file name. The two entries after it were generated with real
 * timestamps below that value. Production applied the three in `when` order
 * (idx 5, 6, then 4) and has a `__drizzle_migrations` row for each (checked
 * 2026-12-20), so nothing was skipped and the history stays as it is:
 * regenerating applied migrations would make production run them again.
 *
 * Exceptions are listed by tag rather than by a range or a time threshold
 * because the set is closed: these were applied before the checks existed
 * and no new entry may join them. Never add a tag here to make a failure go
 * away — a new entry below the running maximum is exactly the migration
 * production would skip; regenerate it instead. The I3 test also fails when
 * a listed tag is no longer an exception, so the list cannot outlive the
 * journal it describes. The build-time check (`scripts/migrate.ts`) needs no
 * exception: it compares sets of `when`, and every one of these has a row.
 */
const APPLIED_BEFORE_ORDER_CHECKS = new Set([
  '20260319230015_add_social_links_to_profiles',
  '20260320005916_add_root_post_id_to_topic_posts',
]);

const entries = readJournal(DRIZZLE_DIR);
const journalTags = entries.map((entry) => entry.tag);

const sqlStems = readdirSync(DRIZZLE_DIR)
  .filter((name) => name.endsWith('.sql'))
  .map((name) => name.slice(0, -'.sql'.length));

const SNAPSHOT_SUFFIX = '_snapshot.json';
const snapshotStamps = readdirSync(META_DIR)
  .filter((name) => name.endsWith(SNAPSHOT_SUFFIX))
  .map((name) => name.slice(0, -SNAPSHOT_SUFFIX.length));

const stampOf = (tag: string) => tag.slice(0, 14);

function failure(summary: string, offenders: string[], fixTags: string[] = offenders): string {
  return [
    summary,
    ...offenders.map((offender) => `  - ${offender}`),
    regenerateSteps(fixTags),
  ].join('\n');
}

function duplicates(values: string[]): string[] {
  const seen = new Set<string>();
  return [...new Set(values.filter((value) => seen.size === seen.add(value).size))];
}

describe('migration journal invariants', () => {
  it('I1: journal tags, drizzle/*.sql files and meta/*_snapshot.json files name the same migrations, once each', () => {
    const duplicateTags = duplicates(journalTags);
    expect(
      duplicateTags,
      failure('Tags listed more than once in the journal:', duplicateTags)
    ).toEqual([]);

    const duplicateStamps = duplicates(journalTags.map(stampOf));
    expect(
      duplicateStamps,
      failure(
        'Tags sharing a 14-digit timestamp, which share one snapshot file:',
        duplicateStamps,
        journalTags.filter((tag) => duplicateStamps.includes(stampOf(tag)))
      )
    ).toEqual([]);

    const journalSet = new Set(journalTags);
    const sqlSet = new Set(sqlStems);
    const missingSql = journalTags.filter((tag) => !sqlSet.has(tag));
    expect(missingSql, failure('Journal entries without drizzle/<tag>.sql:', missingSql)).toEqual(
      []
    );
    const unlistedSql = sqlStems.filter((stem) => !journalSet.has(stem));
    expect(
      unlistedSql,
      failure(
        'drizzle/*.sql files the journal does not list (the migrator never runs them):',
        unlistedSql
      )
    ).toEqual([]);

    const journalStamps = new Set(journalTags.map(stampOf));
    const snapshotSet = new Set(snapshotStamps);
    const missingSnapshot = journalTags.filter((tag) => !snapshotSet.has(stampOf(tag)));
    expect(
      missingSnapshot,
      failure(
        'Journal entries without drizzle/meta/<first 14 digits>_snapshot.json:',
        missingSnapshot
      )
    ).toEqual([]);
    const unlistedSnapshot = snapshotStamps.filter((stamp) => !journalStamps.has(stamp));
    expect(
      unlistedSnapshot,
      failure(
        'Snapshot files no journal entry belongs to:',
        unlistedSnapshot.map((stamp) => `meta/${stamp}${SNAPSHOT_SUFFIX}`),
        []
      )
    ).toEqual([]);
  });

  it('I2: idx runs 0, 1, 2, … in journal order', () => {
    const misnumbered = entries.filter((entry, position) => entry.idx !== position);
    expect(
      misnumbered.map((entry) => `${entry.tag} (idx ${entry.idx})`),
      failure(
        'Journal entries whose idx is not their position:',
        misnumbered.map((entry) => `${entry.tag} has idx ${entry.idx}`),
        misnumbered.map((entry) => entry.tag)
      )
    ).toEqual([]);
  });

  it('I3: no entry has a when at or below an earlier entry, apart from the listed migrations applied before this check', () => {
    const below = entriesBelowRunningMax(entries).map((entry) => entry.tag);
    const unexpected = below.filter((tag) => !APPLIED_BEFORE_ORDER_CHECKS.has(tag));
    expect(
      unexpected,
      failure(
        'These migrations have a "when" at or below an earlier entry. A database that already ran the earlier one skips them without an error:',
        unexpected
      )
    ).toEqual([]);

    const unneeded = [...APPLIED_BEFORE_ORDER_CHECKS].filter((tag) => !below.includes(tag));
    expect(
      unneeded,
      [
        'Unneeded exceptions in APPLIED_BEFORE_ORDER_CHECKS: these tags are no longer below an earlier entry (or no longer exist). Remove them from the list:',
        ...unneeded.map((tag) => `  - ${tag}`),
      ].join('\n')
    ).toEqual([]);
  });

  it("I4: each snapshot's prevId is the previous snapshot's id, in journal order, and ids are unique", () => {
    const snapshots = entries.map((entry) => {
      const snapshot = JSON.parse(
        readFileSync(join(META_DIR, `${stampOf(entry.tag)}${SNAPSHOT_SUFFIX}`), 'utf-8')
      ) as { id: string; prevId: string };
      return { tag: entry.tag, id: snapshot.id, prevId: snapshot.prevId };
    });

    const duplicateIds = duplicates(snapshots.map((snapshot) => snapshot.id));
    const sharingId = snapshots.filter((snapshot) => duplicateIds.includes(snapshot.id));
    expect(
      sharingId.map((snapshot) => snapshot.tag),
      failure(
        'Snapshots sharing an id:',
        sharingId.map((snapshot) => `${snapshot.tag} (id ${snapshot.id})`),
        sharingId.map((snapshot) => snapshot.tag)
      )
    ).toEqual([]);

    const broken = snapshots.filter(
      (snapshot, position) =>
        snapshot.prevId !== (position === 0 ? ROOT_SNAPSHOT_ID : snapshots[position - 1].id)
    );
    expect(
      broken.map((snapshot) => snapshot.tag),
      failure(
        "Snapshots whose prevId is not the id of the previous entry's snapshot. Two migrations generated from the same parent were both kept, and the next drizzle-kit generate fails on the fork:",
        broken.map((snapshot) => `${snapshot.tag} (prevId ${snapshot.prevId})`),
        broken.map((snapshot) => snapshot.tag)
      )
    ).toEqual([]);
  });
});
