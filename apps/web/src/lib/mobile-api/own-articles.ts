/**
 * A member's own articles in the app (アプリでの自分の会員記事) — the list
 * of everything they wrote, one article for the editor, and the writes:
 * create, save, publish, unpublish and delete.
 *
 * The writes are the web's own cores (`…ForUser` in
 * `@/lib/articles/member-article-mutations`), so who may write, what a body
 * may hold, what publishing does to the feed and which pages are purged are
 * the web's to the letter. The route authenticates by the bearer token,
 * checks the ban and the profile, and charges the web's rate-limit budget
 * for the write; this module turns the app's blocks into the editor's
 * document (`article-draft-blocks.ts`) and the cores' error codes into
 * responses.
 *
 * After a save or a publish the route hands the article to the text check
 * in its after-response work, as the web's Server Actions do: what other
 * members' apps show of it waits for that verdict (`member-articles.ts`).
 */
import type { NextResponse } from 'next/server';

import { DEFAULT_LOCALE } from '@/config';
import { isPlainObject } from '@blindfold-chess/features/common';
import { isSupportedLocale } from '@blindfold-chess/features/locale';
import type {
  MobileOwnArticle,
  MobileOwnArticleStatus,
  MobileOwnArticleSummary,
  MobileOwnArticles,
} from '@blindfold-chess/features/mobile-api';
import { and, desc, eq } from 'drizzle-orm';
import 'server-only';

import { canWriteMemberArticles } from '@/lib/articles/access';
import { ARTICLE_STATUS_REMOVED } from '@/lib/articles/constants';
import {
  type MemberArticleError,
  createMemberArticleForUser,
  updateMemberArticleForUser,
} from '@/lib/articles/member-article-mutations';
import { ownMemberArticles } from '@/lib/articles/member-article-queries';
import { articleTextPassedSql, articles, db } from '@/lib/db';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { isValidUUID } from '@/lib/validations/uuid';

import { articleDocFromBlocks, toEditableArticleBlocks } from './article-draft-blocks';
import { mobileError } from './response';

type OwnRow = {
  id: string;
  slug: string;
  title: string;
  status: string | null;
  publishedAt: Date | null;
  updatedAt: Date;
  textPassed: boolean | null;
};

const OWN_COLUMNS = {
  id: articles.id,
  slug: articles.slug,
  title: articles.title,
  status: articles.status,
  publishedAt: articles.publishedAt,
  updatedAt: articles.updatedAt,
  textPassed: articleTextPassedSql(),
};

function toStatus(status: string | null): MobileOwnArticleStatus {
  if (status === 'published') return 'published';
  return status === ARTICLE_STATUS_REMOVED ? 'removed' : 'draft';
}

export function toMobileOwnArticleSummary(row: OwnRow): MobileOwnArticleSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    status: toStatus(row.status),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
    // SQL NULL for an article that was never judged.
    checked: row.textPassed === true,
  };
}

/** Everything `userId` wrote as a member, most recently changed first, and whether they may write. */
export async function listMobileOwnArticles(userId: string): Promise<MobileOwnArticles> {
  const rows = await db
    .select(OWN_COLUMNS)
    .from(articles)
    .where(ownMemberArticles(userId))
    .orderBy(desc(articles.updatedAt), desc(articles.id));
  return {
    canWrite: canWriteMemberArticles(userId),
    articles: rows.map(toMobileOwnArticleSummary),
  };
}

/** The member's own article `id` for the editor; `null` for anyone else's, an editorial one and a malformed id. */
export async function getMobileOwnArticle(
  userId: string,
  id: string
): Promise<MobileOwnArticle | null> {
  if (!isValidUUID(id)) return null;
  const [row] = await db
    .select({ ...OWN_COLUMNS, contentJson: articles.contentJson })
    .from(articles)
    .where(and(eq(articles.id, id), ownMemberArticles(userId)))
    .limit(1);
  if (!row) return null;
  return { ...toMobileOwnArticleSummary(row), blocks: toEditableArticleBlocks(row.contentJson) };
}

/** A save request's title and body as the web's core takes them, or `null` when it is not of that shape. */
export function readOwnArticleRequest(
  body: unknown
): { title: string; blocks: unknown; locale: string } | null {
  if (!isPlainObject(body)) return null;
  const { title, blocks, locale } = body;
  if (typeof title !== 'string' || !Array.isArray(blocks)) return null;
  return {
    title,
    blocks,
    locale: typeof locale === 'string' && isSupportedLocale(locale) ? locale : DEFAULT_LOCALE,
  };
}

type WriteInput = { title: string; blocks: unknown };

/** Starts a draft from the app's blocks. */
export async function createMobileOwnArticle(
  userId: string,
  input: WriteInput & { locale: string }
): Promise<{ success: true; id: string } | { error: MemberArticleError }> {
  const contentJson = articleDocFromBlocks(input.blocks);
  if (contentJson === null) return { error: 'invalidContent' };
  return createMemberArticleForUser(userId, {
    title: input.title,
    contentJson,
    locale: input.locale,
  });
}

/** Saves the app's blocks as the body of the member's own article. */
export async function saveMobileOwnArticle(
  userId: string,
  id: string,
  input: WriteInput
): Promise<{ success: true } | { error: MemberArticleError }> {
  const contentJson = articleDocFromBlocks(input.blocks);
  if (contentJson === null) return { error: 'invalidContent' };
  return updateMemberArticleForUser(userId, id, { title: input.title, contentJson });
}

/**
 * A refused write as the app reads it. Someone else's article is `notFound`
 * like a missing one: the app names an article by an id it was sent, so
 * there is nothing to tell apart. The guard's own codes never reach here
 * (the route's authorization answered them).
 */
export function ownArticleRefusal(error: MemberArticleError): NextResponse {
  switch (error) {
    case 'invalidTitle':
    case 'invalidContent':
      return mobileError(error, 422);
    case 'notAvailable':
      return mobileError(error, 403);
    case TERMS_ACCEPTANCE_REQUIRED_ERROR:
      return mobileError('termsAcceptanceRequired', 403);
    case 'removedByModeration':
      return mobileError(error, 409);
    case 'notFound':
    case 'unauthorized':
      return mobileError('notFound', 404);
    case 'banned':
    case 'profileRequired':
      return mobileError(error, 403);
    case 'rateLimited':
      return mobileError(error, 429);
    case 'signInRequired':
      return mobileError('unauthorized', 401);
  }
}
