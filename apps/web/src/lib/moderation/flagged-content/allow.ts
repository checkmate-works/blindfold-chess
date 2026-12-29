import { and, eq, sql } from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';
import 'server-only';

import {
  articles,
  chunkEditRequests,
  chunks,
  gameComments,
  type games,
  type positionContentRevisions,
  positionEditRequests,
  positions,
  type profiles,
  topicPosts,
} from '@/lib/db';
import type { DbTx } from '@/lib/db/types';

import type { FlaggedContentKind } from './kinds';
import { flaggedContentSource } from './sources';

/** What was allowed, as it was when the verdict was cleared. */
export type AllowedContent = {
  authorId: string | null;
  text: string | null;
  imageUrl: string | null;
  /** The reasons the UPDATE erased from the row. */
  reasons: string[] | null;
};

/**
 * Turns the `flagged` verdict of one item into `passed` and erases its
 * reasons, or resolves `null` and writes nothing when the item is no longer
 * in the queue with the verdict bound to `version`: it was edited, removed,
 * judged again or already allowed.
 *
 * That is decided by the UPDATE's own WHERE, not by a SELECT before it, so an
 * edit committed in between cannot be allowed unseen. The hash (or avatar
 * URL) the verdict is bound to is left as it is, which keeps the new verdict
 * bound to exactly the content the moderator read.
 */
export async function markFlaggedContentPassed(
  tx: DbTx,
  { kind, id, version }: { kind: FlaggedContentKind; id: string; version: string }
): Promise<AllowedContent | null> {
  const source = flaggedContentSource(kind);
  // RETURNING gives the row after the UPDATE, where the reasons are already
  // gone; this reads them from the row before it, in the same statement.
  const before = tx
    .select({ id: source.id.as('before_id'), reasons: source.reasons.as('before_reasons') })
    .from(source.table)
    .where(eq(source.id, id))
    .for('update')
    .as('before');

  const [allowed] = await tx
    .update(source.table)
    .set(PASSED[kind])
    .from(before)
    .where(and(eq(source.id, before.id), eq(source.version, version), source.isFlagged))
    .returning({
      authorId: source.authorId,
      text: source.text,
      imageUrl: source.imageUrl,
      reasons: before.reasons,
    });
  return allowed ?? null;
}

/**
 * The columns each kind's UPDATE sets. Every kind whose table has an
 * `updated_at` that Drizzle refreshes sets it to itself: Drizzle refreshes it
 * on every UPDATE it builds unless the column is set explicitly, and a moved
 * `updated_at` reads as an edit, which a moderator's decision is not. The web
 * and the app label such a post or comment as edited, a chunk, an edit
 * request and a problem sort and age by it, and an article's is its "last modified" date in
 * the page's metadata.
 */
const PASSED = {
  avatar: {
    avatarCheckVerdict: 'passed',
    avatarCheckLabels: null,
  } satisfies PgUpdateSetSource<typeof profiles>,
  bio: {
    bioCheckVerdict: 'passed',
    bioCheckCategories: null,
  } satisfies PgUpdateSetSource<typeof profiles>,
  post: {
    contentCheckVerdict: 'passed',
    contentCheckCategories: null,
    updatedAt: sql`${topicPosts.updatedAt}`,
  } satisfies PgUpdateSetSource<typeof topicPosts>,
  game: {
    contentCheckVerdict: 'passed',
    contentCheckCategories: null,
  } satisfies PgUpdateSetSource<typeof games>,
  game_comment: {
    contentCheckVerdict: 'passed',
    contentCheckCategories: null,
    updatedAt: sql`${gameComments.updatedAt}`,
  } satisfies PgUpdateSetSource<typeof gameComments>,
  chunk: {
    contentCheckVerdict: 'passed',
    contentCheckCategories: null,
    updatedAt: sql`${chunks.updatedAt}`,
  } satisfies PgUpdateSetSource<typeof chunks>,
  chunk_edit_request: {
    contentCheckVerdict: 'passed',
    contentCheckCategories: null,
    updatedAt: sql`${chunkEditRequests.updatedAt}`,
  } satisfies PgUpdateSetSource<typeof chunkEditRequests>,
  problem: {
    contentCheckVerdict: 'passed',
    contentCheckCategories: null,
    updatedAt: sql`${positions.updatedAt}`,
  } satisfies PgUpdateSetSource<typeof positions>,
  problem_revision: {
    contentCheckVerdict: 'passed',
    contentCheckCategories: null,
  } satisfies PgUpdateSetSource<typeof positionContentRevisions>,
  position_edit_request: {
    contentCheckVerdict: 'passed',
    contentCheckCategories: null,
    updatedAt: sql`${positionEditRequests.updatedAt}`,
  } satisfies PgUpdateSetSource<typeof positionEditRequests>,
  article: {
    contentCheckVerdict: 'passed',
    contentCheckCategories: null,
    updatedAt: sql`${articles.updatedAt}`,
  } satisfies PgUpdateSetSource<typeof articles>,
} as const;
