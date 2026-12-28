import {
  POSITION_DRAFTS_MAX_PER_USER,
  emptyPositionDraftPayload,
} from '@blindfold-chess/features/position-draft';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile as mockUserHasProfile } from '@/lib/__mocks__/auth';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

import {
  createPositionDraftForUser,
  deletePositionDraftForUser,
  getPositionDraftForUser,
  listPositionDraftsForUser,
  savePositionDraftForUser,
} from './store';

const mockSelectLimit = vi.fn();
const mockSelectOrdered = vi.fn();
const mockExecute = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();

vi.mock('@/lib/auth');

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({
      from: () => ({
        where: (where: SQL) => ({
          limit: () => mockSelectLimit(where),
          orderBy: () => mockSelectOrdered(where),
        }),
      }),
    }),
    execute: (query: SQL) => mockExecute(query),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: (where: SQL) => ({ returning: () => mockUpdate({ values, where }) }),
      }),
    }),
    delete: () => ({
      where: (where: SQL) => ({ returning: () => mockDelete(where) }),
    }),
  },
}));

const dialect = new PgDialect();
/** Renders a Drizzle condition or statement, so a test can read the SQL it would send. */
function render(query: SQL) {
  return dialect.sqlToQuery(query);
}

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DRAFT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const UPDATED_AT = new Date('2026-12-13T01:02:03.456Z');

function storedRow(overrides: Record<string, unknown> = {}) {
  return {
    id: DRAFT_ID,
    kind: 'memory',
    revision: 3,
    payloadVersion: 1,
    payload: { ...emptyPositionDraftPayload(), title: 'Stored' },
    updatedAt: UPDATED_AT,
    ...overrides,
  };
}

describe('getPositionDraftForUser', () => {
  it('answers null for an id that is not a UUID without querying', async () => {
    expect(await getPositionDraftForUser(USER_ID, 'not-a-uuid')).toBeNull();
    expect(mockSelectLimit).not.toHaveBeenCalled();
  });

  it('matches on both the id and the owner, so another member’s draft reads as missing', async () => {
    mockSelectLimit.mockResolvedValue([]);
    expect(await getPositionDraftForUser(USER_ID, DRAFT_ID)).toBeNull();

    const { sql, params } = render(mockSelectLimit.mock.calls[0][0]);
    expect(sql).toContain('"position_drafts"."id" = $1');
    expect(sql).toContain('"position_drafts"."user_id" = $2');
    expect(params).toEqual([DRAFT_ID, USER_ID]);
  });

  it('returns the row when the member owns it', async () => {
    mockSelectLimit.mockResolvedValue([storedRow()]);
    expect(await getPositionDraftForUser(USER_ID, DRAFT_ID)).toEqual(storedRow());
  });
});

describe('listPositionDraftsForUser', () => {
  it('summarises every row of the member, keeping unreadable ones in the list', async () => {
    mockSelectOrdered.mockResolvedValue([
      storedRow(),
      storedRow({ id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', payload: { version: 99 } }),
    ]);

    const list = await listPositionDraftsForUser(USER_ID);

    expect(list).toEqual([
      expect.objectContaining({ id: DRAFT_ID, title: 'Stored', readable: true }),
      expect.objectContaining({ readable: false, unreadableReason: 'newerVersion' }),
    ]);
    expect(render(mockSelectOrdered.mock.calls[0][0]).params).toEqual([USER_ID]);
  });
});

describe('createPositionDraftForUser', () => {
  const payload = emptyPositionDraftPayload();

  beforeEach(() => {
    mockExecute.mockResolvedValue([
      { id: DRAFT_ID, revision: 1, updated_at: '2026-12-13 01:02:03.456789+00' },
    ]);
  });

  it('rejects an unknown kind as draftInvalid without touching the database', async () => {
    expect(await createPositionDraftForUser(USER_ID, { kind: 'sequence', payload })).toEqual({
      ok: false,
      error: 'draftInvalid',
    });
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('rejects a malformed payload as draftInvalid', async () => {
    expect(
      await createPositionDraftForUser(USER_ID, { kind: 'memory', payload: { version: 1 } })
    ).toEqual({ ok: false, error: 'draftInvalid' });
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('rejects a payload version newer than this build as draftVersionUnsupported', async () => {
    expect(
      await createPositionDraftForUser(USER_ID, {
        kind: 'memory',
        payload: { ...payload, version: 2 },
      })
    ).toEqual({ ok: false, error: 'draftVersionUnsupported' });
  });

  it('requires a profile, because the draft list is only reachable with one', async () => {
    mockUserHasProfile.mockResolvedValueOnce(false);
    expect(await createPositionDraftForUser(USER_ID, { kind: 'memory', payload })).toEqual({
      ok: false,
      error: 'profileRequired',
    });
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('inserts only while the member is below the cap, in the insert statement itself', async () => {
    await createPositionDraftForUser(USER_ID, { kind: 'puzzle', payload });

    const { sql, params } = render(mockExecute.mock.calls[0][0]);
    expect(sql).toMatch(/INSERT INTO "position_drafts"/);
    expect(sql).toMatch(
      /WHERE \(SELECT count\(\*\) FROM "position_drafts" WHERE user_id = \$\d+::uuid\)\s+< \$\d+/
    );
    expect(params).toEqual([
      null,
      USER_ID,
      'puzzle',
      1,
      JSON.stringify(payload),
      USER_ID,
      POSITION_DRAFTS_MAX_PER_USER,
    ]);
  });

  it('answers draftLimitReached when the cap stopped the insert', async () => {
    mockExecute.mockResolvedValue([]);
    expect(await createPositionDraftForUser(USER_ID, { kind: 'memory', payload })).toEqual({
      ok: false,
      error: 'draftLimitReached',
    });
  });

  it.each(['nope', 7, null])('rejects the id %p as draftInvalid', async (id) => {
    expect(await createPositionDraftForUser(USER_ID, { id, kind: 'memory', payload })).toEqual({
      ok: false,
      error: 'draftInvalid',
    });
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('returns the new row with its revision and update time', async () => {
    expect(await createPositionDraftForUser(USER_ID, { kind: 'memory', payload })).toEqual({
      ok: true,
      draft: {
        id: DRAFT_ID,
        kind: 'memory',
        revision: 1,
        payloadVersion: 1,
        payload,
        updatedAt: new Date('2026-12-13T01:02:03.456Z'),
      },
    });
  });
});

describe('savePositionDraftForUser', () => {
  const payload = { ...emptyPositionDraftPayload(), title: 'Edited' };

  beforeEach(() => {
    mockSelectLimit.mockResolvedValue([storedRow()]);
    mockUpdate.mockResolvedValue([{ revision: 4, updatedAt: UPDATED_AT }]);
  });

  it('answers notFound for an id that is not a UUID without querying', async () => {
    expect(await savePositionDraftForUser(USER_ID, 'nope', { baseRevision: 3, payload })).toEqual({
      ok: false,
      error: 'notFound',
    });
    expect(mockSelectLimit).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, '3', null, undefined])(
    'rejects base revision %p as draftInvalid',
    async (baseRevision) => {
      expect(await savePositionDraftForUser(USER_ID, DRAFT_ID, { baseRevision, payload })).toEqual({
        ok: false,
        error: 'draftInvalid',
      });
      expect(mockUpdate).not.toHaveBeenCalled();
    }
  );

  it('answers notFound for a draft the member does not have', async () => {
    mockSelectLimit.mockResolvedValue([]);
    expect(await savePositionDraftForUser(USER_ID, DRAFT_ID, { baseRevision: 3, payload })).toEqual(
      { ok: false, error: 'notFound' }
    );
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('validates the payload against the stored kind and writes nothing when it fails', async () => {
    expect(
      await savePositionDraftForUser(USER_ID, DRAFT_ID, {
        baseRevision: 3,
        payload: { ...payload, unexpected: true },
      })
    ).toEqual({ ok: false, error: 'draftInvalid' });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('updates only at the base revision and only over a version no newer than the one sent', async () => {
    const result = await savePositionDraftForUser(USER_ID, DRAFT_ID, { baseRevision: 3, payload });

    expect(result).toEqual({ ok: true, revision: 4, updatedAt: UPDATED_AT });
    const { values, where } = mockUpdate.mock.calls[0][0];
    const { sql, params } = render(where);
    expect(sql).toContain('"position_drafts"."id" = $1');
    expect(sql).toContain('"position_drafts"."user_id" = $2');
    expect(sql).toContain('"position_drafts"."revision" = $3');
    expect(sql).toContain('"position_drafts"."payload_version" <= $4');
    expect(params).toEqual([DRAFT_ID, USER_ID, 3, 1]);
    expect(render(values.revision).sql).toBe('"position_drafts"."revision" + 1');
  });

  it('stores the payload under the version it was sent as, not migrated', async () => {
    await savePositionDraftForUser(USER_ID, DRAFT_ID, { baseRevision: 3, payload });

    const { values } = mockUpdate.mock.calls[0][0];
    expect(values.payload).toBe(payload);
    expect(values.payloadVersion).toBe(1);
  });

  it('answers draftConflict with the current row when another save got there first', async () => {
    mockUpdate.mockResolvedValue([]);
    const current = storedRow({ revision: 5 });
    mockSelectLimit.mockResolvedValueOnce([storedRow()]).mockResolvedValueOnce([current]);

    expect(await savePositionDraftForUser(USER_ID, DRAFT_ID, { baseRevision: 3, payload })).toEqual(
      { ok: false, error: 'draftConflict', current }
    );
  });

  it('refuses to overwrite a draft stored under a newer payload version', async () => {
    mockUpdate.mockResolvedValue([]);
    mockSelectLimit
      .mockResolvedValueOnce([storedRow()])
      .mockResolvedValueOnce([storedRow({ payloadVersion: 2 })]);

    expect(await savePositionDraftForUser(USER_ID, DRAFT_ID, { baseRevision: 3, payload })).toEqual(
      { ok: false, error: 'draftNewerVersion' }
    );
  });

  it('answers notFound when the draft was removed while saving', async () => {
    mockUpdate.mockResolvedValue([]);
    mockSelectLimit.mockResolvedValueOnce([storedRow()]).mockResolvedValueOnce([]);

    expect(await savePositionDraftForUser(USER_ID, DRAFT_ID, { baseRevision: 3, payload })).toEqual(
      { ok: false, error: 'notFound' }
    );
  });
});

describe('deletePositionDraftForUser', () => {
  it('answers notFound for an id that is not a UUID without querying', async () => {
    expect(await deletePositionDraftForUser(USER_ID, 'nope')).toEqual({
      ok: false,
      error: 'notFound',
    });
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('deletes only the member’s own draft', async () => {
    mockDelete.mockResolvedValue([{ id: DRAFT_ID }]);
    expect(await deletePositionDraftForUser(USER_ID, DRAFT_ID)).toEqual({ ok: true });
    expect(render(mockDelete.mock.calls[0][0]).params).toEqual([DRAFT_ID, USER_ID]);
  });

  it('deletes nothing for a revision that is none, rather than any revision', async () => {
    for (const revision of [null, 0, 1.5, Number.NaN, '1']) {
      expect(await deletePositionDraftForUser(USER_ID, DRAFT_ID, revision)).toEqual({
        ok: false,
        error: 'notFound',
      });
    }
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('answers notFound when nothing was deleted', async () => {
    mockDelete.mockResolvedValue([]);
    expect(await deletePositionDraftForUser(USER_ID, DRAFT_ID)).toEqual({
      ok: false,
      error: 'notFound',
    });
  });
});
