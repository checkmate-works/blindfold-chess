'use server';

import { getAnnouncementPostParams } from '@/app/[locale]/(public)/announcements/[slug]/_lib/comment-topic';
import { createPostForImageAttachBase } from '@/app/[locale]/(public)/topics/_actions/createPost';
import type { ImageAttachResult } from '@/app/[locale]/(public)/topics/_lib/image-attach-types';

/**
 * Create-post entry point for the announcement thread's two-step image flow.
 * Mirrors `createAnnouncementPostWithAttachment`'s topic spec.
 */
export async function createAnnouncementPostForImageAttach(
  locale: string,
  slug: string,
  formData: FormData
): Promise<ImageAttachResult> {
  return createPostForImageAttachBase(getAnnouncementPostParams(locale, slug, formData));
}
