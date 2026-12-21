'use server';

import { unpublishMemberArticle as unpublishMemberArticleEntry } from '@/lib/articles/member-article-mutations';

/** Take the article back to a draft. Authentication and every check happen in the library call. */
export async function unpublishMemberArticle(
  id: string
): ReturnType<typeof unpublishMemberArticleEntry> {
  return unpublishMemberArticleEntry(id);
}
