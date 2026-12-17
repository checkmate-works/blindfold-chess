'use server';

import { ANNOUNCEMENT_TOPIC } from '@/app/[locale]/(public)/announcements/[slug]/_lib/comment-topic';
import { createReplyForImageAttachBase } from '@/app/[locale]/(public)/topics/_actions/createReply';
import type { ImageAttachResult } from '@/app/[locale]/(public)/topics/_lib/image-attach-types';

/** Reply image-attach entry point for the announcement comment thread. */
export async function createReplyForImageAttach(
  locale: string,
  slug: string,
  postId: string,
  formData: FormData
): Promise<ImageAttachResult> {
  return createReplyForImageAttachBase({
    locale,
    topicIdentifier: slug,
    postId,
    ...ANNOUNCEMENT_TOPIC,
    topicKey: slug,
    formData,
  });
}
