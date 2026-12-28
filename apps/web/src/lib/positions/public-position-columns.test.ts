import { drizzle } from 'drizzle-orm/pg-proxy';
import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import type { Position, PublicPosition } from '@/lib/db';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

/**
 * The pages hand the positions they read to Client Components, which puts
 * every column read into the page's payload. The text check's columns (a
 * classifier's judgement about a member's puzzle) are for moderators only, so
 * no read outside the check and the admin queue may select them. This suite
 * runs each read against a driver that records the SQL Drizzle sends and
 * returns no rows.
 */

const statements = vi.hoisted((): string[] => []);

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: drizzle(async (sql) => {
    statements.push(sql);
    return { rows: [] };
  }),
}));
vi.mock('@/lib/moderation/block');
vi.mock('next/cache', () => ({
  unstable_cache: (read: unknown) => read,
}));

const {
  getDailyPuzzle,
  getPositionById,
  getPositionWithProfileById,
  listPositions,
  listPositionsWithProfile,
} = await import('./queries');
const { getLinkedPositionsForChunk } = await import('@/lib/chunks/queries');

const ID = '11111111-1111-1111-1111-111111111111';

const reads: [string, () => Promise<unknown>][] = [
  ['one position', () => getPositionById({ id: ID })],
  ['one position with its author', () => getPositionWithProfileById({ id: ID, type: 'puzzle' })],
  ['the plain list', () => listPositions({ type: 'puzzle', limit: 20, offset: 0 })],
  ['the catalog page', () => listPositionsWithProfile({ type: 'puzzle', limit: 20, offset: 0 })],
  ['the daily puzzle', () => getDailyPuzzle()],
  ['the positions linked to a chunk', () => getLinkedPositionsForChunk(ID)],
];

describe('the reads of positions outside the text check', () => {
  beforeEach(() => {
    statements.length = 0;
  });

  it.each(reads)('%s: selects no text check column', async (_name, read) => {
    await read();

    const sql = statements.join('\n');
    expect(sql).toMatch(/(from|join) "positions"/);
    expect(sql).toContain('"description"');
    expect(sql).not.toContain('content_check');
  });

  it("do not accept a whole row, which carries the check's columns, as a public position", () => {
    expectTypeOf<Position>().not.toExtend<PublicPosition>();
    expectTypeOf(getPositionById).returns.resolves.toExtend<PublicPosition | null>();
  });
});
