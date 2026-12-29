import { type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

import type { ReportSnapshot } from './types';

/**
 * Rows the mocked database answers with, per table. A table with no entry
 * answers `[]` — the "missing or deleted" case, since every reader filters
 * `deleted_at IS NULL` in the query.
 */
const rowsByTable = new Map<unknown, unknown[]>();

/** The last `where` condition each table was read with, to check filters the mock does not apply. */
const whereByTable = new Map<unknown, SQL>();

function answer(table: unknown) {
  const rows = rowsByTable.get(table) ?? [];
  return {
    limit: async () => rows,
    orderBy: async () => rows,
  };
}

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({
      from: (table: unknown) => ({
        where: (condition: SQL) => {
          whereByTable.set(table, condition);
          return answer(table);
        },
      }),
    }),
  },
}));

vi.mock('@/lib/db/games-read', () => ({ getPublicGameAuthorId: vi.fn() }));
vi.mock('@/lib/repertoires/queries', () => ({ getRepertoireVisibleTo: vi.fn() }));
vi.mock('@/lib/chunks/queries', () => ({ getChunkBySlug: vi.fn() }));
vi.mock('@/lib/positions/queries', () => ({ getPositionById: vi.fn() }));
vi.mock('@/lib/db/announcement-comments', () => ({ isAnnouncementThreadVisibleTo: vi.fn() }));

const schema = await import('@/lib/db');
const { getPublicGameAuthorId } = await import('@/lib/db/games-read');
const { getRepertoireVisibleTo } = await import('@/lib/repertoires/queries');
const { getChunkBySlug } = await import('@/lib/chunks/queries');
const { getPositionById } = await import('@/lib/positions/queries');
const { isAnnouncementThreadVisibleTo } = await import('@/lib/db/announcement-comments');
const { hashReportSnapshot, loadReportTarget, loadReportTargetForAdmin } =
  await import('./targets');

const TARGET_ID = '00000000-0000-4000-8000-000000000001';
const AUTHOR_ID = '00000000-0000-4000-8000-0000000000aa';
const VIEWER_ID = '00000000-0000-4000-8000-0000000000bb';
const REPERTOIRE_ID = '00000000-0000-4000-8000-0000000000cc';
const CHUNK_ID = '00000000-0000-4000-8000-0000000000ee';
const GAME_ID = '00000000-0000-4000-8000-0000000000dd';

function seedAuthor(username = 'author') {
  rowsByTable.set(schema.profiles, [{ username }]);
}

beforeEach(() => {
  rowsByTable.clear();
  whereByTable.clear();
  vi.mocked(getPublicGameAuthorId).mockReset().mockResolvedValue(AUTHOR_ID);
  vi.mocked(getRepertoireVisibleTo).mockReset().mockResolvedValue({ userId: AUTHOR_ID });
  vi.mocked(getChunkBySlug)
    .mockReset()
    .mockResolvedValue({} as never);
  vi.mocked(getPositionById)
    .mockReset()
    .mockResolvedValue({} as never);
  vi.mocked(isAnnouncementThreadVisibleTo).mockReset().mockResolvedValue(true);
});

describe('loadReportTarget — topic_post', () => {
  function seedPost(topicType = 'square', topicKey = 'e4') {
    rowsByTable.set(schema.topicPosts, [
      { userId: AUTHOR_ID, topicType, topicKey, content: 'hello' },
    ]);
    seedAuthor();
  }

  it('returns the post with its author, snapshot and attachments', async () => {
    seedPost();
    rowsByTable.set(schema.postImageAttachments, [{ storagePath: 'u/p/img.webp' }]);
    rowsByTable.set(schema.postGamePgnAttachments, [{ pgn: '1. e4 e5' }]);
    rowsByTable.set(schema.postGameEmbedAttachments, [
      { embedProvider: 'chesscom', embedId: '123', sourceUrl: null },
    ]);
    rowsByTable.set(schema.postFenAttachments, [{ fen: '8/8/8/8/8/8/8/8 w - - 0 1' }]);
    rowsByTable.set(schema.postVideoAttachments, [
      { provider: 'youtube', providerVideoId: 'abc', sourceUrl: 'https://youtu.be/abc' },
    ]);

    const target = await loadReportTarget('topic_post', TARGET_ID, VIEWER_ID);

    expect(target).toMatchObject({
      authorId: AUTHOR_ID,
      authorUsername: 'author',
      snapshot: {
        title: null,
        body: 'hello',
        context: { topicType: 'square', topicKey: 'e4' },
        attachments: [
          { kind: 'image', value: 'u/p/img.webp' },
          { kind: 'pgn', value: '1. e4 e5' },
          { kind: 'game_embed', value: 'chesscom:123' },
          { kind: 'fen', value: '8/8/8/8/8/8/8/8 w - - 0 1' },
          { kind: 'video', value: 'https://youtu.be/abc' },
        ],
      },
    });
    expect(target?.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('preserves and hashes the entire PGN attachment', async () => {
    seedPost();
    const row = { pgn: 'x'.repeat(8000) + 'first' };
    rowsByTable.set(schema.postGamePgnAttachments, [row]);
    const first = await loadReportTarget('topic_post', TARGET_ID, VIEWER_ID);
    expect(first?.snapshot.attachments[0]?.value).toBe(row.pgn);
    row.pgn += ' edited';
    const second = await loadReportTarget('topic_post', TARGET_ID, VIEWER_ID);
    expect(second?.contentHash).not.toBe(first?.contentHash);
  });

  it('is null when the post is missing or deleted', async () => {
    await expect(loadReportTarget('topic_post', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
    await expect(loadReportTargetForAdmin('topic_post', TARGET_ID)).resolves.toBeNull();
  });

  it('is null for an id that is not a uuid', async () => {
    seedPost();
    await expect(loadReportTarget('topic_post', 'not-a-uuid', VIEWER_ID)).resolves.toBeNull();
  });

  it('preserves a long body and never copies the author username into the snapshot', async () => {
    rowsByTable.set(schema.topicPosts, [
      { userId: AUTHOR_ID, topicType: 'opening', topicKey: 'B20', content: 'x'.repeat(5000) },
    ]);
    seedAuthor('someone');

    const target = await loadReportTarget('topic_post', TARGET_ID, VIEWER_ID);

    expect(target?.snapshot.body).toHaveLength(5000);
    expect(JSON.stringify(target?.snapshot)).not.toContain('someone');
  });

  it('hides a comment on a repertoire the viewer cannot see, but not from the admin reader', async () => {
    seedPost('repertoire_move', `${REPERTOIRE_ID}_abcdef123456`);
    vi.mocked(getRepertoireVisibleTo).mockResolvedValue(null);

    await expect(loadReportTarget('topic_post', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
    expect(getRepertoireVisibleTo).toHaveBeenCalledWith(REPERTOIRE_ID, VIEWER_ID);
    await expect(loadReportTargetForAdmin('topic_post', TARGET_ID)).resolves.not.toBeNull();
  });

  it('reads the repertoire id of a whole-repertoire thread from the full topic key', async () => {
    seedPost('repertoire', REPERTOIRE_ID);

    await expect(loadReportTarget('topic_post', TARGET_ID, VIEWER_ID)).resolves.not.toBeNull();
    expect(getRepertoireVisibleTo).toHaveBeenCalledWith(REPERTOIRE_ID, VIEWER_ID);
  });

  it('hides a comment whose chunk page no longer exists', async () => {
    seedPost('chunk', 'some-chunk');
    vi.mocked(getChunkBySlug).mockResolvedValue(null);

    await expect(loadReportTarget('topic_post', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
    expect(getChunkBySlug).toHaveBeenCalledWith('some-chunk');
  });

  it('hides a comment whose position page no longer exists', async () => {
    seedPost('position_puzzle', TARGET_ID);
    vi.mocked(getPositionById).mockResolvedValue(null);

    await expect(loadReportTarget('topic_post', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
    expect(getPositionById).toHaveBeenCalledWith({ id: TARGET_ID, type: 'puzzle' });
  });

  it('hides a comment on an announcement the viewer cannot read, but not from the admin reader', async () => {
    seedPost('announcement', 'spring-update');
    vi.mocked(isAnnouncementThreadVisibleTo).mockResolvedValue(false);

    await expect(loadReportTarget('topic_post', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
    expect(isAnnouncementThreadVisibleTo).toHaveBeenCalledWith('spring-update', VIEWER_ID);
    await expect(loadReportTargetForAdmin('topic_post', TARGET_ID)).resolves.not.toBeNull();
  });

  it('treats a topic type it does not know as not visible', async () => {
    seedPost('something_new', 'key');
    await expect(loadReportTarget('topic_post', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
  });
});

describe('loadReportTarget — game_comment', () => {
  beforeEach(() => {
    rowsByTable.set(schema.gameComments, [
      { gameId: GAME_ID, ply: 3, authorId: AUTHOR_ID, body: 'nice move' },
    ]);
    seedAuthor();
  });

  it('returns the comment on a public game', async () => {
    await expect(loadReportTarget('game_comment', TARGET_ID, VIEWER_ID)).resolves.toMatchObject({
      authorId: AUTHOR_ID,
      snapshot: {
        title: null,
        body: 'nice move',
        context: { gameId: GAME_ID, ply: 3 },
        attachments: [],
      },
    });
  });

  it('is null when the game is no longer public, except for the admin reader', async () => {
    vi.mocked(getPublicGameAuthorId).mockResolvedValue(undefined);
    await expect(loadReportTarget('game_comment', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
    await expect(loadReportTargetForAdmin('game_comment', TARGET_ID)).resolves.not.toBeNull();
  });

  it('is visible on a public game without an account behind it', async () => {
    vi.mocked(getPublicGameAuthorId).mockResolvedValue(null);
    await expect(loadReportTarget('game_comment', TARGET_ID, VIEWER_ID)).resolves.not.toBeNull();
  });

  it('is null when the comment is missing or deleted', async () => {
    rowsByTable.delete(schema.gameComments);
    await expect(loadReportTarget('game_comment', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
  });
});

describe('loadReportTarget — user', () => {
  const profileRow = {
    username: 'reported',
    displayName: 'Reported',
    avatarUrl: 'https://example.com/a.png',
    bio: 'bio text',
    flair: null,
    chesscomUsername: 'cc',
    lichessUsername: null,
    xUsername: null,
    instagramUsername: null,
    youtubeHandle: null,
    fideId: '1503014',
    bannedAt: null as Date | null,
  };

  it('returns the profile with the username as the snapshot title', async () => {
    rowsByTable.set(schema.profiles, [profileRow]);

    const target = await loadReportTarget('user', TARGET_ID, VIEWER_ID);

    expect(target).toMatchObject({
      authorId: TARGET_ID,
      authorUsername: 'reported',
      snapshot: {
        title: 'reported',
        body: 'bio text',
        context: {
          displayName: 'Reported',
          avatarUrl: 'https://example.com/a.png',
          chesscomUsername: 'cc',
        },
        attachments: [],
      },
    });
  });

  it('keeps the FIDE ID, which the member writes like the rest', async () => {
    rowsByTable.set(schema.profiles, [profileRow]);

    const target = await loadReportTarget('user', TARGET_ID, VIEWER_ID);

    expect(target?.snapshot.context).toMatchObject({ fideId: '1503014' });
  });

  it('has no FIDE ID key for a profile without one, so that the hash of older reports still matches', async () => {
    rowsByTable.set(schema.profiles, [{ ...profileRow, fideId: null }]);

    const target = await loadReportTarget('user', TARGET_ID, VIEWER_ID);

    expect(target?.snapshot.context).toStrictEqual({
      displayName: 'Reported',
      avatarUrl: 'https://example.com/a.png',
      flair: null,
      chesscomUsername: 'cc',
      lichessUsername: null,
      xUsername: null,
      instagramUsername: null,
      youtubeHandle: null,
    });
  });

  it('returns a canonical author id for an uppercase profile target', async () => {
    rowsByTable.set(schema.profiles, [profileRow]);
    const target = await loadReportTarget('user', AUTHOR_ID.toUpperCase(), VIEWER_ID);
    expect(target?.authorId).toBe(AUTHOR_ID);
  });

  it('is null for a banned member, whose public profile is gone, except for the admin reader', async () => {
    rowsByTable.set(schema.profiles, [{ ...profileRow, bannedAt: new Date() }]);
    await expect(loadReportTarget('user', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
    await expect(loadReportTargetForAdmin('user', TARGET_ID)).resolves.not.toBeNull();
  });

  it('is null when the profile is missing or deleted', async () => {
    await expect(loadReportTarget('user', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
  });
});

describe('loadReportTarget — chunk', () => {
  it('returns a chunk, drafts included', async () => {
    rowsByTable.set(schema.chunks, [
      { userId: AUTHOR_ID, title: 'Greek gift', description: 'Bxh7+', slug: 'greek-gift' },
    ]);
    seedAuthor();

    await expect(loadReportTarget('chunk', TARGET_ID, VIEWER_ID)).resolves.toMatchObject({
      authorId: AUTHOR_ID,
      snapshot: {
        title: 'Greek gift',
        body: 'Bxh7+',
        context: { slug: 'greek-gift' },
        attachments: [],
      },
    });
  });

  it('preserves and hashes changes at the end of a long description', async () => {
    const prefix = 'x'.repeat(4000);
    const row = { userId: AUTHOR_ID, title: 'title', description: prefix + 'first', slug: 'slug' };
    rowsByTable.set(schema.chunks, [row]);
    const first = await loadReportTarget('chunk', TARGET_ID, VIEWER_ID);
    row.description = prefix + 'second';
    const second = await loadReportTarget('chunk', TARGET_ID, VIEWER_ID);
    expect(first?.snapshot.body).toBe(prefix + 'first');
    expect(second?.snapshot.body).toBe(prefix + 'second');
    expect(second?.contentHash).not.toBe(first?.contentHash);
  });

  it('is null when the chunk is missing or deleted', async () => {
    await expect(loadReportTarget('chunk', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
  });

  it('has a null author username when the author account is gone', async () => {
    rowsByTable.set(schema.chunks, [{ userId: null, title: 't', description: null, slug: 's' }]);
    await expect(loadReportTarget('chunk', TARGET_ID, VIEWER_ID)).resolves.toMatchObject({
      authorId: null,
      authorUsername: null,
    });
  });
});

describe('loadReportTarget — position', () => {
  it('returns a memory or puzzle position', async () => {
    rowsByTable.set(schema.positions, [
      { userId: AUTHOR_ID, type: 'puzzle', title: 'Mate in 2', description: 'find it' },
    ]);
    seedAuthor();

    await expect(loadReportTarget('position', TARGET_ID, VIEWER_ID)).resolves.toMatchObject({
      snapshot: { title: 'Mate in 2', body: 'find it', context: {}, attachments: [] },
    });
  });

  it('is null for a position kind with no public page, except for the admin reader', async () => {
    rowsByTable.set(schema.positions, [
      { userId: AUTHOR_ID, type: 'sequence', title: 't', description: null },
    ]);
    await expect(loadReportTarget('position', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
    await expect(loadReportTargetForAdmin('position', TARGET_ID)).resolves.not.toBeNull();
  });

  it('is null when the position is missing or deleted', async () => {
    await expect(loadReportTarget('position', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
  });
});

describe('loadReportTarget — game', () => {
  function seedGame(overrides: Record<string, unknown> = {}) {
    rowsByTable.set(schema.games, [
      {
        authorId: AUTHOR_ID,
        title: 'A rude title',
        description: 'and a description',
        ...overrides,
      },
    ]);
    seedAuthor();
  }

  it('returns a public game with its title and description as the snapshot, and its author', async () => {
    seedGame();

    const target = await loadReportTarget('game', TARGET_ID, VIEWER_ID);

    expect(target).toMatchObject({
      authorId: AUTHOR_ID,
      authorUsername: 'author',
      snapshot: {
        title: 'A rude title',
        body: 'and a description',
        context: {},
        attachments: [],
      },
    });
    expect(target?.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(getPublicGameAuthorId).toHaveBeenCalledWith(TARGET_ID);
  });

  it('changes its hash when the title is edited, so the game can be reported again', async () => {
    seedGame();
    const before = await loadReportTarget('game', TARGET_ID, VIEWER_ID);
    seedGame({ title: 'A new title' });
    const after = await loadReportTarget('game', TARGET_ID, VIEWER_ID);

    expect(after?.contentHash).not.toBe(before?.contentHash);
  });

  it('is null when the game is no longer public, except for the admin reader', async () => {
    seedGame();
    vi.mocked(getPublicGameAuthorId).mockResolvedValue(undefined);

    await expect(loadReportTarget('game', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
    await expect(loadReportTargetForAdmin('game', TARGET_ID)).resolves.not.toBeNull();
  });

  it('has no author to block for a game published without an account', async () => {
    seedGame({ authorId: null, description: null });
    vi.mocked(getPublicGameAuthorId).mockResolvedValue(null);

    await expect(loadReportTarget('game', TARGET_ID, VIEWER_ID)).resolves.toMatchObject({
      authorId: null,
      authorUsername: null,
      snapshot: { title: 'A rude title', body: null },
    });
  });

  it('is null when the game is missing or deleted', async () => {
    await expect(loadReportTarget('game', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
    await expect(loadReportTargetForAdmin('game', TARGET_ID)).resolves.toBeNull();
  });
});

describe('loadReportTarget — article', () => {
  function seedArticle(overrides: Record<string, unknown> = {}) {
    rowsByTable.set(schema.articles, [
      {
        authorId: AUTHOR_ID,
        title: 'A rude title',
        content: 'Plain text of the body',
        slug: 'a-rude-title',
        isPublic: true,
        ...overrides,
      },
    ]);
    seedAuthor();
  }

  it('returns a published member article with its title, body, slug and images, and its author', async () => {
    seedArticle();
    rowsByTable.set(schema.articleImages, [
      { publicUrl: 'https://cdn.example.test/a.png' },
      { publicUrl: 'https://cdn.example.test/b.png' },
    ]);

    const target = await loadReportTarget('article', TARGET_ID, VIEWER_ID);

    expect(target).toMatchObject({
      authorId: AUTHOR_ID,
      authorUsername: 'author',
      snapshot: {
        title: 'A rude title',
        body: 'Plain text of the body',
        context: { slug: 'a-rude-title' },
        attachments: [
          { kind: 'image', value: 'https://cdn.example.test/a.png' },
          { kind: 'image', value: 'https://cdn.example.test/b.png' },
        ],
      },
    });
    expect(target?.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('keeps only the first 5000 characters of a long body in the snapshot', async () => {
    seedArticle({ content: 'x'.repeat(6000) });

    const target = await loadReportTarget('article', TARGET_ID, VIEWER_ID);

    expect(target?.snapshot.body).toBe('x'.repeat(5000));
  });

  it('reads member articles only and treats a removed one as gone, so editorial articles are not reportable', async () => {
    seedArticle();
    await loadReportTarget('article', TARGET_ID, VIEWER_ID);

    const { params } = new PgDialect().sqlToQuery(whereByTable.get(schema.articles)!);
    expect(params).toContain('member');
    expect(params).toContain('removed');
  });

  it('is null when the article is no longer published, except for the admin reader', async () => {
    seedArticle({ isPublic: false });

    await expect(loadReportTarget('article', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
    await expect(loadReportTargetForAdmin('article', TARGET_ID)).resolves.not.toBeNull();
  });

  it('has no author to block once the author deleted their account', async () => {
    seedArticle({ authorId: null });

    await expect(loadReportTarget('article', TARGET_ID, VIEWER_ID)).resolves.toMatchObject({
      authorId: null,
      authorUsername: null,
    });
  });

  it('is null for a missing, editorial or removed article, for the admin reader too', async () => {
    await expect(loadReportTarget('article', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
    await expect(loadReportTargetForAdmin('article', TARGET_ID)).resolves.toBeNull();
  });
});

describe('loadReportTarget — chunk_edit_request', () => {
  function seedRequest() {
    rowsByTable.set(schema.chunkEditRequests, [
      {
        chunkId: CHUNK_ID,
        proposerId: AUTHOR_ID,
        proposedTitle: 'A rude title',
        proposedDescription: 'A rude description',
        comment: 'A rude reason',
      },
    ]);
    rowsByTable.set(schema.chunks, [{ id: CHUNK_ID }]);
    seedAuthor();
  }

  it('returns the request with everything its proposer wrote, and the proposer as its author', async () => {
    seedRequest();

    expect(await loadReportTarget('chunk_edit_request', TARGET_ID, VIEWER_ID)).toMatchObject({
      authorId: AUTHOR_ID,
      authorUsername: 'author',
      snapshot: {
        title: 'A rude title',
        body: 'A rude description',
        context: { comment: 'A rude reason', chunkId: CHUNK_ID },
        attachments: [],
      },
    });
  });

  it('is visible only while its chunk is a live draft, except to the admin reader', async () => {
    seedRequest();
    await loadReportTarget('chunk_edit_request', TARGET_ID, VIEWER_ID);
    const { sql, params } = new PgDialect().sqlToQuery(whereByTable.get(schema.chunks)!);
    expect(sql).toContain('"deleted_at" is null');
    expect(params).toEqual([CHUNK_ID, 'draft']);

    rowsByTable.delete(schema.chunks);
    await expect(loadReportTarget('chunk_edit_request', TARGET_ID, VIEWER_ID)).resolves.toBeNull();
    await expect(loadReportTargetForAdmin('chunk_edit_request', TARGET_ID)).resolves.not.toBeNull();
  });

  it('treats one a moderator removed as gone', async () => {
    seedRequest();
    await loadReportTargetForAdmin('chunk_edit_request', TARGET_ID);

    const { sql, params } = new PgDialect().sqlToQuery(whereByTable.get(schema.chunkEditRequests)!);
    expect(sql).toContain('"status" <> $2');
    expect(params).toEqual([TARGET_ID, 'removed']);
  });
});

describe('hashReportSnapshot', () => {
  const base: ReportSnapshot = {
    title: 'title',
    body: 'body',
    context: { topicType: 'square', topicKey: 'e4' },
    attachments: [{ kind: 'image', value: 'a.webp' }],
  };

  it('is the same for the same content, whatever order the keys were built in', () => {
    const reordered: ReportSnapshot = {
      attachments: [{ value: 'a.webp', kind: 'image' }],
      context: { topicKey: 'e4', topicType: 'square' },
      body: 'body',
      title: 'title',
    };
    expect(hashReportSnapshot(reordered)).toBe(hashReportSnapshot(base));
  });

  it.each<[string, ReportSnapshot]>([
    ['body', { ...base, body: 'edited' }],
    ['title', { ...base, title: 'edited' }],
    ['attachments', { ...base, attachments: [{ kind: 'image', value: 'b.webp' }] }],
    ['attachments removed', { ...base, attachments: [] }],
    ['profile fields', { ...base, context: { ...base.context, displayName: 'new name' } }],
  ])('changes when the %s change', (_label, changed) => {
    expect(hashReportSnapshot(changed)).not.toBe(hashReportSnapshot(base));
  });
});

describe('loadReportTarget — position_edit_request', () => {
  const POSITION_ID = '00000000-0000-4000-8000-0000000000ef';
  const THEME_ID = '00000000-0000-4000-8000-0000000000f1';

  function seedRequest() {
    rowsByTable.set(schema.positionEditRequests, [
      {
        positionId: POSITION_ID,
        proposerId: AUTHOR_ID,
        proposedThemeIds: [THEME_ID],
        proposedChunkIds: [],
        comment: 'A rude reason',
      },
    ]);
    rowsByTable.set(schema.positions, [{ id: POSITION_ID }]);
    seedAuthor();
  }

  it('returns the comment as the body, the proposed tags as context, and the proposer as its author', async () => {
    seedRequest();

    expect(await loadReportTarget('position_edit_request', TARGET_ID, VIEWER_ID)).toMatchObject({
      authorId: AUTHOR_ID,
      authorUsername: 'author',
      snapshot: {
        title: null,
        body: 'A rude reason',
        context: { positionId: POSITION_ID, proposedThemeIds: THEME_ID, proposedChunkIds: '' },
        attachments: [],
      },
    });
  });

  it('is visible only while its problem is a live puzzle or position-memory problem, except to the admin reader', async () => {
    seedRequest();
    await loadReportTarget('position_edit_request', TARGET_ID, VIEWER_ID);
    const { sql, params } = new PgDialect().sqlToQuery(whereByTable.get(schema.positions)!);
    expect(sql).toContain('"deleted_at" is null');
    expect(params).toEqual([POSITION_ID, 'memory', 'puzzle']);

    rowsByTable.delete(schema.positions);
    await expect(
      loadReportTarget('position_edit_request', TARGET_ID, VIEWER_ID)
    ).resolves.toBeNull();
    await expect(
      loadReportTargetForAdmin('position_edit_request', TARGET_ID)
    ).resolves.not.toBeNull();
  });

  it('treats one a moderator removed as gone', async () => {
    seedRequest();
    await loadReportTargetForAdmin('position_edit_request', TARGET_ID);

    const { sql, params } = new PgDialect().sqlToQuery(
      whereByTable.get(schema.positionEditRequests)!
    );
    expect(sql).toContain('"status" <> $2');
    expect(params).toEqual([TARGET_ID, 'removed']);
  });
});
