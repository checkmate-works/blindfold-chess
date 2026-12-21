'use server';

import { updateMemberArticle as updateMemberArticleEntry } from '@/lib/articles/member-article-mutations';

/** Save the title and body. Authentication and every check happen in the library call. */
export async function updateMemberArticle(
  id: string,
  input: Parameters<typeof updateMemberArticleEntry>[1]
): ReturnType<typeof updateMemberArticleEntry> {
  return updateMemberArticleEntry(id, input);
}
