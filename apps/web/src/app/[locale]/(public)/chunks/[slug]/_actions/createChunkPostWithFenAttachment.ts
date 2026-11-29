'use server';

import type { CreatePostState } from '@/app/[locale]/(public)/topics/_actions/createPost';
import { createPostWithFenAttachmentBase } from '@/app/[locale]/(public)/topics/_actions/createPostWithFenAttachmentBase';

import { chunkPostCreatedRedirect, getChunkPostParams } from '../../_lib/wrapper-config';

/**
 * Thin wrapper around `createPostWithFenAttachmentBase` (#84 step 2).
 *
 * FEN validation / sanitisation / post_fen_attachments INSERT /
 * SQLSTATE mapping are all handled by the shared base. This wrapper
 * only contributes the chunks-specific topic spec.
 */
export async function createChunkPostWithFenAttachment(
  locale: string,
  slug: string,
  _prevState: CreatePostState,
  formData: FormData
): Promise<CreatePostState> {
  return createPostWithFenAttachmentBase({
    ...(await getChunkPostParams(locale, slug, formData)),
    redirectPath: chunkPostCreatedRedirect(locale, slug),
  });
}
