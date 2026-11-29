'use server';

import type { CreatePostState } from '@/app/[locale]/(public)/topics/_actions/createPost';
import { createPostWithAttachmentBase } from '@/app/[locale]/(public)/topics/_actions/createPostWithAttachmentBase';

import { chunkPostCreatedRedirect, getChunkPostParams } from '../../_lib/wrapper-config';

/**
 * Thin wrapper around `createPostWithAttachmentBase` (#84 step 2).
 *
 * The PGN parsing / Lichess auto-fetch / chess-core validation /
 * post_game_pgn_attachments INSERT are all handled by the shared
 * base. This wrapper only contributes the chunks-specific topic
 * spec and the FormData.
 */
export async function createChunkPostWithAttachment(
  locale: string,
  slug: string,
  _prevState: CreatePostState,
  formData: FormData
): Promise<CreatePostState> {
  return createPostWithAttachmentBase({
    ...(await getChunkPostParams(locale, slug, formData)),
    redirectPath: chunkPostCreatedRedirect(locale, slug),
  });
}
