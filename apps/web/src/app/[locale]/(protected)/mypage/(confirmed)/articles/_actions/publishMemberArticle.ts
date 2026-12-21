'use server';

import { publishMemberArticle as publishMemberArticleEntry } from '@/lib/articles/member-article-mutations';

/** Publish the saved version. Authentication and every check happen in the library call. */
export async function publishMemberArticle(
  id: string
): ReturnType<typeof publishMemberArticleEntry> {
  return publishMemberArticleEntry(id);
}
