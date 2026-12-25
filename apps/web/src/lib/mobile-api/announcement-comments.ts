/**
 * Announcement Comments for the App (アプリ向けお知らせコメント)
 *
 * The comment thread under an announcement as the app is sent it
 * (`GET /api/mobile/v1/announcements/[slug]/comments`). An announcement's
 * thread is one topic among others: which comments are sent, and what of
 * each, is `topic-comments.ts`, whose module TSDoc has the rules. What is
 * the announcement's own is only which topic its thread is and how the web
 * writes to it, here, and whether the announcement is one the app shows,
 * which the routes check.
 */
import type { MobileTopicCommentsResponse } from '@blindfold-chess/features/mobile-api';
import 'server-only';

import {
  ANNOUNCEMENT_COMMENT_TOPIC,
  isAnnouncementThreadVisibleTo,
} from '@/lib/db/announcement-comments';

import { getAnnouncementPostParams } from '@/app/[locale]/(public)/announcements/[slug]/_lib/comment-topic';

import type { MobileWritableTopic } from './topic-comment-write';
import { type MobileCommentTopic, loadMobileTopicComments } from './topic-comments';

/** The thread under the announcement `slug`: one for every locale. */
export function announcementCommentTopic(slug: string): MobileCommentTopic {
  return { topicType: ANNOUNCEMENT_COMMENT_TOPIC, topicKey: slug };
}

/**
 * The comments under the announcement `slug` for a signed-in viewer. The
 * caller has already checked that the slug is an announcement the app shows.
 */
export function loadMobileAnnouncementComments(
  viewerId: string,
  slug: string
): Promise<MobileTopicCommentsResponse> {
  return loadMobileTopicComments(viewerId, announcementCommentTopic(slug));
}

/**
 * The announcement `slug` as `authorId` writes to its thread from the app:
 * the web's own parameters for a comment on it (`getAnnouncementPostParams`),
 * with the thread's visibility asked for this member instead of the cookie
 * session, and the reply permission the web's form sends (a comment under an
 * announcement is open to every reply).
 */
export function announcementWritableTopic(
  authorId: string,
  locale: string,
  slug: string
): MobileWritableTopic {
  const { formData: _formData, ...params } = getAnnouncementPostParams(
    locale,
    slug,
    new FormData()
  );
  return {
    ...params,
    validateTopic: (topicSlug: string) => isAnnouncementThreadVisibleTo(topicSlug, authorId),
    replyPermission: 'everyone',
  };
}
