'use server';

import { after } from 'next/server';

import { updateMemberArticle as updateMemberArticleEntry } from '@/lib/articles/member-article-mutations';
import { checkArticleTextNow } from '@/lib/content/check-unchecked-article-texts';

/**
 * Save the title and body. Authentication and every check happen in the library call.
 *
 * After a successful save the article is handed to the text check in the
 * after-response work. That judges it only when it is published and its text
 * changed, so saving a draft, which the editor does often, calls nothing.
 */
export async function updateMemberArticle(
  id: string,
  input: Parameters<typeof updateMemberArticleEntry>[1]
): ReturnType<typeof updateMemberArticleEntry> {
  const result = await updateMemberArticleEntry(id, input);
  if ('success' in result) {
    after(() => checkArticleTextNow(id));
  }
  return result;
}
