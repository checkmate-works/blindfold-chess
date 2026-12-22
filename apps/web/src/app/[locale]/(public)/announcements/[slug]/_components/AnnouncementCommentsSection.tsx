import { getTranslations } from 'next-intl/server';

import { CommentThreadSection } from '@/app/[locale]/(public)/topics/_components/CommentThreadSection';
import { SortSelect } from '@/app/[locale]/(public)/topics/_components/SortSelect';
import { getFirstCommentBatch } from '@/app/[locale]/(public)/topics/_lib/first-comment-batch';
import { validateSort } from '@/app/[locale]/(public)/topics/_lib/pagination';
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

  const sortBy = validateSort(sort ?? 'new');
  const firstBatch = await getFirstCommentBatch('announcement', slug, sortBy, currentUserId);

  return (
    <>
      <SectionTitle>{tComments('commentsTitle')}</SectionTitle>

      <CommentThreadSection
        locale={locale}
        currentUserId={currentUserId}
        {...firstBatch}
        sortBy={sortBy}
        resetKey={sortBy}
        loadMoreAction={loadMoreAnnouncementComments.bind(null, slug, locale, sortBy)}
        thread={announcementCommentThread(locale, slug)}
        newPostForm={<NewPostForm locale={locale} slug={slug} />}
        sortControl={
          <SortSelect
            basePath={`/announcements/${slug}`}
            translationKey="topics.announcement.sort"
            currentSort={sortBy}
          />
        }
      />
    </>
  );
}
