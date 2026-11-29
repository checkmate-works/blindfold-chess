'use server';

import type { CreatePostState } from '@/app/[locale]/(public)/topics/_actions/createPost';
import { createPostBase } from '@/app/[locale]/(public)/topics/_actions/createPost';

import { chunkPostCreatedRedirect, getChunkPostParams } from '../../_lib/wrapper-config';

export async function createChunkPost(
  locale: string,
  slug: string,
  _prevState: CreatePostState,
  formData: FormData
): Promise<CreatePostState> {
  return createPostBase({
    ...(await getChunkPostParams(locale, slug, formData)),
    redirectPath: chunkPostCreatedRedirect(locale, slug),
  });
}
