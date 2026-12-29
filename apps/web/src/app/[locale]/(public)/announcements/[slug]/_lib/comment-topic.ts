import { getOptionalUser } from '@/lib/auth';
import {
  ANNOUNCEMENT_COMMENT_TOPIC,
  isAnnouncementThreadVisibleTo,
} from '@/lib/db/announcement-comments';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { validateContent } from '@/lib/validations/content';

import type { CreatePostParams } from '@/app/[locale]/(public)/topics/_actions/createPost';

/**
 * Whether the current viewer may read and write the comment thread of the
 * announcement `slug` — the gate every comment, reply, like and load-more
 * action runs, since the slug arrives as an action argument and the page's
 * own check cannot be trusted to have happened.
 */
export async function isAnnouncementThreadVisibleToCurrentViewer(slug: string): Promise<boolean> {
  const viewer = await getOptionalUser();
  return isAnnouncementThreadVisibleTo(slug, viewer?.id ?? null);
}

/**
 * Static identity of the announcement comment surface, shared by every
 * create / reply / like wrapper so the topic type, URL segment and topic
 * validator live in one place.
 */
export const ANNOUNCEMENT_TOPIC = {
  topicType: ANNOUNCEMENT_COMMENT_TOPIC,
  urlSegment: 'announcements',
  validateTopic: isAnnouncementThreadVisibleToCurrentViewer,
} as const;

/**
 * Parameters for a new top-level comment on an announcement.
 *
 * No `topicAuthorId`: an announcement is written by the operators, not by a
 * member, so there is no topic author to notify; the shared create and reply
 * paths tell the operators through the admin inbox instead
 * (`announcement_comment`). The commenter's followers
 * are still told (`new_post`, which the shared create path withholds only from
 * an author commenting on their own content), and a reply notifies the comment's author through the shared reply
 * path. No feed item: like a comment on a chunk or a kata, it belongs to its
 * page and is not a post of its own on the home feed.
 */
export function getAnnouncementPostParams(
  locale: string,
  slug: string,
  formData: FormData
): CreatePostParams {
  return {
    locale,
    topicIdentifier: slug,
    ...ANNOUNCEMENT_TOPIC,
    topicKey: slug,
    invalidTopicError: 'Invalid announcement',
    rateLimit: RATE_LIMITS.createPost,
    validateContent,
    emitFeedItem: false,
    formData,
  };
}
