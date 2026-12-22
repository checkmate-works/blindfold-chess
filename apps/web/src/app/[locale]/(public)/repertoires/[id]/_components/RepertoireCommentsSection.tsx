import { getTranslations } from 'next-intl/server';

import { getAttachmentsForPosts } from '@/lib/games/get-attachments-for-posts';

import { CommentThreadSection } from '@/app/[locale]/(public)/topics/_components/CommentThreadSection';
import { SortSelect } from '@/app/[locale]/(public)/topics/_components/SortSelect';
import {
  COMMENT_TREE_PAGE_SIZE,
  validateSort,
} from '@/app/[locale]/(public)/topics/_lib/pagination';
import {
  getCommentTreePageForTopic,
  getPostCountByTopicKey,
} from '@/app/[locale]/(public)/topics/_lib/queries';
import { SectionTitle } from '@/app/[locale]/_components';
import type { Locale } from '@/app/[locale]/_lib/types';

import { loadMoreRepertoireComments } from '../_actions/loadMoreRepertoireComments';
import { repertoireCommentThread } from '../_lib/comment-thread';
import { NewPostForm } from './NewPostForm';

type Props = {
  locale: Locale;
  repertoireId: string;
  /** Raw `?sort` value; validated here so the page stays out of the comment concern. */
  sort?: string;
  currentUserId?: string;
};

/**
 * The repertoire-level comment thread (topicType 'repertoire') — the shared
 * topic_posts UI identical to the puzzle / topics pages. Owns its own fetch and
 * sort handling so the detail page is left to compose the repertoire view.
 * Anonymous visitors read; composing requires sign-in.
 *
 * Comments load incrementally (issue #81): the first batch is SSR'd through
 * `RepertoireCommentTreeBatch`, further batches stream in through the
 * `loadMoreRepertoireComments` Server Action via `CommentTreeLoadMore`.
 */
export async function RepertoireCommentsSection({
  locale,
  repertoireId,
  sort,
  currentUserId,
}: Props) {
  const tComments = await getTranslations({ locale, namespace: 'topics.repertoire' });

  const sortBy = validateSort(sort ?? 'new');
  const commentCount = await getPostCountByTopicKey('repertoire', repertoireId);
  const { posts, hasMore } = await getCommentTreePageForTopic(
    'repertoire',
    repertoireId,
    { sortBy, offset: 0, limit: COMMENT_TREE_PAGE_SIZE },
    currentUserId
  );
  const attachments =
    posts.length > 0 ? await getAttachmentsForPosts(posts.map((p) => p.id)) : new Map();

  return (
    <>
      <SectionTitle>{tComments('commentsTitle')}</SectionTitle>

      <CommentThreadSection
        locale={locale}
        currentUserId={currentUserId}
        commentCount={commentCount}
        comments={posts}
        hasMoreComments={hasMore}
        attachments={attachments}
        sortBy={sortBy}
        resetKey={sortBy}
        loadMoreAction={loadMoreRepertoireComments.bind(null, repertoireId, locale, sortBy)}
        thread={repertoireCommentThread(locale, repertoireId)}
        newPostForm={<NewPostForm locale={locale} repertoireId={repertoireId} />}
        sortControl={
          <SortSelect
            basePath={`/repertoires/${repertoireId}`}
            translationKey="topics.repertoire.sort"
            currentSort={sortBy}
          />
        }
      />
    </>
  );
}
