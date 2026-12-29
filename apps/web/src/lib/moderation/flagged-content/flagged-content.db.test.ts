import {
  getArticleTextCheckStatus,
  getAvatarCheckStatus,
  getBioTextCheckStatus,
  getChunkEditRequestTextCheckStatus,
  getChunkTextCheckStatus,
  getPostTextCheckStatus,
  getProblemRevisionTextCheckStatus,
} from '@/app/admin/content-checks/_lib/queries';
import { drizzle } from 'drizzle-orm/postgres-js';
import { createHash, randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { addTextCheckColumns } from '@/lib/db/__test-support__/text-check-columns';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { markFlaggedContentPassed } from './allow';
import { FLAGGED_CONTENT_KINDS, type FlaggedContentKind } from './kinds';
import { countFlaggedContent, listFlaggedContent } from './queries';

// Runs only through `pnpm --filter web test:db`, against the local Supabase,
// in a schema of its own whose tables copy the real ones (columns, defaults
// and CHECK constraints; `LIKE` copies no foreign key): the queue then holds
// only the rows this file writes, and the shared tables are never touched.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));
// Imported through the check jobs for their constants; never called here.
vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@sentry/nextjs');
vi.mock('@/lib/sentry/capture-error');

const schemaName = `flagged_content_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const WRITTEN_AT = '2030-01-01T00:00:00Z';
const sha256Hex = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

type Verdict = 'passed' | 'flagged';
type Row = {
  id?: string;
  verdict?: Verdict;
  reasons?: string[] | null;
  createdAt?: string;
  authorId?: string;
};

async function insertProfile(
  fields: Row & { avatarUrl?: string; bio?: string; username?: string } = {}
): Promise<string> {
  const id = fields.id ?? randomUUID();
  const verdict = fields.verdict ?? 'flagged';
  const reasons = fields.reasons === undefined ? null : fields.reasons;
  const { avatarUrl = null, bio = null } = fields;
  await client`
    INSERT INTO profiles (id, username, avatar_url, avatar_check_url, avatar_check_verdict,
                          avatar_check_labels, bio, bio_check_hash, bio_check_verdict,
                          bio_check_categories, created_at)
    VALUES (${id}, ${fields.username ?? `u_${id.slice(0, 8)}`},
            ${avatarUrl}, ${avatarUrl}, ${avatarUrl === null ? null : verdict},
            ${avatarUrl === null ? null : reasons},
            ${bio}, ${bio === null ? null : sha256Hex(bio)}, ${bio === null ? null : verdict},
            ${bio === null ? null : reasons}, ${fields.createdAt ?? WRITTEN_AT})
  `;
  return id;
}

async function insertPost(content: string, fields: Row = {}): Promise<string> {
  const id = fields.id ?? randomUUID();
  await client`
    INSERT INTO topic_posts (id, user_id, topic_type, topic_key, content, content_check_hash,
                             content_check_verdict, content_check_categories, created_at, updated_at)
    VALUES (${id}, ${fields.authorId ?? null}, 'position_puzzle', 'flagged-test', ${content},
            ${sha256Hex(content)}, ${fields.verdict ?? 'flagged'}, ${fields.reasons ?? null},
            ${fields.createdAt ?? WRITTEN_AT}, ${WRITTEN_AT})
  `;
  return id;
}

async function insertGame(
  title: string,
  description: string | null,
  fields: Row = {}
): Promise<string> {
  const id = fields.id ?? randomUUID();
  await client`
    INSERT INTO games (id, author_id, title, description, moves, player_color, engine_config,
                       result, engine_kind, engine_elo, move_count, content_check_hash,
                       content_check_verdict, content_check_categories, created_at)
    VALUES (${id}, ${fields.authorId ?? randomUUID()}, ${title}, ${description}, '[]'::jsonb,
            'white', '{}'::jsonb, 'win', 'stockfish', 1500, 0,
            ${sha256Hex(`${title}\n${description ?? ''}`)}, ${fields.verdict ?? 'flagged'},
            ${fields.reasons ?? null}, ${fields.createdAt ?? WRITTEN_AT})
  `;
  return id;
}

async function insertComment(gameId: string, body: string, fields: Row = {}): Promise<string> {
  const id = fields.id ?? randomUUID();
  await client`
    INSERT INTO game_comments (id, game_id, author_id, body, content_check_hash,
                               content_check_verdict, content_check_categories,
                               created_at, updated_at)
    VALUES (${id}, ${gameId}, ${fields.authorId ?? randomUUID()}, ${body}, ${sha256Hex(body)},
            ${fields.verdict ?? 'flagged'}, ${fields.reasons ?? null},
            ${fields.createdAt ?? WRITTEN_AT}, ${WRITTEN_AT})
  `;
  return id;
}

async function insertChunk(
  title: string,
  description: string | null,
  fields: Row & { status?: 'draft' | 'published' } = {}
): Promise<string> {
  const id = fields.id ?? randomUUID();
  await client`
    INSERT INTO chunks (id, user_id, title, slug, description, representative_fen, status,
                        content_check_hash, content_check_verdict, content_check_categories,
                        created_at, updated_at)
    VALUES (${id}, ${fields.authorId ?? randomUUID()}, ${title}, ${`chunk-${id}`}, ${description},
            '8/8/8/8/8/8/8/8 w - - 0 1', ${fields.status ?? 'draft'},
            ${sha256Hex(`${title}\n${description ?? ''}`)}, ${fields.verdict ?? 'flagged'},
            ${fields.reasons ?? null}, ${fields.createdAt ?? WRITTEN_AT}, ${WRITTEN_AT})
  `;
  return id;
}

async function insertEditRequest(
  chunkId: string,
  text: { title: string | null; description: string | null; comment: string | null },
  fields: Row = {}
): Promise<string> {
  const id = fields.id ?? randomUUID();
  const judged = `${text.title ?? ''}\n${text.description ?? ''}\n${text.comment ?? ''}`;
  await client`
    INSERT INTO chunk_edit_requests (id, chunk_id, proposer_id, proposed_title,
                                     proposed_description, comment, content_check_hash,
                                     content_check_verdict, content_check_categories,
                                     created_at, updated_at)
    VALUES (${id}, ${chunkId}, ${fields.authorId ?? randomUUID()}, ${text.title},
            ${text.description}, ${text.comment}, ${sha256Hex(judged)},
            ${fields.verdict ?? 'flagged'}, ${fields.reasons ?? null},
            ${fields.createdAt ?? WRITTEN_AT}, ${WRITTEN_AT})
  `;
  return id;
}

/** A suggestion of tags for the problem `positionId`, with the proposer's `comment`. */
async function insertPositionEditRequest(
  positionId: string,
  comment: string,
  fields: Row = {}
): Promise<string> {
  const id = fields.id ?? randomUUID();
  await client`
    INSERT INTO position_edit_requests (id, position_id, proposer_id, proposed_theme_ids,
                                        proposed_chunk_ids, comment, content_check_hash,
                                        content_check_verdict, content_check_categories,
                                        created_at, updated_at)
    VALUES (${id}, ${positionId}, ${fields.authorId ?? randomUUID()}, ${JSON.stringify([randomUUID()])}::text::jsonb,
            '[]'::jsonb, ${comment}, ${sha256Hex(comment)}, ${fields.verdict ?? 'flagged'},
            ${fields.reasons ?? null}, ${fields.createdAt ?? WRITTEN_AT}, ${WRITTEN_AT})
  `;
  return id;
}

/** A puzzle whose solution's second move carries `note`. */
async function insertPuzzle(
  title: string,
  description: string | null,
  note: string,
  fields: Row = {}
): Promise<string> {
  const id = fields.id ?? randomUUID();
  await client`
    INSERT INTO positions (id, user_id, type, title, description, fen, content_check_hash,
                           content_check_verdict, content_check_categories, created_at, updated_at)
    VALUES (${id}, ${fields.authorId ?? randomUUID()}, 'puzzle', ${title}, ${description},
            '8/8/8/8/8/8/8/8 w - - 0 1', ${sha256Hex(`${title}\n${description ?? ''}\n${note}`)},
            ${fields.verdict ?? 'flagged'}, ${fields.reasons ?? null},
            ${fields.createdAt ?? WRITTEN_AT}, ${WRITTEN_AT})
  `;
  const moves = [
    { san: 'e4', note: null },
    { san: 'e5', note },
  ];
  await client`
    INSERT INTO puzzle_solutions (position_id, solution_moves) VALUES (${id}, ${JSON.stringify(moves)}::jsonb)
  `;
  return id;
}

/** An edit of a problem's title and of the note on its first move. */
const REVISION_CHANGES = {
  title: { from: 'rude title', to: 'fine title' },
  solutionMoves: {
    from: [[{ san: 'e4', note: 'a rude note' }]],
    to: [[{ san: 'e4', note: null }]],
  },
};

/** An edit in the history of the problem `positionId`; the author is the editor. */
async function insertRevision(
  positionId: string,
  changes: unknown,
  fields: Omit<Row, 'verdict'> & { verdict?: Verdict | null } = {}
): Promise<string> {
  const id = fields.id ?? randomUUID();
  await client`
    INSERT INTO position_content_revisions (id, position_id, editor_id, changes,
                                            content_check_verdict, content_check_categories,
                                            created_at)
    VALUES (${id}, ${positionId}, ${fields.authorId ?? randomUUID()},
            ${JSON.stringify(changes)}::text::jsonb,
            ${fields.verdict === undefined ? 'flagged' : fields.verdict},
            ${fields.reasons ?? null}, ${fields.createdAt ?? WRITTEN_AT})
  `;
  return id;
}

async function insertArticle(
  title: string,
  content: string,
  fields: Row & { origin?: 'member' | 'editorial'; status?: string } = {}
): Promise<string> {
  const id = fields.id ?? randomUUID();
  const origin = fields.origin ?? 'member';
  const excerpt = content.slice(0, 160);
  await client`
    INSERT INTO articles (id, slug, title, excerpt, content, content_format, locale, status,
                          published_at, author_id, origin, content_check_hash,
                          content_check_verdict, content_check_categories, created_at, updated_at)
    VALUES (${id}, ${`article-${id}`}, ${title}, ${excerpt}, ${content}, 'tiptap_json', 'en',
            ${fields.status ?? 'published'}, ${WRITTEN_AT},
            ${origin === 'member' ? (fields.authorId ?? randomUUID()) : null}, ${origin},
            ${sha256Hex(`${title}\n${excerpt}\n${content}`)}, ${fields.verdict ?? 'flagged'},
            ${fields.reasons ?? null}, ${fields.createdAt ?? WRITTEN_AT}, ${WRITTEN_AT})
  `;
  return id;
}

const list = (kind: FlaggedContentKind, page = 1, pageSize = 20) =>
  listFlaggedContent({ kind, page, pageSize });

const allow = (kind: FlaggedContentKind, id: string, version: string) =>
  (state.db as ReturnType<typeof drizzle>).transaction((tx) =>
    markFlaggedContentPassed(tx as unknown as Parameters<typeof markFlaggedContentPassed>[0], {
      kind,
      id,
      version,
    })
  );

/** Writes one flagged item of `kind` and returns its id, with its author's. */
const INSERT_FLAGGED: Record<
  FlaggedContentKind,
  (reasons: string[] | null) => Promise<{ id: string; authorId: string }>
> = {
  avatar: async (reasons) => {
    const id = await insertProfile({ avatarUrl: 'https://example.test/a.webp?t=1', reasons });
    return { id, authorId: id };
  },
  bio: async (reasons) => {
    const id = await insertProfile({ bio: 'a rude bio', reasons });
    return { id, authorId: id };
  },
  post: async (reasons) => {
    const authorId = await insertProfile();
    return { id: await insertPost('a rude post', { authorId, reasons }), authorId };
  },
  game: async (reasons) => {
    const authorId = await insertProfile();
    return { id: await insertGame('rude title', 'rude words', { authorId, reasons }), authorId };
  },
  game_comment: async (reasons) => {
    const authorId = await insertProfile();
    const gameId = await insertGame('a game', null, { verdict: 'passed' });
    return { id: await insertComment(gameId, 'a rude comment', { authorId, reasons }), authorId };
  },
  chunk: async (reasons) => {
    const authorId = await insertProfile();
    return { id: await insertChunk('rude name', 'rude words', { authorId, reasons }), authorId };
  },
  chunk_edit_request: async (reasons) => {
    const authorId = await insertProfile();
    const chunkId = await insertChunk('a chunk', null, { verdict: 'passed' });
    const text = { title: 'rude name', description: null, comment: 'a rude reason' };
    return { id: await insertEditRequest(chunkId, text, { authorId, reasons }), authorId };
  },
  problem: async (reasons) => {
    const authorId = await insertProfile();
    const id = await insertPuzzle('rude title', 'rude words', 'a rude note', { authorId, reasons });
    return { id, authorId };
  },
  problem_revision: async (reasons) => {
    const authorId = await insertProfile();
    const problemId = await insertPuzzle('fine title', null, 'a note', {
      authorId,
      verdict: 'passed',
    });
    const id = await insertRevision(problemId, REVISION_CHANGES, { authorId, reasons });
    return { id, authorId };
  },
  position_edit_request: async (reasons) => {
    const authorId = await insertProfile();
    const problemId = await insertPuzzle('a puzzle', null, 'a note', { verdict: 'passed' });
    const id = await insertPositionEditRequest(problemId, 'a rude reason', { authorId, reasons });
    return { id, authorId };
  },
  article: async (reasons) => {
    const authorId = await insertProfile();
    return { id: await insertArticle('rude title', 'rude body', { authorId, reasons }), authorId };
  },
};

const EXPECTED_CONTENT: Record<
  FlaggedContentKind,
  { text: string | null; imageUrl: string | null }
> = {
  avatar: { text: null, imageUrl: 'https://example.test/a.webp?t=1' },
  bio: { text: 'a rude bio', imageUrl: null },
  post: { text: 'a rude post', imageUrl: null },
  game: { text: 'rude title\nrude words', imageUrl: null },
  game_comment: { text: 'a rude comment', imageUrl: null },
  chunk: { text: 'rude name\nrude words', imageUrl: null },
  chunk_edit_request: {
    text: 'Proposed title: rude name\nComment: a rude reason',
    imageUrl: null,
  },
  problem: { text: 'rude title\nrude words\na rude note', imageUrl: null },
  problem_revision: { text: 'rude title\nfine title\na rude note', imageUrl: null },
  position_edit_request: { text: 'a rude reason', imageUrl: null },
  article: { text: 'rude title\nrude body', imageUrl: null },
};

/**
 * The kinds whose content its author can change under a verdict. An edit in a
 * problem's history is written once: its verdict is bound to the row, and
 * only removing it or allowing it takes it off the queue.
 */
type EditableKind = Exclude<FlaggedContentKind, 'problem_revision'>;
const EDITABLE_KINDS = FLAGGED_CONTENT_KINDS.filter(
  (kind): kind is EditableKind => kind !== 'problem_revision'
);

const EXPECTED_VERSION: Record<EditableKind, string> = {
  avatar: 'https://example.test/a.webp?t=1',
  bio: sha256Hex('a rude bio'),
  post: sha256Hex('a rude post'),
  game: sha256Hex('rude title\nrude words'),
  game_comment: sha256Hex('a rude comment'),
  chunk: sha256Hex('rude name\nrude words'),
  chunk_edit_request: sha256Hex('rude name\n\na rude reason'),
  problem: sha256Hex('rude title\nrude words\na rude note'),
  position_edit_request: sha256Hex('a rude reason'),
  article: sha256Hex('rude title\nrude body\nrude body'),
};

const expectedVersion = (kind: FlaggedContentKind, id: string): string =>
  kind === 'problem_revision' ? id : EXPECTED_VERSION[kind];

/** Changes the content of the row, as a member's edit does: the verdict columns stay. */
const EDIT: Record<EditableKind, (id: string) => Promise<unknown>> = {
  avatar: (id) =>
    client`UPDATE profiles SET avatar_url = 'https://example.test/a.webp?t=2' WHERE id = ${id}`,
  bio: (id) => client`UPDATE profiles SET bio = 'a new bio' WHERE id = ${id}`,
  post: (id) => client`UPDATE topic_posts SET content = 'a new post' WHERE id = ${id}`,
  game: (id) => client`UPDATE games SET description = 'new words' WHERE id = ${id}`,
  game_comment: (id) => client`UPDATE game_comments SET body = 'a new comment' WHERE id = ${id}`,
  chunk: (id) => client`UPDATE chunks SET title = 'a new name' WHERE id = ${id}`,
  chunk_edit_request: (id) =>
    client`UPDATE chunk_edit_requests SET comment = 'a new reason' WHERE id = ${id}`,
  problem: (id) =>
    client`UPDATE puzzle_solutions SET solution_moves = '[]'::jsonb WHERE position_id = ${id}`,
  position_edit_request: (id) =>
    client`UPDATE position_edit_requests SET comment = 'a new reason' WHERE id = ${id}`,
  article: (id) => client`UPDATE articles SET content = 'a new body' WHERE id = ${id}`,
};

const softDelete = (table: string) => (id: string) =>
  client`UPDATE ${client(table)} SET deleted_at = now() WHERE id = ${id}`;

/**
 * Takes the row out of what its check covers, as removing it does. An edit
 * request for a chunk is never deleted: it stops being shown when its chunk is
 * published. One for a problem is taken off every list by its status.
 * A member article is taken down by its status, and an edit in a problem's
 * history is deleted.
 */
const REMOVE: Record<FlaggedContentKind, (id: string) => Promise<unknown>> = {
  avatar: softDelete('profiles'),
  bio: softDelete('profiles'),
  post: softDelete('topic_posts'),
  game: softDelete('games'),
  game_comment: softDelete('game_comments'),
  chunk: softDelete('chunks'),
  chunk_edit_request: (id) => client`
    UPDATE chunks SET status = 'published'
    WHERE id = (SELECT chunk_id FROM chunk_edit_requests WHERE id = ${id})
  `,
  problem: softDelete('positions'),
  problem_revision: (id) => client`DELETE FROM position_content_revisions WHERE id = ${id}`,
  position_edit_request: (id) =>
    client`UPDATE position_edit_requests SET status = 'removed' WHERE id = ${id}`,
  article: (id) => client`UPDATE articles SET status = 'removed' WHERE id = ${id}`,
};

const TABLES: Record<EditableKind, string> = {
  avatar: 'profiles',
  bio: 'profiles',
  post: 'topic_posts',
  game: 'games',
  game_comment: 'game_comments',
  chunk: 'chunks',
  chunk_edit_request: 'chunk_edit_requests',
  problem: 'positions',
  position_edit_request: 'position_edit_requests',
  article: 'articles',
};

describe('flagged content in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    for (const table of [
      'profiles',
      'topic_posts',
      'games',
      'game_comments',
      'chunks',
      'chunk_edit_requests',
      'positions',
      'puzzle_solutions',
      'position_content_revisions',
      'position_edit_requests',
      'articles',
      'text_check_usage',
      'rate_limit_events',
    ]) {
      await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING ALL)`;
    }
    await addTextCheckColumns(client, [
      'positions',
      'position_content_revisions',
      'position_edit_requests',
    ]);
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE profiles, topic_posts, games, game_comments, chunks, chunk_edit_requests, positions, puzzle_solutions, position_content_revisions, position_edit_requests, articles`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  describe.each(FLAGGED_CONTENT_KINDS)('%s', (kind) => {
    it('lists a flagged item with its author, content, reasons and what the verdict is bound to', async () => {
      const { id, authorId } = await INSERT_FLAGGED[kind](['ONE', 'TWO']);

      expect(await list(kind)).toEqual({
        rows: [
          {
            kind,
            id,
            authorId,
            authorUsername: `u_${authorId.slice(0, 8)}`,
            authorBanned: false,
            ...EXPECTED_CONTENT[kind],
            reasons: ['ONE', 'TWO'],
            version: expectedVersion(kind, id),
            createdAt: new Date(WRITTEN_AT),
          },
        ],
        totalCount: 1,
      });
      expect((await countFlaggedContent())[kind]).toBe(1);
    });

    it('reports no reasons for a verdict older than the storing of reasons', async () => {
      await INSERT_FLAGGED[kind](null);
      expect((await list(kind)).rows.map((row) => row.reasons)).toEqual([null]);
    });

    it('drops an item once it is removed or judged passed', async () => {
      const { id: removed } = await INSERT_FLAGGED[kind](['ONE']);
      await REMOVE[kind](removed);
      const { id: passed, authorId } = await INSERT_FLAGGED[kind](['ONE']);
      expect((await list(kind)).rows.map((row) => row.id)).toEqual([passed]);

      expect(await allow(kind, passed, expectedVersion(kind, passed))).toEqual({
        authorId,
        ...EXPECTED_CONTENT[kind],
        reasons: ['ONE'],
      });
      expect(await list(kind)).toEqual({ rows: [], totalCount: 0 });
      expect((await countFlaggedContent())[kind]).toBe(0);
    });

    it('allows nothing for another version than the listed one, or when it was already allowed', async () => {
      const { id } = await INSERT_FLAGGED[kind](['ONE']);
      expect(await allow(kind, id, 'another version')).toBeNull();
      expect((await list(kind)).rows).toMatchObject([{ id, reasons: ['ONE'] }]);

      expect(await allow(kind, id, expectedVersion(kind, id))).not.toBeNull();
      expect(await allow(kind, id, expectedVersion(kind, id))).toBeNull();
    });
  });

  it.each(EDITABLE_KINDS)(
    'drops a %s once it is edited, and no longer allows the version that was read',
    async (kind) => {
      const { id } = await INSERT_FLAGGED[kind](['ONE']);
      await EDIT[kind](id);

      expect(await list(kind)).toEqual({ rows: [], totalCount: 0 });
      expect(await allow(kind, id, EXPECTED_VERSION[kind])).toBeNull();
    }
  );

  it('decides an edit in the history of a problem apart from the problem and its other edits', async () => {
    const problemId = await insertPuzzle('rude title', null, 'a note');
    const first = await insertRevision(problemId, {
      title: { from: 'a title', to: 'rude words' },
    });
    // The words the first edit wrote are what the second one replaced.
    const second = await insertRevision(problemId, {
      title: { from: 'rude words', to: 'rude title' },
    });

    await allow('problem_revision', first, first);

    expect((await list('problem_revision')).rows.map((row) => row.id)).toEqual([second]);
    expect((await list('problem')).rows.map((row) => row.id)).toEqual([problemId]);
    const [row] = await client`
      SELECT content_check_verdict, content_check_categories
      FROM position_content_revisions WHERE id = ${first}`;
    expect(row).toEqual({ content_check_verdict: 'passed', content_check_categories: null });
  });

  it('counts the edits of problems as the content check status page does, leaving out those without text or of a deleted problem', async () => {
    const problemId = await insertPuzzle('a title', null, 'a note', { verdict: 'passed' });
    await insertRevision(problemId, REVISION_CHANGES);
    await insertRevision(problemId, REVISION_CHANGES, { verdict: 'passed' });
    await insertRevision(problemId, REVISION_CHANGES, { verdict: null });
    await insertRevision(
      problemId,
      { fen: { from: '8/8/8/8/8/8/8/8 w - - 0 1', to: '8/8/8/8/8/8/8/8 b - - 0 1' } },
      { verdict: null }
    );
    const deleted = await insertPuzzle('gone', null, 'a note', { verdict: 'passed' });
    await insertRevision(deleted, REVISION_CHANGES);
    await REMOVE.problem(deleted);

    const [counts, status] = await Promise.all([
      countFlaggedContent(),
      getProblemRevisionTextCheckStatus(),
    ]);
    expect(counts).toMatchObject({ problem_revision: 1 });
    expect(status).toEqual({
      passed: 1,
      flagged: 1,
      waiting: 1,
      backingOff: 0,
      oldestQueuedSince: new Date(WRITTEN_AT),
    });
  });

  it('rewrites the verdict, erases the reasons and leaves the hash and `updated_at` alone, for every kind whose table Drizzle would refresh it on', async () => {
    for (const kind of [
      'post',
      'game_comment',
      'chunk',
      'chunk_edit_request',
      'problem',
      'article',
    ] as const) {
      const { id } = await INSERT_FLAGGED[kind](['INSULTS']);
      await allow(kind, id, EXPECTED_VERSION[kind]);

      const [row] = await client`
        SELECT content_check_verdict, content_check_categories, content_check_hash,
               updated_at = ${WRITTEN_AT}::timestamptz AS updated_at_unmoved
        FROM ${client(TABLES[kind])} WHERE id = ${id}
      `;
      expect(row).toEqual({
        content_check_verdict: 'passed',
        content_check_categories: null,
        content_check_hash: EXPECTED_VERSION[kind],
        updated_at_unmoved: true,
      });
    }
  });

  it('allows only the avatar or only the bio of a member who has both flagged', async () => {
    const id = await insertProfile({ avatarUrl: 'https://example.test/a.webp?t=1', bio: 'rude' });
    await allow('avatar', id, 'https://example.test/a.webp?t=1');
    expect(await countFlaggedContent()).toMatchObject({ avatar: 0, bio: 1 });
  });

  it.each([
    ['refuses when it changed the content', { content: 'a new post' }, null],
    ['allows when it left the content alone', { topic_key: 'moved' }, { reasons: ['INSULTS'] }],
  ])('waits for an edit in progress and %s', async (_name, change, expected) => {
    const { id } = await INSERT_FLAGGED.post(['INSULTS']);
    const { allowing } = await client.begin(async (tx) => {
      await tx`UPDATE topic_posts SET ${tx(change)} WHERE id = ${id}`;
      const [{ pid }] = await tx`SELECT pg_backend_pid() AS pid`;
      const pending = allow('post', id, EXPECTED_VERSION.post);
      // Commit only once the other transaction is waiting for this one.
      await vi.waitFor(async () => {
        const blocked = await client`
          SELECT 1 FROM pg_stat_activity WHERE ${pid}::int = ANY(pg_blocking_pids(pid))
        `;
        expect(blocked).toHaveLength(1);
      });
      // Wrapped, so that the edit commits without awaiting it.
      return { allowing: pending };
    });

    const allowed = await allowing;
    if (expected) expect(allowed).toMatchObject(expected);
    else expect(allowed).toBeNull();
  });

  it('lists the newest first, breaking ties by id, a page at a time', async () => {
    const [idA, idB] = [randomUUID(), randomUUID()].sort();
    await insertPost('tied b', { id: idB, createdAt: '2030-01-02T00:00:00Z' });
    await insertPost('oldest', { createdAt: '2030-01-01T00:00:00Z' });
    await insertPost('tied a', { id: idA, createdAt: '2030-01-02T00:00:00Z' });
    await insertPost('newest', { createdAt: '2030-01-03T00:00:00Z' });

    const first = await list('post', 1, 3);
    expect(first.rows.map((row) => row.text)).toEqual(['newest', 'tied a', 'tied b']);
    expect(first.totalCount).toBe(4);
    expect((await list('post', 2, 3)).rows.map((row) => row.text)).toEqual(['oldest']);
  });

  it('marks a banned author, whose bio is no longer checked but whose avatar and posts are', async () => {
    const id = await insertProfile({ avatarUrl: 'https://example.test/a.webp?t=1', bio: 'rude' });
    await insertPost('rude post', { authorId: id });
    await client`UPDATE profiles SET banned_at = now() WHERE id = ${id}`;

    expect((await list('avatar')).rows).toMatchObject([{ authorBanned: true }]);
    expect((await list('post')).rows).toMatchObject([{ authorBanned: true }]);
    expect((await list('bio')).rows).toEqual([]);
  });

  it('lists a post whose author is gone, without an author', async () => {
    await insertPost('rude post');
    expect((await list('post')).rows).toMatchObject([
      { authorId: null, authorUsername: null, authorBanned: false },
    ]);
  });

  it("shows a game without a description by its title alone, and leaves out games and comments the checks don't cover", async () => {
    await insertGame('only a title', null);
    const hidden = await insertGame('hidden', null);
    await insertComment(hidden, 'on a hidden game');
    await client`UPDATE games SET status = 'private' WHERE id = ${hidden}`;
    const unowned = await insertGame('unowned', null);
    await client`UPDATE games SET author_id = NULL WHERE id = ${unowned}`;

    expect((await list('game')).rows.map((row) => row.text)).toEqual(['only a title']);
    expect((await list('game_comment')).rows).toEqual([]);
  });

  it("leaves out chunks, edit requests and articles the checks don't cover", async () => {
    await insertChunk('listed draft', null);
    await insertChunk('listed published', 'words', { status: 'published' });
    const orphan = await insertChunk('author gone', null);
    await client`UPDATE chunks SET user_id = NULL WHERE id = ${orphan}`;
    expect((await list('chunk')).rows.map((row) => row.text).sort()).toEqual([
      'listed draft',
      'listed published\nwords',
    ]);

    const draft = await insertChunk('a draft', null, { verdict: 'passed' });
    const text = { title: null, description: 'better words', comment: null };
    const resolved = await insertEditRequest(draft, text);
    await client`UPDATE chunk_edit_requests SET status = 'rejected' WHERE id = ${resolved}`;
    const published = await insertChunk('published', 'x', {
      verdict: 'passed',
      status: 'published',
    });
    await insertEditRequest(published, text);
    const removed = await insertEditRequest(draft, text);
    await client`UPDATE chunk_edit_requests SET status = 'removed' WHERE id = ${removed}`;
    const proposerGone = await insertEditRequest(draft, text);
    await client`UPDATE chunk_edit_requests SET proposer_id = NULL WHERE id = ${proposerGone}`;
    // A resolved request stays in the list on a draft chunk's page, so it stays checked.
    expect((await list('chunk_edit_request')).rows).toMatchObject([
      { id: resolved, text: 'Proposed description: better words' },
    ]);

    await insertArticle('a member article', 'body');
    await insertArticle('a draft', 'body', { status: 'draft' });
    await insertArticle('taken down', 'body', { status: 'removed' });
    await insertArticle('editorial', 'body', { origin: 'editorial' });
    const authorGone = await insertArticle('author gone', 'body');
    await client`UPDATE articles SET author_id = NULL WHERE id = ${authorGone}`;
    expect((await list('article')).rows.map((row) => row.text)).toEqual(['a member article\nbody']);
  });

  it('counts chunks, edit requests and articles as the content check status page does', async () => {
    await insertChunk('rude', null);
    await insertChunk('fine', null, { verdict: 'passed' });
    await EDIT.chunk(await insertChunk('rude, then edited', null));
    const chunkId = await insertChunk('a chunk', null, { verdict: 'passed' });
    const text = { title: 'rude', description: null, comment: null };
    await insertEditRequest(chunkId, text);
    await EDIT.chunk_edit_request(await insertEditRequest(chunkId, text));
    await insertArticle('rude', 'body');
    await insertArticle('fine', 'body', { verdict: 'passed' });
    await EDIT.article(await insertArticle('rude, then edited', 'body'));

    const [counts, chunk, editRequest, article] = await Promise.all([
      countFlaggedContent(),
      getChunkTextCheckStatus(),
      getChunkEditRequestTextCheckStatus(),
      getArticleTextCheckStatus(),
    ]);
    expect(counts).toMatchObject({ chunk: 1, chunk_edit_request: 1, article: 1 });
    expect(chunk).toMatchObject({ passed: 2, flagged: counts.chunk, waiting: 1, backingOff: 0 });
    expect(editRequest).toMatchObject({ passed: 0, flagged: 1, waiting: 1 });
    expect(article).toMatchObject({ passed: 1, flagged: 1, waiting: 1 });
    // The edited article waits since its last write; a verdict never moves that time.
    expect(article.oldestQueuedSince).toEqual(new Date(WRITTEN_AT));
  });

  it('counts what the content check status page counts as flagged', async () => {
    const both = { avatarUrl: 'https://example.test/a.webp?t=1', bio: 'rude' };
    await insertProfile(both);
    await insertProfile({ ...both, verdict: 'passed' });
    const banned = await insertProfile(both);
    await client`UPDATE profiles SET banned_at = now() WHERE id = ${banned}`;
    const deleted = await insertProfile(both);
    await client`UPDATE profiles SET deleted_at = now() WHERE id = ${deleted}`;
    const edited = await insertProfile(both);
    await EDIT.avatar(edited);
    await EDIT.bio(edited);
    await insertPost('rude');
    await insertPost('fine', { verdict: 'passed' });
    await EDIT.post(await insertPost('rude, then edited'));

    const [counts, avatar, bio, post] = await Promise.all([
      countFlaggedContent(),
      getAvatarCheckStatus(),
      getBioTextCheckStatus(),
      getPostTextCheckStatus(),
    ]);
    expect(counts).toMatchObject({ avatar: 2, bio: 1, post: 1 });
    expect(counts).toMatchObject({
      avatar: avatar.flagged,
      bio: bio.flagged,
      post: post.flagged,
    });
  });
});
