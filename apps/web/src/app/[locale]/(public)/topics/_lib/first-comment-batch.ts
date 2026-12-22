import 'server-only';

import { getAttachmentsForPosts } from '@/lib/games/get-attachments-for-posts';
import type { SortMode } from '@/lib/sort';

import { COMMENT_TREE_PAGE_SIZE } from './pagination';
import { getCommentTreePageForTopic, getPostCountByTopicKey } from './queries';

/**
 * What a page renders of a comment thread before "load more": the thread's
 * comment count, its first batch of comment trees, and the attachments of the
 * posts in that batch. Further batches come from the thread's load-more
 * Server Action.
 */
export async function getFirstCommentBatch(
  topicType: Parameters<typeof getCommentTreePageForTopic>[0],
  topicKey: string,
  sortBy: SortMode,
  currentUserId: string | undefined
) {
  const commentCount = await getPostCountByTopicKey(topicType, topicKey);
  const { posts, hasMore } = await getCommentTreePageForTopic(
    topicType,
    topicKey,
    { sortBy, offset: 0, limit: COMMENT_TREE_PAGE_SIZE },
    currentUserId
  );
  const attachments: Awaited<ReturnType<typeof getAttachmentsForPosts>> =
    posts.length > 0 ? await getAttachmentsForPosts(posts.map((post) => post.id)) : new Map();
  return { commentCount, comments: posts, hasMoreComments: hasMore, attachments };
}
