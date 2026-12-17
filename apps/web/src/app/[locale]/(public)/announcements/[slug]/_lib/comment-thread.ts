import type { CommentThreadWiring } from '@/app/[locale]/(public)/topics/_components/CommentTreeBatch';
import type { Locale } from '@/app/[locale]/_lib/types';

import { createReplyForImageAttach } from '../_actions/createReplyForImageAttach';
import { createReplyWithAttachment } from '../_actions/createReplyWithAttachment';
import { createReplyWithFenAttachment } from '../_actions/createReplyWithFenAttachment';
import { toggleAnnouncementCommentLike } from '../_actions/toggleAnnouncementCommentLike';

/**
 * Comment-thread wiring for `/announcements/[slug]`.
 *
 * Consumed by `AnnouncementCommentsSection`'s server-rendered first batch and
 * by `loadMoreAnnouncementComments`, so both describe the thread identically.
 */
export function announcementCommentThread(locale: Locale, slug: string): CommentThreadWiring {
  return {
    topicKey: slug,
    redirectPath: `/${locale}/announcements/${slug}`,
    toggleLikeAction: toggleAnnouncementCommentLike,
    replyAttachmentActions: {
      pgn: createReplyWithAttachment,
      fen: createReplyWithFenAttachment,
      image: createReplyForImageAttach,
    },
    i18nNamespace: 'topics.announcement',
  };
}
