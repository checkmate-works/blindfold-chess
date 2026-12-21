'use server';

import { deleteMemberArticle as deleteMemberArticleEntry } from '@/lib/articles/member-article-mutations';

/** Delete the article and its images. Authentication and every check happen in the library call. */
export async function deleteMemberArticle(id: string): ReturnType<typeof deleteMemberArticleEntry> {
  return deleteMemberArticleEntry(id);
}
