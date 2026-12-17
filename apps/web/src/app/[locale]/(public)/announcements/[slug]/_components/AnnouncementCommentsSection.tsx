import { getTranslations } from 'next-intl/server';

import { getAttachmentsForPosts } from '@/lib/games/get-attachments-for-posts';

import { CommentTreeBatch } from '@/app/[locale]/(public)/topics/_components/CommentTreeBatch';
import { CommentTreeLoadMore } from '@/app/[locale]/(public)/topics/_components/CommentTreeLoadMore';
import { JoinConversationToggle } from '@/app/[locale]/(public)/topics/_components/JoinConversationToggle';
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

import { loadMoreAnnouncementComments } from '../_actions/loadMoreAnnouncementComments';
import { announcementCommentThread } from '../_lib/comment-thread';
import { NewPostForm } from './NewPostForm';

type Props = {
  locale: Locale;
  slug: string;
  /** Raw `?sort` value; validated here so the page stays out of the comment concern. */
  sort?: string;
  currentUserId?: string;
};

/**
 * The comment thread under an announcement (topicType 'announcement', keyed
 * by slug so every locale shares it) — the shared topic_posts UI used by
 * katas, chunks and positions. Anonymous visitors read a public notice's
 * thread; composing requires sign-in. The page renders this only where it
 * renders the body, so a members-only notice's thread stays behind the same
 * sign-in prompt.
 */
export async function AnnouncementCommentsSection({ locale, slug, sort, currentUserId }: Props) {
  const tComments = await getTranslations({ locale, namespace: 'topics.announcement' });
  const tTopics = await getTranslations({ locale, namespace: 'topics' });

  const sortBy = validateSort(sort ?? 'new');
  const commentCount = await getPostCountByTopicKey('announcement', slug);
  const { posts, hasMore } = await getCommentTreePageForTopic(
    'announcement',
    slug,
    { sortBy, offset: 0, limit: COMMENT_TREE_PAGE_SIZE },
    currentUserId
  );
  const attachments =
    posts.length > 0 ? await getAttachmentsForPosts(posts.map((p) => p.id)) : new Map();

  return (
    <>
      <SectionTitle>{tComments('commentsTitle')}</SectionTitle>

      {currentUserId && commentCount === 0 ? (
        <NewPostForm locale={locale} slug={slug} />
      ) : (
        <JoinConversationToggle count={commentCount} joinLabel={tTopics('joinConversation')}>
          <NewPostForm locale={locale} slug={slug} />
        </JoinConversationToggle>
      )}

      {posts.length > 0 && (
        <>
          <SortSelect
            basePath={`/announcements/${slug}`}
            translationKey="topics.announcement.sort"
            currentSort={sortBy}
          />
          <CommentTreeLoadMore
            resetKey={sortBy}
            initialHasMore={hasMore}
            initialOffset={COMMENT_TREE_PAGE_SIZE}
            loadMoreAction={loadMoreAnnouncementComments.bind(null, slug, locale, sortBy)}
            labels={{
              showMore: tTopics('loadMoreComments.showMore'),
              loading: tTopics('loadMoreComments.loading'),
              retry: tTopics('loadMoreComments.retry'),
              error: tTopics('loadMoreComments.error'),
            }}
          >
            <CommentTreeBatch
              {...announcementCommentThread(locale, slug)}
              locale={locale}
              userId={currentUserId}
              comments={posts}
              attachments={attachments}
              sortBy={sortBy}
            />
          </CommentTreeLoadMore>
        </>
      )}
    </>
  );
}
