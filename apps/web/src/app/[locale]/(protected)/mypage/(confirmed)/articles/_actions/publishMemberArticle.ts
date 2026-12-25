'use server';

import { after } from 'next/server';

import { publishMemberArticle as publishMemberArticleEntry } from '@/lib/articles/member-article-mutations';
import { checkArticleTextNow } from '@/lib/content/check-unchecked-article-texts';

/**
 * Publish the saved version. Authentication and every check happen in the library call.
 *
 * After a successful publish the article's title, excerpt and body are
 * judged by the text check in the after-response work: a long article is
 * several calls to the service, which the author never waits for, and the
 * article is published whatever the check answers.
 */
export async function publishMemberArticle(
  id: string
): ReturnType<typeof publishMemberArticleEntry> {
  const result = await publishMemberArticleEntry(id);
  if ('success' in result) {
    after(() => checkArticleTextNow(id));
  }
  return result;
}
