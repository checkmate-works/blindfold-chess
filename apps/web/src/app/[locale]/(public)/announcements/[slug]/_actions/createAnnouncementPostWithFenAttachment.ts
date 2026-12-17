'use server';

import {
  ANNOUNCEMENT_TOPIC,
  getAnnouncementPostParams,
} from '@/app/[locale]/(public)/announcements/[slug]/_lib/comment-topic';
import type { CreatePostState } from '@/app/[locale]/(public)/topics/_actions/createPost';
import { createPostWithFenAttachmentBase } from '@/app/[locale]/(public)/topics/_actions/createPostWithFenAttachmentBase';
import { parentPagePostRedirect } from '@/app/[locale]/(public)/topics/_lib/parent-page-redirects';

/** New top-level comment on an announcement with a position (FEN) attached. */
export async function createAnnouncementPostWithFenAttachment(
  locale: string,
  slug: string,
  _prevState: CreatePostState,
  formData: FormData
): Promise<CreatePostState> {
  return createPostWithFenAttachmentBase({
    ...getAnnouncementPostParams(locale, slug, formData),
    redirectPath: parentPagePostRedirect(locale, ANNOUNCEMENT_TOPIC.urlSegment, slug),
  });
}
