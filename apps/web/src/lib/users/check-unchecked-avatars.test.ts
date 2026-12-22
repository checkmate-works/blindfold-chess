import * as Sentry from '@sentry/nextjs';
import { type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import sharp from 'sharp';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { expireLeaderboards } from '@/lib/cache-expire';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';
import { AvatarCheckBudgetExhaustedError, checkAvatarImage } from '@/lib/users/avatar-check';

import { UNCHECKED_AVATAR_BATCH_SIZE, checkUncheckedAvatars } from './check-unchecked-avatars';

/**
 * The run against an in-memory `profiles` table. The fake select applies the
 * queue's condition in JS; the fake UPDATE renders the real Drizzle predicate
 * and applies it only when both the id and the URL it binds match the row,
 * which is what lets the replaced-while-judged case be observed rather than
 * asserted on the SQL text.
 */

type ProfileRow = {
  id: string;
  avatarUrl: string | null;
  avatarCheckUrl: string | null;
  avatarCheckVerdict: string | null;
  avatarCheckLabels: string[] | null;
  deletedAt: Date | null;
};

const state: {
  profiles: ProfileRow[];
  selectCalls: number;
  selectWhere: string;
  limit: number | undefined;
  objects: Map<string, StoredObject>;
  downloads: string[];
  removals: number;
} = {
  profiles: [],
  selectCalls: 0,
  selectWhere: '',
  limit: undefined,
  objects: new Map(),
  downloads: [],
  removals: 0,
};

const dialect = new PgDialect();

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const fakeDb = {
    // The verdict and its notification share a transaction; the fake runs
    // the callback against the same in-memory table.
    transaction: <T>(run: (tx: unknown) => Promise<T>): Promise<T> => run(fakeDb),
    select: () => ({
      from: () => ({
        where: (predicate: SQL) => {
          state.selectWhere = dialect.sqlToQuery(predicate).sql;
          return {
            orderBy: () => ({
              limit: (n: number) => {
                state.selectCalls++;
                state.limit = n;
                return Promise.resolve(
                  state.profiles
                    .filter(
                      (p) =>
                        p.avatarUrl !== null &&
                        p.deletedAt === null &&
                        p.avatarCheckUrl !== p.avatarUrl
                    )
                    .slice(0, n)
                    .map((p) => ({ id: p.id, avatarUrl: p.avatarUrl }))
                );
              },
            }),
          };
        },
      }),
    }),
    update: () => ({
      set: (
        values: Pick<ProfileRow, 'avatarCheckUrl' | 'avatarCheckVerdict' | 'avatarCheckLabels'>
      ) => ({
        where: (predicate: SQL) => ({
          returning: () => {
            const { params } = dialect.sqlToQuery(predicate);
            const [id, url] = params;
            const hit = state.profiles.filter((p) => p.id === id && p.avatarUrl === url);
            for (const p of hit) Object.assign(p, values);
            return Promise.resolve(hit.map((p) => ({ id: p.id })));
          },
        }),
      }),
    }),
  };
  return { ...(await actualDbSchema()), db: fakeDb };
});

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    storage: {
      from: () => ({
        download: (path: string) => {
          state.downloads.push(path);
          const data = state.objects.get(path);
          return Promise.resolve(
            data ? { data, error: null } : { data: null, error: { message: 'Object not found' } }
          );
        },
        remove: () => {
          state.removals++;
          return Promise.resolve({ error: null });
        },
      }),
    },
  }),
}));

// Mocked whole: the real check reaches the rate-limit store and the service.
vi.mock('@/lib/users/avatar-check', () => ({
  checkAvatarImage: vi.fn(),
  AvatarCheckBudgetExhaustedError: class AvatarCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@/lib/cache-expire', () => ({ expireLeaderboards: vi.fn() }));
vi.mock('@/lib/sentry/capture-error', () => ({ captureError: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }));

const check = vi.mocked(checkAvatarImage);

/**
 * What `download` resolves with, reduced to the one method read. jsdom's own
 * `Blob` (the suite's environment) does not hand sharp the bytes the Node
 * `Blob` a server receives does.
 */
type StoredObject = { arrayBuffer: () => Promise<ArrayBuffer> };

let webp: StoredObject;

function addAvatar(id: string, overrides: Partial<ProfileRow> = {}, stored = true): ProfileRow {
  const row: ProfileRow = {
    id,
    avatarUrl: `https://storage.test/avatars/${id}/avatar.webp?t=1`,
    avatarCheckUrl: null,
    avatarCheckVerdict: null,
    avatarCheckLabels: null,
    deletedAt: null,
    ...overrides,
  };
  state.profiles.push(row);
  if (stored) state.objects.set(`${id}/avatar.webp`, webp);
  return row;
}

describe('checkUncheckedAvatars', () => {
  beforeEach(async () => {
    state.profiles = [];
    state.selectCalls = 0;
    state.selectWhere = '';
    state.limit = undefined;
    state.objects = new Map();
    state.downloads = [];
    state.removals = 0;
    check.mockReset();
    vi.mocked(expireLeaderboards).mockReset();
    vi.mocked(captureError).mockReset();
    vi.mocked(Sentry.captureMessage).mockReset();
    if (!webp) {
      const bytes = await sharp({
        create: { width: 8, height: 8, channels: 4, background: '#808080' },
      })
        .webp()
        .toBuffer();
      webp = { arrayBuffer: () => Promise.resolve(new Uint8Array(bytes).buffer) };
    }
  });

  it('ends after the one query when no avatar is unchecked', async () => {
    addAvatar('checked', {
      avatarCheckUrl: 'https://storage.test/avatars/checked/avatar.webp?t=1',
      avatarCheckVerdict: 'passed',
    });

    expect(await checkUncheckedAvatars()).toEqual({ checked: 0, passed: 0, flagged: 0, failed: 0 });
    expect(state.selectCalls).toBe(1);
    expect(state.downloads).toEqual([]);
    expect(check).not.toHaveBeenCalled();
  });

  it('records passed against the URL that was judged, sending the stored image as JPEG on the cron budget', async () => {
    const row = addAvatar('u1');
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedAvatars()).toEqual({ checked: 1, passed: 1, flagged: 0, failed: 0 });
    expect(row).toMatchObject({ avatarCheckUrl: row.avatarUrl, avatarCheckVerdict: 'passed' });
    expect(state.downloads).toEqual(['u1/avatar.webp']);
    const [jpeg, budget] = check.mock.calls[0]!;
    expect(budget).toBe('cron');
    expect((await sharp(jpeg).metadata()).format).toBe('jpeg');
    expect(expireLeaderboards).toHaveBeenCalledTimes(1);
    expect(notifyAdmins).not.toHaveBeenCalled();
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('records flagged without deleting the avatar, and warns in Sentry with counts only', async () => {
    const row = addAvatar('u1');
    const url = row.avatarUrl;
    check.mockResolvedValue({ verdict: 'flagged', labels: ['Explicit'] });

    expect(await checkUncheckedAvatars()).toEqual({ checked: 1, passed: 0, flagged: 1, failed: 0 });
    expect(row).toMatchObject({
      avatarUrl: url,
      avatarCheckUrl: url,
      avatarCheckVerdict: 'flagged',
      avatarCheckLabels: ['Explicit'],
    });
    expect(state.removals).toBe(0);
    expect(expireLeaderboards).not.toHaveBeenCalled();
    // One notification for the admin inbox, naming the kind and no member.
    expect(notifyAdmins).toHaveBeenCalledTimes(1);
    expect(notifyAdmins.mock.calls[0]![1]).toEqual({ kind: 'avatar_flagged' });
    expect(Sentry.captureMessage).toHaveBeenCalledWith('avatar-check-flagged', {
      level: 'warning',
      extra: { flagged: 1, checked: 1 },
    });
    expect(JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls)).not.toMatch(
      /u1|storage\.test|Explicit/
    );
  });

  it('does not write the verdict when the avatar was replaced while it was being judged', async () => {
    const row = addAvatar('u1');
    check.mockImplementation(async () => {
      row.avatarUrl = 'https://storage.test/avatars/u1/avatar.webp?t=2';
      return { verdict: 'passed' };
    });

    const report = await checkUncheckedAvatars();

    expect(report).toMatchObject({ passed: 0, flagged: 0, failed: 0 });
    expect(row).toMatchObject({ avatarCheckUrl: null, avatarCheckVerdict: null });
  });

  it('re-checks an avatar flagged under an earlier URL, and clears its labels when the new one passes', async () => {
    const row = addAvatar('u1', {
      avatarCheckUrl: 'https://storage.test/avatars/u1/avatar.webp?t=0',
      avatarCheckVerdict: 'flagged',
      avatarCheckLabels: ['Explicit'],
    });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkUncheckedAvatars();

    expect(row).toMatchObject({
      avatarCheckUrl: row.avatarUrl,
      avatarCheckVerdict: 'passed',
      avatarCheckLabels: null,
    });
  });

  it('stops without writing anything when production is missing the check configuration (unconfigured)', async () => {
    const rows = [addAvatar('u1'), addAvatar('u2')];
    check.mockResolvedValue({ verdict: 'unconfigured' });

    expect(await checkUncheckedAvatars()).toEqual({ checked: 0, passed: 0, flagged: 0, failed: 0 });
    expect(check).toHaveBeenCalledTimes(1);
    for (const row of rows)
      expect(row).toMatchObject({ avatarCheckUrl: null, avatarCheckVerdict: null });
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('judges an avatar stored under its original extension, reading the object its URL names', async () => {
    const row = addAvatar(
      'legacy',
      { avatarUrl: 'https://storage.test/avatars/legacy/avatar.png?t=1' },
      false
    );
    state.objects.set('legacy/avatar.png', webp);
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedAvatars()).toEqual({ checked: 1, passed: 1, flagged: 0, failed: 0 });
    expect(state.downloads).toEqual(['legacy/avatar.png']);
    expect(row).toMatchObject({ avatarCheckUrl: row.avatarUrl, avatarCheckVerdict: 'passed' });
  });

  it("counts a row whose URL names another member's folder as failed without reading it", async () => {
    addAvatar('u1', { avatarUrl: 'https://storage.test/avatars/u2/avatar.webp?t=1' });
    state.objects.set('u2/avatar.webp', webp);

    expect(await checkUncheckedAvatars()).toEqual({ checked: 1, passed: 0, flagged: 0, failed: 1 });
    expect(state.downloads).toEqual([]);
    expect(check).not.toHaveBeenCalled();
  });

  it('counts a row whose object is missing from Storage as failed and goes on to the next', async () => {
    const missing = addAvatar('missing', {}, false);
    const next = addAvatar('next');
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedAvatars()).toEqual({ checked: 2, passed: 1, flagged: 0, failed: 1 });
    expect(missing.avatarCheckVerdict).toBeNull();
    expect(next.avatarCheckVerdict).toBe('passed');
    expect(Sentry.captureMessage).toHaveBeenCalledWith('avatar-check-cron-failed', {
      level: 'warning',
      extra: { failed: 1, checked: 2 },
    });
  });

  it('counts a check that throws as failed, reports the error once, and goes on to the next row', async () => {
    addAvatar('u1');
    addAvatar('u2');
    const last = addAvatar('u3');
    check
      .mockRejectedValueOnce(new Error('timeout'))
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ verdict: 'passed' });

    expect(await checkUncheckedAvatars()).toEqual({ checked: 3, passed: 1, flagged: 0, failed: 2 });
    expect(last.avatarCheckVerdict).toBe('passed');
    expect(captureError).toHaveBeenCalledTimes(1);
  });

  it('stops the run, counting nothing as failed, when the daily budget is spent', async () => {
    addAvatar('u1');
    const second = addAvatar('u2');
    addAvatar('u3');
    check
      .mockResolvedValueOnce({ verdict: 'passed' })
      .mockRejectedValueOnce(new AvatarCheckBudgetExhaustedError());

    expect(await checkUncheckedAvatars()).toEqual({ checked: 1, passed: 1, flagged: 0, failed: 0 });
    expect(check).toHaveBeenCalledTimes(2);
    expect(second.avatarCheckVerdict).toBeNull();
    expect(captureError).not.toHaveBeenCalled();
  });

  it('queues avatars of live accounts whose verdict is not for the current URL', async () => {
    await checkUncheckedAvatars();

    expect(state.selectWhere).toContain('"profiles"."avatar_url" is not null');
    expect(state.selectWhere).toContain('"profiles"."deleted_at" is null');
    expect(state.selectWhere).toContain(
      '"profiles"."avatar_check_url" IS DISTINCT FROM "profiles"."avatar_url"'
    );
  });

  it(`takes at most ${UNCHECKED_AVATAR_BATCH_SIZE} rows per run`, async () => {
    for (let i = 0; i < UNCHECKED_AVATAR_BATCH_SIZE + 5; i++) addAvatar(`u${i}`);
    check.mockResolvedValue({ verdict: 'passed' });

    const report = await checkUncheckedAvatars();

    expect(state.limit).toBe(UNCHECKED_AVATAR_BATCH_SIZE);
    expect(report.checked).toBe(UNCHECKED_AVATAR_BATCH_SIZE);
  });
});
