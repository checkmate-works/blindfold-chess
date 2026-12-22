import { drizzle } from 'drizzle-orm/pg-proxy';
import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import type { PublicTopicPost, TopicPost } from '@/lib/db';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

/**
 * The public pages hand the posts they read to Client Components, which puts
 * every column read into the page's payload. The text check's columns (a
 * classifier's judgement about a member's post) are for moderators only, so
 * no public read may select them. This suite runs each read against a driver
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
  getCommentTreeForTopic,
  getCommentTreePageForTopic,
  getPostByIdAndTopicKey,
  getPostsByTopicTypePaginated,
  getPostsWithReplyMetaByTopicKey,
  getPostsWithReplyMetaPaginatedByTopicKey,
  getRepliesByPostId,
} = await import('./queries');
const { getLikedPostsByUser } = await import('./like-queries');
const { getPostsByUserId } = await import('./user-post-queries');
const { getOpeningPostById, getOpeningPostsWithReplyMeta, getPostsAcrossOpeningsPaginated } =
  await import('../openings/_lib/queries');

const ID = '11111111-1111-1111-1111-111111111111';

const reads: [string, () => Promise<unknown>][] = [
  ['one post', () => getPostByIdAndTopicKey(ID, 'square', 'e4')],
  ['the replies to a post', () => getRepliesByPostId(ID)],
  ['one topic', () => getPostsWithReplyMetaByTopicKey('square', 'e4')],
  ['one topic, paginated', () => getPostsWithReplyMetaPaginatedByTopicKey('square', 'e4', 20, 0)],
  ['every topic of a type', () => getPostsByTopicTypePaginated('square', 20, 0)],
  ['a comment tree', () => getCommentTreeForTopic('position_puzzle', ID)],
  [
    'a batch of a comment tree',
    () =>
      getCommentTreePageForTopic('position_puzzle', ID, { sortBy: 'popular', offset: 0, limit: 5 }),
  ],
  ["a member's posts", () => getPostsByUserId(ID)],
  ['the posts a member liked', () => getLikedPostsByUser(ID)],
  ['one opening post', () => getOpeningPostById(ID, 'italian-game')],
  ['one opening', () => getOpeningPostsWithReplyMeta('italian-game')],
  ['every opening', () => getPostsAcrossOpeningsPaginated(20, 0)],
];

describe('the public reads of topic posts', () => {
  beforeEach(() => {
    statements.length = 0;
  });

  it.each(reads)("%s: selects the post without the text check's columns", async (_name, read) => {
    await read();

    const sql = statements.join('\n');
    expect(sql).toContain('"topic_posts"."content"');
    expect(sql).not.toContain('content_check');
  });

  it("do not accept a whole row, which carries the check's columns, as a public post", () => {
    expectTypeOf<TopicPost>().not.toExtend<PublicTopicPost>();
    expectTypeOf<
      Omit<TopicPost, Extract<keyof TopicPost, `contentCheck${string}`>>
    >().toExtend<PublicTopicPost>();
  });
});
