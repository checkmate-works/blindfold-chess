import { drizzle } from 'drizzle-orm/pg-proxy';
import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import type { Chunk, ChunkEditRequest, PublicChunk, PublicChunkEditRequest } from '@/lib/db';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

/**
 * The public pages hand the chunks and edit requests they read to Client
 * Components, which puts every column read into the page's payload. The text
 * check's columns (a classifier's judgement about a member's chunk or
 * suggestion) are for moderators only, so no read outside the check and the
 * admin queue may select them. This suite runs each read against a driver
 * that records the SQL Drizzle sends and returns no rows.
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

const {
  findChunkBySlug,
  getAllAvailableChunkOptions,
  getChunkBySlug,
  getChunkBySlugWithProfile,
  getChunkOptionsByIds,
  getLinkableChunkOptionsForViewer,
  getLinkedChunkOptionsForPosition,
  getLinkedChunksForPosition,
  listChunks,
  listChunksWithProfile,
} = await import('./queries');
const { getEditRequestById, listEditRequestsForChunk } =
  await import('@/lib/chunk-edit-requests/queries');
const { loadChunksForFeed } =
  await import('@/app/[locale]/(public)/(home)/_lib/feed-queries/load-chunks');

const ID = '11111111-1111-1111-1111-111111111111';

const chunkReads: [string, () => Promise<unknown>][] = [
  ['the catalog page', () => listChunksWithProfile({ limit: 20, offset: 0, viewerId: ID })],
  ['the plain list', () => listChunks({ limit: 20, offset: 0 })],
  ['one chunk', () => getChunkBySlug('greek-gift')],
  ['one chunk with its author', () => getChunkBySlugWithProfile('greek-gift')],
  ['the slug lookup', () => findChunkBySlug('greek-gift')],
  ['the chunks linked to a position', () => getLinkedChunksForPosition(ID)],
  ['the picker options of a position', () => getLinkedChunkOptionsForPosition(ID)],
  ['picker options by id', () => getChunkOptionsByIds([ID])],
  ['every picker option', () => getAllAvailableChunkOptions()],
  ["a viewer's picker options", () => getLinkableChunkOptionsForViewer(ID)],
  ['the home feed', () => loadChunksForFeed([ID], ID)],
];

const editRequestReads: [string, () => Promise<unknown>][] = [
  ["a chunk's edit requests", () => listEditRequestsForChunk(ID)],
  ['one edit request', () => getEditRequestById(ID)],
];

describe('the reads of chunks outside the text check', () => {
  beforeEach(() => {
    statements.length = 0;
  });

  it.each(chunkReads)('%s: selects no text check column', async (_name, read) => {
    await read();

    const sql = statements.join('\n');
    // It did read chunks (as the table selected from, or joined to) ...
    expect(sql).toMatch(/(from|join) "chunks"/);
    // ... and named its columns: nothing of the check's, and no whole row.
    expect(sql).not.toContain('content_check');
  });

  it.each(editRequestReads)(
    "%s: selects the request's text without a text check column",
    async (_name, read) => {
      await read();

      const sql = statements.join('\n');
      expect(sql).toContain('"proposed_title"');
      expect(sql).toContain('"comment"');
      expect(sql).toContain('from "chunk_edit_requests"');
      expect(sql).not.toContain('content_check');
    }
  );

  it("do not accept a whole row, which carries the check's columns, as a public chunk or request", () => {
    expectTypeOf<Chunk>().not.toExtend<PublicChunk>();
    expectTypeOf<
      Omit<Chunk, Extract<keyof Chunk, `contentCheck${string}`>>
    >().toExtend<PublicChunk>();
    expectTypeOf<ChunkEditRequest>().not.toExtend<PublicChunkEditRequest>();
    expectTypeOf<
      Omit<ChunkEditRequest, Extract<keyof ChunkEditRequest, `contentCheck${string}`>>
    >().toExtend<PublicChunkEditRequest>();
  });

  it('hand the pages rows typed as the public shapes', () => {
    expectTypeOf(getChunkBySlug).returns.resolves.toExtend<PublicChunk | null>();
    expectTypeOf(
      getEditRequestById
    ).returns.resolves.toEqualTypeOf<PublicChunkEditRequest | null>();
  });
});
