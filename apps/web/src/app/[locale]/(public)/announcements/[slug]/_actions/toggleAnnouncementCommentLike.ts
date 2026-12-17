'use server';

import { ANNOUNCEMENT_TOPIC } from '@/app/[locale]/(public)/announcements/[slug]/_lib/comment-topic';
import { toggleLikeBase } from '@/app/[locale]/(public)/topics/_actions/toggleLike';

/**
 * Like / unlike a comment in an announcement's thread. Not the like on the
 * announcement itself, which is `toggleAnnouncementLike`.
 */
export async function toggleAnnouncementCommentLike(postId: string, locale: string, slug: string) {
  return toggleLikeBase({
    postId,
    locale,
    topicIdentifier: slug,
    ...ANNOUNCEMENT_TOPIC,
  });
}
