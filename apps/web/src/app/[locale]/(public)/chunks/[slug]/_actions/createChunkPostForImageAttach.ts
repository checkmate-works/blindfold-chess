'use server';

import { createPostForImageAttachBase } from '@/app/[locale]/(public)/topics/_actions/createPost';
import type { ImageAttachResult } from '@/app/[locale]/(public)/topics/_lib/image-attach-types';

import { getChunkPostParams } from '../../_lib/wrapper-config';

/**
 * Create-post entry point for the chunk topic's 2-step image flow.
 *
 * Mirrors `createChunkPostWithAttachment`'s topic spec (no feed item;
 * chunk comments are reply-equivalent) but returns the new post id so
 * the client can POST each selected image to `/api/posts/[id]/images`.
 */
export async function createChunkPostForImageAttach(
  locale: string,
  slug: string,
  formData: FormData
): Promise<ImageAttachResult> {
  return createPostForImageAttachBase(await getChunkPostParams(locale, slug, formData));
}
