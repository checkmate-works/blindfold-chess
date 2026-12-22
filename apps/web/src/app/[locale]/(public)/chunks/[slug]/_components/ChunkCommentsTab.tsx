import { CommentThreadSection } from '@/app/[locale]/(public)/topics/_components/CommentThreadSection';
import { SortSelect } from '@/app/[locale]/(public)/topics/_components/SortSelect';
import type { validateSort } from '@/app/[locale]/(public)/topics/_lib/pagination';
import type { Locale } from '@/app/[locale]/_lib/types';

import { loadMoreChunkComments } from '../_actions/loadMoreChunkComments';
import { chunkCommentThread } from '../_lib/comment-thread';
import type { ChunkDetailData } from '../_lib/load-chunk-detail';
import { NewPostForm } from './NewPostForm';

/**
 * The Comments tab panel of the chunk detail page: the new-post affordance
 * (inline form for the signed-in first commenter, "Join the conversation"
 * toggle otherwise), the sort control, and the incrementally loaded
 * threaded comment tree (issue #81) — the first batch is SSR'd through
 * `ChunkCommentTreeBatch`, further batches stream in through the
 * `loadMoreChunkComments` Server Action via `CommentTreeLoadMore`.
 */
export function ChunkCommentsTab({
  locale,
  slug,
  userId,
  commentCount,
  comments,
  hasMoreComments,
  attachments,
  sortBy,
  representativeFen,
}: {
  locale: Locale;
  slug: string;
  userId: string | undefined;
  commentCount: number;
  /** First comment-tree batch (page roots + their reply trees). */
  comments: ChunkDetailData['comments'];
  /** Whether batches exist beyond the SSR'd first one. */
  hasMoreComments: boolean;
  attachments: ChunkDetailData['attachments'];
  sortBy: ReturnType<typeof validateSort>;
  /**
   * The chunk's position. Threaded into CommentTree so a legal SAN run in a
   * comment (e.g. "Bxa7 b6") is rendered as a clickable board-preview link —
   * the chunk has one position, so every comment branches from this FEN.
   */
  representativeFen: string;
}) {
  return (
    <CommentThreadSection
      locale={locale}
      currentUserId={userId}
      commentCount={commentCount}
      comments={comments}
      hasMoreComments={hasMoreComments}
      attachments={attachments}
      sortBy={sortBy}
      resetKey={sortBy}
      loadMoreAction={loadMoreChunkComments.bind(null, slug, locale, sortBy)}
      thread={chunkCommentThread(locale, slug, representativeFen)}
      newPostForm={<NewPostForm locale={locale} slug={slug} />}
      sortControl={
        <SortSelect
          basePath={`/chunks/${slug}`}
          translationKey="topics.chunks.sort"
          currentSort={sortBy}
        />
      }
    />
  );
}
