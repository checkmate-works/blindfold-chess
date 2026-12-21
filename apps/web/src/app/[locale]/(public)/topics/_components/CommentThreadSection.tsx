import type { ComponentProps, ReactNode } from 'react';

import { getTranslations } from 'next-intl/server';

import type { Locale } from '@/app/[locale]/_lib/types';

import type { LoadMoreCommentsAction } from '../_lib/load-more-comments';
import { COMMENT_TREE_PAGE_SIZE } from '../_lib/pagination';
import type { CommentThreadWiring } from './CommentTreeBatch';
import { CommentTreeBatch } from './CommentTreeBatch';
import { CommentTreeLoadMore } from './CommentTreeLoadMore';
import { JoinConversationToggle } from './JoinConversationToggle';

type BatchProps = ComponentProps<typeof CommentTreeBatch>;

type Props = {
  locale: Locale;
  /** `undefined` when the reader is anonymous. */
  currentUserId: string | undefined;
  commentCount: number;
  /** The first batch: page roots and their reply trees. */
  comments: BatchProps['comments'];
  /** Whether batches exist beyond the first one. */
  hasMoreComments: boolean;
  attachments: BatchProps['attachments'];
  sortBy: BatchProps['sortBy'];
  /**
   * Drops the batches the reader has loaded when it changes: the sort mode
   * where the thread can be sorted, the thread's own key where the same page
   * moves from one thread to another.
   */
  resetKey: string;
  /** Must be bound to the same `sortBy`. */
  loadMoreAction: LoadMoreCommentsAction;
  thread: CommentThreadWiring;
  /** The surface's own comment composer. */
  newPostForm: ReactNode;
  /** The sort control, for a thread that has one. Shown only above comments. */
  sortControl?: ReactNode;
};

/**
 * A comment thread below its heading: the composer, the sort control, and
 * the server-rendered first batch in its load-more shell. Every commentable
 * surface (announcements, repertoires and their moves, chunks, positions)
 * renders this and passes in what is its own; the heading and any wrapper
 * stay with the surface, since a chunk's tab has none.
 *
 * The composer stands open for a signed-in reader of an empty thread, who
 * can post the first comment without a click. Everyone else gets it behind
 * the "Join the conversation" button, which asks a signed-out reader to sign
 * in.
 */
export async function CommentThreadSection({
  locale,
  currentUserId,
  commentCount,
  comments,
  hasMoreComments,
  attachments,
  sortBy,
  resetKey,
  loadMoreAction,
  thread,
  newPostForm,
  sortControl,
}: Props) {
  const tTopics = await getTranslations({ locale, namespace: 'topics' });

  return (
    <>
      {currentUserId && commentCount === 0 ? (
        newPostForm
      ) : (
        <JoinConversationToggle count={commentCount} joinLabel={tTopics('joinConversation')}>
          {newPostForm}
        </JoinConversationToggle>
      )}

      {comments.length > 0 && (
        <>
          {sortControl}
          <CommentTreeLoadMore
            resetKey={resetKey}
            initialHasMore={hasMoreComments}
            initialOffset={COMMENT_TREE_PAGE_SIZE}
            loadMoreAction={loadMoreAction}
            labels={{
              showMore: tTopics('loadMoreComments.showMore'),
              loading: tTopics('loadMoreComments.loading'),
              retry: tTopics('loadMoreComments.retry'),
              error: tTopics('loadMoreComments.error'),
            }}
          >
            <CommentTreeBatch
              {...thread}
              locale={locale}
              userId={currentUserId}
              comments={comments}
              attachments={attachments}
              sortBy={sortBy}
            />
          </CommentTreeLoadMore>
        </>
      )}
    </>
  );
}
