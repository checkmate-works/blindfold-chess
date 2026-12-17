'use server';

import {
  ANNOUNCEMENT_TOPIC,
  getAnnouncementPostParams,
} from '@/app/[locale]/(public)/announcements/[slug]/_lib/comment-topic';
import type { CreatePostState } from '@/app/[locale]/(public)/topics/_actions/createPost';
import { createPostWithAttachmentBase } from '@/app/[locale]/(public)/topics/_actions/createPostWithAttachmentBase';
import { parentPagePostRedirect } from '@/app/[locale]/(public)/topics/_lib/parent-page-redirects';

/** New top-level comment on an announcement (text, optionally with a game). */
export async function createAnnouncementPostWithAttachment(
  locale: string,
  slug: string,
  _prevState: CreatePostState,
  formData: FormData
): Promise<CreatePostState> {
  return createPostWithAttachmentBase({
    ...getAnnouncementPostParams(locale, slug, formData),
    redirectPath: parentPagePostRedirect(locale, ANNOUNCEMENT_TOPIC.urlSegment, slug),
  });
}
