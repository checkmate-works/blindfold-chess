'use server';

import { createMemberArticle as createMemberArticleEntry } from '@/lib/articles/member-article-mutations';

/** Start a draft. Authentication and every check happen in the library call. */
export async function createMemberArticle(
  input: Parameters<typeof createMemberArticleEntry>[0]
): ReturnType<typeof createMemberArticleEntry> {
  return createMemberArticleEntry(input);
}
