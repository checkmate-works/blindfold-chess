'use server';

import { ANNOUNCEMENT_TOPIC } from '@/app/[locale]/(public)/announcements/[slug]/_lib/comment-topic';
import type { CreateReplyState } from '@/app/[locale]/(public)/topics/_actions/createReply';
import { createReplyWithAttachmentBase } from '@/app/[locale]/(public)/topics/_actions/createReplyWithAttachmentBase';
import { parentPageReplyRedirect } from '@/app/[locale]/(public)/topics/_lib/parent-page-redirects';

/** Thin wrapper around `createReplyWithAttachmentBase` for announcement comments. */
export async function createReplyWithAttachment(
  locale: string,
  slug: string,
  postId: string,
  _prevState: CreateReplyState,
  formData: FormData
): Promise<CreateReplyState> {
  return createReplyWithAttachmentBase({
    locale,
    topicIdentifier: slug,
    postId,
    ...ANNOUNCEMENT_TOPIC,
    topicKey: slug,
    redirectPath: parentPageReplyRedirect(locale, ANNOUNCEMENT_TOPIC.urlSegment, slug),
    formData,
  });
}
