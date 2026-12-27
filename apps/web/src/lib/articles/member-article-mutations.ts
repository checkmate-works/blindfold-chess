import { ARTICLE_IMAGES_BUCKET } from '@/app/api/admin/articles/[id]/images/image-validation';
import { assertSupportedLocale } from '@/i18n/assertSupportedLocale';
import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import 'server-only';

import type { ActionResult } from '@/lib/action-types';
import { authenticateAndGuard, authenticateGuardAndRequireProfile } from '@/lib/auth';
import { articleImages, articles, db, feedItems } from '@/lib/db';
import { isUniqueViolation } from '@/lib/db/extract-pg-error-code';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { logModerationAction } from '@/lib/moderation/audit';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { createAdminClient } from '@/lib/supabase/admin';
import { removeStorageObjectsBestEffort } from '@/lib/supabase/remove-best-effort';
import { isValidUUID } from '@/lib/validations/uuid';

import { canWriteMemberArticles } from './access';
import {
  ARTICLE_FEED_ENTITY_TYPE,
  ARTICLE_STATUS_REMOVED,
  MEMBER_ARTICLE_TITLE_MAX,
} from './constants';
import { countCharacters, validateMemberArticleContent } from './content-validation';
import { ownMemberArticles } from './member-article-queries';
import { revalidateMemberArticlePages } from './revalidate';
import { generateMemberArticleSlug } from './slug';

/**
 * Member Articles (会員記事) — the write side: create, save, publish,
 * unpublish and delete by the author, deletion on account removal, and the
 * admin takedown. Every rule about who may change a member article, and how,
 * lives here; the Server Actions and route handlers are thin wrappers.
 *
 * @design Guards, in order
 * Create: auth + ban + rate limit + completed profile, then the writer
 * allow-list (`canWriteMemberArticles`), then the current terms. A provisional
 * member (no profile row) would author an article shown as "(deleted user)".
 * Save, publish and unpublish: auth + ban + rate limit, the allow-list (not
 * for unpublish), then the current terms. Delete: auth + ban + rate limit
 * only.
 * Unpublish and delete skip the allow-list, and delete skips the terms, so a
 * member taken off the list (or who has not accepted new terms) can still take
 * their own article down.
 *
 * @design Ownership
 * A missing row, or an editorial row, is `notFound`: a member must not learn
 * that an editorial article id exists. A member article of someone else is
 * `unauthorized`. A row an admin removed (`status = 'removed'`) is
 * `removedByModeration` for save, publish and unpublish; the author may still
 * delete it.
 *
 * @design What a member can set
 * The title and the body. The slug, locale, origin and author are fixed at
 * creation; `pinnedAt`, `categoryId`, `icon` and `description` are editorial
 * and always stay NULL. The plain text (`content`) and the excerpt are derived
 * from the validated body on the server.
 *
 * @design One core, two entry points
 * Each write the author makes is a pair: the function the web's Server
 * Actions call, which authenticates by the cookie session, checks the ban
 * and charges the rate limit, and its `…ForUser` core, which holds every
 * rule after that. The mobile API calls the cores once it has done the same
 * three things with the bearer token (`@/lib/mobile-api/own-articles.ts`),
 * so the two cannot drift apart on what may be written. Creating also
 * requires a completed profile, which each entry point checks itself. The
 * cores take the member as an argument, so they must never be exported from
 * a `'use server'` file, where a browser could call them as anyone.
 *
 * @design Public pages
 * The detail page is prerendered, so every change to an article that is
 * published at that moment (save, unpublish, delete, takedown), and every
 * publish, purges it with `revalidateMemberArticlePages`.
 */

/** Every error code the member article writes can return. */
export type MemberArticleError =
  | 'signInRequired'
  | 'banned'
  | 'rateLimited'
  | 'profileRequired'
  | 'moderation.termsAcceptanceRequired'
  | 'notAvailable'
  | 'invalidTitle'
  | 'invalidContent'
  | 'notFound'
  | 'unauthorized'
  | 'removedByModeration';

/** The success payload of the writes that return nothing but success. */
// oxlint-disable-next-line typescript/no-empty-object-type -- the same empty payload ActionResult defaults to
type NoPayload = {};

/** What a new member article is started from. */
export type NewMemberArticleInput = { title: string; contentJson: unknown; locale: string };

/** First characters of the plain text kept as the excerpt shown on lists. */
const EXCERPT_LENGTH = 160;

const ARTICLE_STATUS_DRAFT = 'draft';
const ARTICLE_STATUS_PUBLISHED = 'published';

/** Prefix of the warning logged when an image file outlives its row. */
const STORAGE_CLEANUP_LOG_PREFIX = 'article-images: orphan file left in storage';

type MemberArticleRow = {
  id: string;
  slug: string;
  title: string;
  status: string | null;
  origin: string;
  authorId: string | null;
  publishedAt: Date | null;
  contentJson: unknown;
};

type ErrorResult = { error: MemberArticleError };

async function loadArticle(id: string): Promise<MemberArticleRow | null> {
  // A malformed id would make PostgreSQL throw on the uuid cast; to the
  // member it is simply an article that does not exist.
  if (!isValidUUID(id)) return null;
  const [row] = await db
    .select({
      id: articles.id,
      slug: articles.slug,
      title: articles.title,
      status: articles.status,
      origin: articles.origin,
      authorId: articles.authorId,
      publishedAt: articles.publishedAt,
      contentJson: articles.contentJson,
    })
    .from(articles)
    .where(eq(articles.id, id))
    .limit(1);
  return row ?? null;
}

/**
 * The member's own member article, or the error that says why not. Editorial
 * rows answer `notFound` like missing ones.
 */
async function loadOwnedArticle(
  id: string,
  userId: string
): Promise<{ article: MemberArticleRow } | ErrorResult> {
  const article = await loadArticle(id);
  if (!article || article.origin !== 'member') return { error: 'notFound' };
  if (article.authorId !== userId) return { error: 'unauthorized' };
  return { article };
}

/**
 * The member's own article for save, publish and unpublish: the current terms
 * first, then the article, which must not have been removed by moderation.
 * Deleting takes neither condition and uses {@link loadOwnedArticle}.
 */
async function loadEditableArticle(
  id: string,
  userId: string
): Promise<{ article: MemberArticleRow } | ErrorResult> {
  const termsError = await requireCurrentTermsAcceptance(userId);
  if (termsError) return termsError;

  const loaded = await loadOwnedArticle(id, userId);
  if ('error' in loaded) return loaded;
  if (loaded.article.status === ARTICLE_STATUS_REMOVED) return { error: 'removedByModeration' };
  return loaded;
}

/** The write's own guard against a takedown that lands between the read and the write. */
function ownedEditableArticle(id: string, userId: string) {
  return and(
    eq(articles.id, id),
    ownMemberArticles(userId),
    ne(articles.status, ARTICLE_STATUS_REMOVED)
  );
}

/** The trimmed title when it has 1 to `MEMBER_ARTICLE_TITLE_MAX` characters, else null. */
function normalizeTitle(title: unknown): string | null {
  if (typeof title !== 'string') return null;
  const trimmed = title.trim();
  const length = countCharacters(trimmed);
  return length >= 1 && length <= MEMBER_ARTICLE_TITLE_MAX ? trimmed : null;
}

function buildExcerpt(plainText: string): string | null {
  const excerpt = Array.from(plainText).slice(0, EXCERPT_LENGTH).join('').trim();
  return excerpt.length > 0 ? excerpt : null;
}

/** The image URLs a body of this article may show: its own uploads. */
async function loadAllowedImageUrls(articleId: string): Promise<Set<string>> {
  const rows = await db
    .select({ publicUrl: articleImages.publicUrl })
    .from(articleImages)
    .where(eq(articleImages.articleId, articleId));
  return new Set(rows.map((row) => row.publicUrl));
}

/** The body columns written on every save, derived from the validated JSON. */
function buildBodyColumns(contentJson: unknown, allowedImageUrls: ReadonlySet<string>) {
  const validated = validateMemberArticleContent(contentJson, { allowedImageUrls });
  if (!validated.ok) return null;
  return {
    contentJson: validated.doc,
    content: validated.plainText,
    contentFormat: 'tiptap_json',
    excerpt: buildExcerpt(validated.plainText),
  };
}

/**
 * Delete member articles and everything hanging off them, shared by the
 * author's delete and account removal.
 *
 * `article_images` (and tags, practice modules) go with the row through FK
 * CASCADE; the feed rows that announced the articles are deleted here because
 * `feed_items.entity_id` has no FK. The image files are removed after the
 * transaction commits, best effort: the rows are already gone, so a failed
 * remove leaves an orphaned file, never a broken article.
 */
async function deleteArticlesAndImages(articleIds: string[]): Promise<void> {
  if (articleIds.length === 0) return;

  const storagePaths = await db.transaction(async (tx) => {
    const images = await tx
      .select({ storagePath: articleImages.storagePath })
      .from(articleImages)
      .where(inArray(articleImages.articleId, articleIds));

    await tx
      .delete(feedItems)
      .where(
        and(
          eq(feedItems.entityType, ARTICLE_FEED_ENTITY_TYPE),
          inArray(feedItems.entityId, articleIds)
        )
      );

    await tx
      .delete(articles)
      .where(and(inArray(articles.id, articleIds), eq(articles.origin, 'member')));

    return images.map((image) => image.storagePath);
  });

  if (storagePaths.length > 0) {
    await removeStorageObjectsBestEffort(
      // Created inside a promise so a client that fails to build is absorbed
      // like a failed remove instead of throwing after the rows are gone.
      Promise.resolve().then(() => createAdminClient()),
      ARTICLE_IMAGES_BUCKET,
      storagePaths,
      STORAGE_CLEANUP_LOG_PREFIX,
      { articleIds }
    );
  }
}

/**
 * Start a member article as a draft. The slug is generated here (see
 * `generateMemberArticleSlug`); on the rare collision with an existing
 * `(slug, locale)` it is generated once more and the insert retried.
 * A new article has no uploads yet, so its body may not contain images.
 */
export async function createMemberArticle(
  input: NewMemberArticleInput
): Promise<ActionResult<{ id: string }, MemberArticleError>> {
  const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.createMemberArticle);
  if ('error' in guardResult) {
    // The guard's codes are a subset of MemberArticleError (auth, ban, rate
    // limit, profile); its signature only widens them to string.
    return { error: guardResult.error as MemberArticleError };
  }
  return createMemberArticleForUser(guardResult.user.id, input);
}

/** {@link createMemberArticle} for a member the entry point authenticated (see the module's entry-point note). */
export async function createMemberArticleForUser(
  userId: string,
  input: NewMemberArticleInput
): Promise<ActionResult<{ id: string }, MemberArticleError>> {
  if (!canWriteMemberArticles(userId)) return { error: 'notAvailable' };

  const termsError = await requireCurrentTermsAcceptance(userId);
  if (termsError) return termsError;

  const { locale } = input;
  assertSupportedLocale(locale);

  const title = normalizeTitle(input.title);
  if (title === null) return { error: 'invalidTitle' };

  const body = buildBodyColumns(input.contentJson, new Set());
  if (body === null) return { error: 'invalidContent' };

  const insertWithSlug = async (slug: string) => {
    const [row] = await db
      .insert(articles)
      .values({
        slug,
        locale,
        title,
        ...body,
        status: ARTICLE_STATUS_DRAFT,
        origin: 'member',
        authorId: userId,
        description: null,
        categoryId: null,
        icon: null,
        pinnedAt: null,
        publishedAt: null,
      })
      .returning({ id: articles.id });
    return row;
  };

  let created: { id: string };
  try {
    created = await insertWithSlug(generateMemberArticleSlug());
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    created = await insertWithSlug(generateMemberArticleSlug());
  }

  return { success: true, id: created.id };
}

/** Save the title and body of the member's own article, in any status but `removed`. */
export async function updateMemberArticle(
  id: string,
  input: { title: string; contentJson: unknown }
): Promise<ActionResult<NoPayload, MemberArticleError>> {
  const guardResult = await authenticateAndGuard(RATE_LIMITS.updateMemberArticle);
  if ('error' in guardResult) return { error: guardResult.error };
  return updateMemberArticleForUser(guardResult.user.id, id, input);
}

/** {@link updateMemberArticle} for a member the entry point authenticated. */
export async function updateMemberArticleForUser(
  userId: string,
  id: string,
  input: { title: string; contentJson: unknown }
): Promise<ActionResult<NoPayload, MemberArticleError>> {
  if (!canWriteMemberArticles(userId)) return { error: 'notAvailable' };

  const loaded = await loadEditableArticle(id, userId);
  if ('error' in loaded) return loaded;
  const { article } = loaded;

  const title = normalizeTitle(input.title);
  if (title === null) return { error: 'invalidTitle' };

  const body = buildBodyColumns(input.contentJson, await loadAllowedImageUrls(article.id));
  if (body === null) return { error: 'invalidContent' };

  await db
    .update(articles)
    .set({ title, ...body, updatedAt: new Date() })
    .where(ownedEditableArticle(article.id, userId));

  if (article.status === ARTICLE_STATUS_PUBLISHED) {
    revalidateMemberArticlePages(article.slug);
  }
  return { success: true };
}

/**
 * Publish the member's own article. The stored title and body are validated
 * again (they may predate a rule, or an image they show may have been
 * deleted), and an empty body is refused.
 *
 * `published_at` is set on the first publish only and kept through later
 * unpublish / republish cycles. The feed row announcing the article is
 * written in the same transaction, on that first publish only, so
 * republishing never announces it twice. The feed row is never deleted on
 * unpublish or takedown: the feed's readers decide at read time whether the
 * article is still visible.
 */
export async function publishMemberArticle(
  id: string
): Promise<ActionResult<{ slug: string }, MemberArticleError>> {
  const guardResult = await authenticateAndGuard(RATE_LIMITS.updateMemberArticle);
  if ('error' in guardResult) return { error: guardResult.error };
  return publishMemberArticleForUser(guardResult.user.id, id);
}

/** {@link publishMemberArticle} for a member the entry point authenticated. */
export async function publishMemberArticleForUser(
  userId: string,
  id: string
): Promise<ActionResult<{ slug: string }, MemberArticleError>> {
  if (!canWriteMemberArticles(userId)) return { error: 'notAvailable' };

  const loaded = await loadEditableArticle(id, userId);
  if ('error' in loaded) return loaded;
  const { article } = loaded;

  if (normalizeTitle(article.title) === null) return { error: 'invalidTitle' };

  const body = buildBodyColumns(article.contentJson, await loadAllowedImageUrls(article.id));
  if (body === null || body.content.length === 0) return { error: 'invalidContent' };

  const now = new Date();
  await db.transaction(async (tx) => {
    // Claims the first publish atomically: only the call that finds
    // `published_at` still NULL gets a row back, so two racing publishes
    // cannot both write a feed row.
    const firstPublish = await tx
      .update(articles)
      .set({ publishedAt: now })
      .where(and(ownedEditableArticle(article.id, userId), isNull(articles.publishedAt)))
      .returning({ id: articles.id });

    await tx
      .update(articles)
      .set({ status: ARTICLE_STATUS_PUBLISHED })
      .where(ownedEditableArticle(article.id, userId));

    if (firstPublish.length > 0) {
      await tx.insert(feedItems).values({
        entityType: ARTICLE_FEED_ENTITY_TYPE,
        entityId: article.id,
        actorId: userId,
        metadata: { slug: article.slug },
      });
    }
  });

  revalidateMemberArticlePages(article.slug);
  return { success: true, slug: article.slug };
}

/**
 * Take the member's own article back to draft. `published_at` is kept, so a
 * later republish keeps its original date and writes no second feed row.
 * Not gated on the writer allow-list (see the module's guard notes).
 */
export async function unpublishMemberArticle(
  id: string
): Promise<ActionResult<NoPayload, MemberArticleError>> {
  const guardResult = await authenticateAndGuard(RATE_LIMITS.updateMemberArticle);
  if ('error' in guardResult) return { error: guardResult.error };
  return unpublishMemberArticleForUser(guardResult.user.id, id);
}

/** {@link unpublishMemberArticle} for a member the entry point authenticated. */
export async function unpublishMemberArticleForUser(
  userId: string,
  id: string
): Promise<ActionResult<NoPayload, MemberArticleError>> {
  const loaded = await loadEditableArticle(id, userId);
  if ('error' in loaded) return loaded;
  const { article } = loaded;

  await db
    .update(articles)
    .set({ status: ARTICLE_STATUS_DRAFT })
    .where(ownedEditableArticle(article.id, userId));

  if (article.status === ARTICLE_STATUS_PUBLISHED) {
    revalidateMemberArticlePages(article.slug);
  }
  return { success: true };
}

/**
 * Delete the member's own article for good, in any status including
 * `removed`. Not gated on the writer allow-list or the terms, so a member can
 * always take their own article down.
 */
export async function deleteMemberArticle(
  id: string
): Promise<ActionResult<NoPayload, MemberArticleError>> {
  const guardResult = await authenticateAndGuard(RATE_LIMITS.deleteMemberArticle);
  if ('error' in guardResult) return { error: guardResult.error };
  return deleteMemberArticleForUser(guardResult.user.id, id);
}

/** {@link deleteMemberArticle} for a member the entry point authenticated. */
export async function deleteMemberArticleForUser(
  userId: string,
  id: string
): Promise<ActionResult<NoPayload, MemberArticleError>> {
  const loaded = await loadOwnedArticle(id, userId);
  if ('error' in loaded) return loaded;
  const { article } = loaded;

  await deleteArticlesAndImages([article.id]);

  if (article.status === ARTICLE_STATUS_PUBLISHED) {
    revalidateMemberArticlePages(article.slug);
  }
  return { success: true };
}

/**
 * Delete a member's articles as part of removing their account. Does not
 * authenticate: the account deletion flow has already established who is
 * leaving.
 *
 * `'drafts'` deletes only `status = 'draft'` rows (nobody else can see them,
 * so nothing is lost); published and removed articles stay, and lose their
 * author when the account row goes (`ON DELETE SET NULL`). `'all'` deletes
 * every member article of the user.
 *
 * Idempotent: it deletes whatever matches when it runs, so a retry after a
 * partial failure finishes the job, and a second run finds nothing. Throws on
 * a database failure, which is what lets the caller abort the account
 * deletion and leave it retryable.
 */
export async function deleteMemberArticlesOfUser(
  userId: string,
  scope: 'drafts' | 'all'
): Promise<void> {
  const conditions = [ownMemberArticles(userId)];
  if (scope === 'drafts') conditions.push(eq(articles.status, ARTICLE_STATUS_DRAFT));

  const rows = await db
    .select({ id: articles.id, slug: articles.slug, status: articles.status })
    .from(articles)
    .where(and(...conditions));
  if (rows.length === 0) return;

  await deleteArticlesAndImages(rows.map((row) => row.id));

  const publishedSlugs = rows
    .filter((row) => row.status === ARTICLE_STATUS_PUBLISHED)
    .map((row) => row.slug);
  if (publishedSlugs.length > 0) {
    revalidateMemberArticlePages(...publishedSlugs);
  }
}

/**
 * Take a member article down: set its status to `removed` and write the audit
 * row, in one transaction. The row is kept (see `ARTICLE_STATUS_REMOVED`).
 *
 * The caller has already checked that `actorId` is an admin and validated
 * `reason`, and resolved `ipAddress` outside any transaction. An editorial
 * article, a missing one and one already removed are all `notFound`: there is
 * nothing for this action to do on them, and a second takedown must not write
 * a second audit row.
 */
export async function removeMemberArticleByModerator(input: {
  articleId: string;
  actorId: string;
  reason: string;
  ipAddress: string | null;
}): Promise<{ ok: true; slug: string } | { ok: false; error: 'notFound' }> {
  const article = await loadArticle(input.articleId);
  if (!article || article.origin !== 'member' || article.status === ARTICLE_STATUS_REMOVED) {
    return { ok: false, error: 'notFound' };
  }

  const removed = await db.transaction(async (tx) => {
    const updated = await tx
      .update(articles)
      .set({ status: ARTICLE_STATUS_REMOVED })
      .where(
        and(
          eq(articles.id, article.id),
          eq(articles.origin, 'member'),
          ne(articles.status, ARTICLE_STATUS_REMOVED)
        )
      )
      .returning({ id: articles.id });
    // Another admin removed it between the read and this write.
    if (updated.length === 0) return false;

    await logModerationAction(tx, {
      actorId: input.actorId,
      action: 'remove_article',
      targetType: 'article',
      targetId: article.id,
      reason: input.reason,
      ipAddress: input.ipAddress,
      metadata: { slug: article.slug, title: article.title, authorId: article.authorId },
    });
    return true;
  });
  if (!removed) return { ok: false, error: 'notFound' };

  if (article.status === ARTICLE_STATUS_PUBLISHED) {
    revalidateMemberArticlePages(article.slug);
  }
  return { ok: true, slug: article.slug };
}
