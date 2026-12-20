import { describe, expect, it } from 'vitest';

import { type JournalEntry, parseJournal } from './journal';
import {
  compareWithBase,
  describeBaseViolations,
  describeSkipped,
  entriesBelowRunningMax,
  migrationTarget,
  planMigrationRun,
  regenerateSteps,
} from './order';

function journal(...whens: number[]): JournalEntry[] {
  return whens.map((when, idx) => ({ idx, when, tag: `2026010100000${idx}_m${when}` }));
}

const tags = (entries: JournalEntry[]) => entries.map((entry) => entry.tag);
const whens = (entries: JournalEntry[]) => entries.map((entry) => entry.when);

describe('parseJournal', () => {
  it('returns idx, when and tag of each entry in file order', () => {
    const text = JSON.stringify({
      version: '7',
      entries: [
        { idx: 0, version: '7', when: 10, tag: 'a', breakpoints: true },
        { idx: 1, version: '7', when: 20, tag: 'b', breakpoints: true },
      ],
    });
    expect(parseJournal(text)).toEqual([
      { idx: 0, when: 10, tag: 'a' },
      { idx: 1, when: 20, tag: 'b' },
    ]);
  });

  it('rejects a journal without entries', () => {
    expect(() => parseJournal('{}')).toThrow(/entries/);
  });

  it('rejects an entry whose when is missing, naming the entry', () => {
    expect(() => parseJournal(JSON.stringify({ entries: [{ idx: 0, tag: 'a' }] }))).toThrow(
      /#0.*"when"/
    );
  });
});

describe('entriesBelowRunningMax', () => {
  it('finds nothing in an increasing journal', () => {
    expect(entriesBelowRunningMax(journal(10, 20, 30))).toEqual([]);
  });

  it('reports every entry below an earlier jump ahead, not only the adjacent one', () => {
    const entries = journal(10, 50, 20, 30, 60);
    expect(whens(entriesBelowRunningMax(entries))).toEqual([20, 30]);
  });

  it('treats an equal when as out of order', () => {
    expect(whens(entriesBelowRunningMax(journal(10, 10)))).toEqual([10]);
  });
});

describe('planMigrationRun', () => {
  it('runs every entry against an empty database', () => {
    const entries = journal(10, 20);
    expect(planMigrationRun(entries, [])).toEqual({ willRun: entries, skipped: [] });
  });

  it('runs nothing for an empty journal', () => {
    expect(planMigrationRun([], [10])).toEqual({ willRun: [], skipped: [] });
  });

  it('runs nothing when every entry is applied', () => {
    expect(planMigrationRun(journal(10, 20), [10, 20])).toEqual({ willRun: [], skipped: [] });
  });

  it('runs an unapplied entry newer than every applied row', () => {
    const plan = planMigrationRun(journal(10, 20, 30), [10, 20]);
    expect(whens(plan.willRun)).toEqual([30]);
    expect(plan.skipped).toEqual([]);
  });

  it('reports an unapplied entry older than the newest applied row as skipped', () => {
    const plan = planMigrationRun(journal(10, 20, 30), [10, 30]);
    expect(whens(plan.skipped)).toEqual([20]);
    expect(plan.willRun).toEqual([]);
  });

  it('counts a row the journal does not know toward the newest applied value', () => {
    const plan = planMigrationRun(journal(10, 20, 40), [10, 30]);
    expect(whens(plan.skipped)).toEqual([20]);
    expect(whens(plan.willRun)).toEqual([40]);
  });

  it('accepts a journal out of when order once every entry is applied, as production applied it', () => {
    expect(planMigrationRun(journal(10, 40, 20, 30), [10, 20, 30, 40])).toEqual({
      willRun: [],
      skipped: [],
    });
  });
});

describe('compareWithBase', () => {
  it('finds nothing when head only adds newer entries', () => {
    expect(compareWithBase(journal(10, 20), journal(10, 20, 30))).toEqual({
      olderThanBase: [],
      retimed: [],
    });
  });

  it('does not flag entries only base has: the branch is behind main', () => {
    const base = journal(10, 20, 30);
    expect(compareWithBase(base, base.slice(0, 1))).toEqual({ olderThanBase: [], retimed: [] });
  });

  it('flags a new entry not newer than every entry in base, even when head is monotonic', () => {
    const base: JournalEntry[] = [
      { idx: 0, when: 10, tag: 'x' },
      { idx: 1, when: 30, tag: 'b' },
    ];
    const head: JournalEntry[] = [
      { idx: 0, when: 10, tag: 'x' },
      { idx: 1, when: 20, tag: 'a' },
      { idx: 2, when: 30, tag: 'b' },
    ];
    expect(tags(compareWithBase(base, head).olderThanBase)).toEqual(['a']);
  });

  it('flags a tag whose when changed', () => {
    const base: JournalEntry[] = [{ idx: 0, when: 10, tag: 'a' }];
    const head: JournalEntry[] = [{ idx: 0, when: 15, tag: 'a' }];
    expect(compareWithBase(base, head).retimed).toEqual([{ tag: 'a', baseWhen: 10, headWhen: 15 }]);
  });

  it('accepts anything against an empty base', () => {
    expect(compareWithBase([], journal(30, 10))).toEqual({ olderThanBase: [], retimed: [] });
  });
});

describe('describeBaseViolations', () => {
  it('returns null without violations', () => {
    expect(describeBaseViolations({ olderThanBase: [], retimed: [] }, 'origin/main')).toBeNull();
  });

  it('names the late entries and ends with the regenerate steps', () => {
    const late: JournalEntry = { idx: 3, when: 20, tag: '20260101000000_add_x' };
    const message = describeBaseViolations({ olderThanBase: [late], retimed: [] }, 'origin/main');
    expect(message).toContain('20260101000000_add_x');
    expect(message).toContain('origin/main');
    expect(message).toContain(regenerateSteps([late.tag]));
  });

  it('names a retimed tag with both values', () => {
    const message = describeBaseViolations(
      { olderThanBase: [], retimed: [{ tag: 'a', baseWhen: 10, headWhen: 15 }] },
      'origin/main'
    );
    expect(message).toMatch(/a: 10 on origin\/main, 15 here/);
  });
});

describe('regenerateSteps', () => {
  const steps = regenerateSteps(['20260319230015_add_social_links_to_profiles']);

  it('names the three artifacts of the migration and the generate command with its name', () => {
    expect(steps).toContain('apps/web/drizzle/20260319230015_add_social_links_to_profiles.sql');
    expect(steps).toContain('apps/web/drizzle/meta/20260319230015_snapshot.json');
    expect(steps).toContain('_journal.json');
    expect(steps).toContain(
      'npx drizzle-kit generate --config drizzle.config.ts --name=add_social_links_to_profiles'
    );
  });

  it('gives the steps in order: merge main, delete, generate, restore SQL, rebuild local DB, check', () => {
    const positions = [
      'Merge main',
      'Delete the three artifacts',
      'npx drizzle-kit generate',
      'Put the SQL you wrote by hand back',
      'already exists',
      'pnpm check:changed',
    ].map((needle) => steps.indexOf(needle));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('explains why rewriting the timestamp alone is not a fix', () => {
    expect(steps).toMatch(/Rewriting only the "when".*snapshot/);
  });
});

describe('describeSkipped', () => {
  const skipped: JournalEntry[] = [
    { idx: 5, when: 20, tag: '20260101000000_first' },
    { idx: 6, when: 25, tag: '20260102000000_second' },
  ];

  it.each(['production', 'preview', 'local', 'other'] as const)(
    'names every skipped tag for %s',
    (target) => {
      const message = describeSkipped(skipped, 30, target);
      for (const entry of skipped) expect(message).toContain(entry.tag);
      expect(message).toContain('30');
    }
  );

  it.each(['production', 'other'] as const)('tells %s to regenerate', (target) => {
    const message = describeSkipped(skipped, 30, target);
    expect(message).toContain(regenerateSteps(tags(skipped)));
    expect(message).not.toContain('--apply-skipped');
  });

  it('tells preview to start the preview branch database over by reopening the pull request, never to apply out of order', () => {
    const message = describeSkipped(skipped, 30, 'preview');
    expect(message).toContain('apps/web/docs/preview-deployments.md');
    expect(message).toMatch(/preview branch database/);
    expect(message).toContain('close the pull request and reopen it');
    expect(message).not.toContain('--apply-skipped');
  });

  it('tells local to apply the skipped migrations with --apply-skipped', () => {
    const message = describeSkipped(skipped, 30, 'local');
    expect(message).toContain('pnpm db:run-migrate --apply-skipped');
  });
});

describe('migrationTarget', () => {
  const LOCAL_PORTS = [55322, 55329];
  const target = (url: string, vercelEnv?: string) => migrationTarget(url, vercelEnv, LOCAL_PORTS);

  it.each([
    'postgresql://postgres:postgres@127.0.0.1:55322/postgres',
    'postgresql://postgres.pooler-dev:postgres@127.0.0.1:55329/postgres',
    'postgres://u:p@localhost:55322/db',
    'postgres://u:p@[::1]:55322/db',
  ])('is local for a loopback host on a local stack port without VERCEL_ENV: %s', (url) => {
    expect(target(url)).toBe('local');
  });

  it.each(['production', 'preview'] as const)('follows VERCEL_ENV=%s over the host', (env) => {
    expect(target('postgres://u:p@127.0.0.1:55322/db', env)).toBe(env);
  });

  it('is never local under any other VERCEL_ENV, such as the development that vercel env pull writes', () => {
    expect(target('postgres://u:p@127.0.0.1:55322/db', 'development')).toBe('other');
  });

  it.each([
    ['a remote host', 'postgres://u:p@db.example.com:55322/db'],
    [
      'a loopback host on another port, as a tunnel to a remote database',
      'postgres://u:p@127.0.0.1:5432/db',
    ],
    ['a loopback host without a port', 'postgres://u:p@localhost/db'],
    [
      'a host that only starts with a loopback name',
      'postgres://u:p@localhost.example.com:55322/db',
    ],
    ['a loopback name with a trailing dot', 'postgres://u:p@localhost.:55322/db'],
    ['several hosts, the first one loopback', 'postgres://u:p@127.0.0.1,db.example.com:55322/db'],
    ['a string that is not a URL', 'not a url'],
  ])('is other for %s', (_case, url) => {
    expect(target(url)).toBe('other');
  });

  it('is not moved by a host given as a query parameter', () => {
    expect(target('postgres://u:p@db.example.com:55322/db?host=127.0.0.1')).toBe('other');
  });
});
