'use server';

import { ANNOUNCEMENT_TOPIC } from '@/app/[locale]/(public)/announcements/[slug]/_lib/comment-topic';
import type { CreateReplyState } from '@/app/[locale]/(public)/topics/_actions/createReply';
import { createReplyWithFenAttachmentBase } from '@/app/[locale]/(public)/topics/_actions/createReplyWithFenAttachmentBase';
import { parentPageReplyRedirect } from '@/app/[locale]/(public)/topics/_lib/parent-page-redirects';

/** Thin wrapper around `createReplyWithFenAttachmentBase` for announcement comments. */
export async function createReplyWithFenAttachment(
  locale: string,
  slug: string,
  postId: string,
  _prevState: CreateReplyState,
  formData: FormData
): Promise<CreateReplyState> {
  return createReplyWithFenAttachmentBase({
    locale,
    topicIdentifier: slug,
    postId,
    ...ANNOUNCEMENT_TOPIC,
    topicKey: slug,
    redirectPath: parentPageReplyRedirect(locale, ANNOUNCEMENT_TOPIC.urlSegment, slug),
    formData,
  });
}
