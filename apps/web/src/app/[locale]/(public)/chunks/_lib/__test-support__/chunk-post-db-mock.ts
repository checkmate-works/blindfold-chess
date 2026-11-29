import type { Mock } from 'vitest';

import { formDataOf } from '@/lib/__test-support__/form-data';
import { lastQueuedRows } from '@/lib/db/__test-support__/query-chain';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

export const testUserId = 'user-00000000-0000-0000-0000-000000000001';
export const otherUserId = 'user-00000000-0000-0000-0000-000000000002';
export const testSlug = 'rook-battery';
export const generatedPostId = 'post-00000000-0000-0000-0000-000000000001';
export const validPostId = '00000000-0000-0000-0000-000000000001';
export const generatedReplyId = 'reply-00000000-0000-0000-0000-000000000001';

/**
 * A chunk post form as the composer submits it: `replyPermission` defaults to
 * `'everyone'`, and each action's own attachment fields ride along in `rest`.
 * A `null` / `undefined` field is left out of the `FormData` (see `formDataOf`).
 */
export function chunkPostFormData({
  content,
  replyPermission = 'everyone',
  ...rest
}: {
  content: string;
  replyPermission?: string;
} & Record<string, string | null | undefined>): FormData {
  return formDataOf({ content, replyPermission, ...rest });
}

/**
 * The table an attachment action inserts into inside the transaction. `key` is
 * the export name on `@/lib/db`; `name` is the tag `tx.insert(table)` branches
 * on to route that insert to the `attachmentInsertValues` spy.
 */
export type AttachmentTable = { key: string; name: string };

/** The spies a create-chunk-post test wires into the `@/lib/db` double. */
export type ChunkPostDbSpies = {
  /** Values handed to the post's `tx.insert(topicPosts).values(...)`. */
  insertValues: Mock;
  /** The row `.returning()` yields for the inserted post. */
  insertReturning: Mock;
  /** The auth guard's own-profile lookup (`select().from().where().limit()`). */
  selectProfile: Mock;
  /** Values handed to the attachment table's `tx.insert(...).values(...)`. */
  attachmentInsertValues?: Mock;
  /** Rows for a `tx.select().from().where().limit()` made inside the transaction. */
  txSelectLimit?: Mock;
};

/**
 * The `@/lib/db` stand-in the create-chunk-post action tests share: a
 * transaction whose `insert` records the post row (and, for an attachment
 * action, routes the attachment table's insert to its own spy), plus the
 * own-profile lookup the auth guard makes outside it.
 *
 * Every table the post path references is a tagged stub so `tx.insert` can tell
 * them apart by identity; anything else comes from the real schema. The spies
 * arrive behind a thunk because `vi.mock` factories run while the test module's
 * own `const mockX = vi.fn()` bindings are still in their temporal dead zone.
 */
export async function chunkPostDbMock(
  spies: () => ChunkPostDbSpies,
  options: {
    attachmentTable?: AttachmentTable;
    /** Stubs for tables the action reads or writes beyond the shared ones. */
    extraTables?: Record<string, object>;
  } = {}
) {
  const { attachmentTable, extraTables = {} } = options;

  const tx = {
    insert: (table: { __name?: string }) => {
      if (attachmentTable !== undefined && table.__name === attachmentTable.name) {
        return {
          values: (...args: unknown[]) => {
            spies().attachmentInsertValues?.(...args);
            return Promise.resolve();
          },
        };
      }
      return {
        values: (...args: unknown[]) => {
          spies().insertValues(...args);
          return { returning: () => spies().insertReturning() };
        },
      };
    },
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => spies().txSelectLimit?.(),
        }),
      }),
    }),
  };

  return {
    ...(await actualDbSchema()),
    db: {
      transaction: (fn: (innerTx: typeof tx) => Promise<unknown>) => fn(tx),
      select: () => ({
        from: () => ({
          where: () => ({
            limit: () => spies().selectProfile(),
          }),
        }),
      }),
    },
    topicPosts: { id: 'id', __name: 'topic_posts' },
    profiles: { id: 'id', __name: 'profiles' },
    feedItems: { __name: 'feed_items' },
    ...(attachmentTable === undefined
      ? {}
      : { [attachmentTable.key]: { __name: attachmentTable.name } }),
    ...extraTables,
  };
}

/** The spies a create-chunk-reply attachment test wires into the `@/lib/db` double. */
export type ChunkReplyDbSpies = {
  /** Queried rows for every select except the auth guard's own-profile lookup. */
  selectFromWhere: Mock;
  /** Rows for that own-profile lookup, kept separate so it consumes no queued rows. */
  selectProfile: Mock;
  /** Values handed to the reply's `tx.insert(topicPosts).values(...)`. */
  insertValues: Mock;
  /** The row `.returning()` yields for the inserted reply. */
  insertReturning: Mock;
  /** Values handed to the attachment table's `tx.insert(...).values(...)`. */
  attachmentInsertValues: Mock;
};

/**
 * The `@/lib/db` stand-in the attachment-bearing create-chunk-reply tests
 * share: the reply-path select chain (the own-profile lookup routed to its own
 * spy, so it never consumes the queued rows), and a transaction whose insert
 * routes the attachment table to its own spy.
 */
export async function chunkReplyAttachmentDbMock(
  spies: () => ChunkReplyDbSpies,
  attachmentTable: AttachmentTable
) {
  const tx = {
    insert: (table: { __name?: string }) => {
      if (table.__name === attachmentTable.name) {
        return {
          values: (...args: unknown[]) => {
            spies().attachmentInsertValues(...args);
            return Promise.resolve();
          },
        };
      }
      return {
        values: (...args: unknown[]) => {
          spies().insertValues(...args);
          return { returning: () => spies().insertReturning() };
        },
      };
    },
  };

  return {
    ...(await actualDbSchema()),
    db: {
      select: () => ({
        from: (table: { __name?: string }) => ({
          where: (...args: unknown[]) => {
            if (table.__name === 'profiles') {
              return { limit: () => spies().selectProfile() };
            }
            spies().selectFromWhere(...args);
            return lastQueuedRows(spies().selectFromWhere);
          },
        }),
      }),
      transaction: async (cb: (tx: unknown) => Promise<unknown>) => cb(tx),
    },
    topicPosts: {
      __name: 'topic_posts',
      id: 'id',
      userId: 'user_id',
      topicType: 'topic_type',
      topicKey: 'topic_key',
      parentId: 'parent_id',
      rootPostId: 'root_post_id',
      content: 'content',
      deletedAt: 'deleted_at',
      replyPermission: 'reply_permission',
    },
    profiles: { __name: 'profiles', id: 'id' },
    userFollows: { id: 'id', followerId: 'follower_id', followingId: 'following_id' },
    [attachmentTable.key]: { __name: attachmentTable.name },
  };
}
