import { MEMBER_ARTICLE_TITLE_MAX_LENGTH } from '@blindfold-chess/features/mobile-api';

/**
 * Member Articles (会員記事) — the constants shared by the schema, the domain
 * layer under `src/lib/articles/` and the screens that read it.
 *
 * Imports nothing, so the schema (`src/lib/db/schema/articles.ts`) and client
 * components can both read it without pulling Drizzle or `server-only` along.
 */

/**
 * Who an `articles` row came from: `'editorial'` is written by an admin in
 * `/admin/articles`, `'member'` by a signed-in member from their own page.
 *
 * Kept as its own column rather than read off `author_id IS NULL`: a member's
 * article loses its author when the account is deleted (`ON DELETE SET NULL`),
 * and if a NULL author meant "editorial" that article would silently turn
 * into one of ours.
 */
export const ARTICLE_ORIGINS = ['editorial', 'member'] as const;

export type ArticleOrigin = (typeof ARTICLE_ORIGINS)[number];

/**
 * The `articles.status` of a member article taken down by an admin.
 *
 * The row is kept and only the status changes: `status` is a `varchar` with
 * no CHECK, and every public read decides visibility through
 * `publiclyVisibleArticle()` (`status = 'published'`), so a third value hides
 * the article everywhere without a new column or a second predicate to keep in
 * sync. Keeping the row also keeps the evidence a report was resolved
 * against. A `deleted_at` column was the alternative and was not taken for
 * that reason.
 *
 * The author can still delete a removed article, but can no longer edit,
 * publish or unpublish it.
 */
export const ARTICLE_STATUS_REMOVED = 'removed';

/** `feed_items.entity_type` of the row written when a member article is first published. */
export const ARTICLE_FEED_ENTITY_TYPE = 'article';

/** Longest member-article title, in characters after trimming. */
export const MEMBER_ARTICLE_TITLE_MAX = MEMBER_ARTICLE_TITLE_MAX_LENGTH;

/** Longest member-article body, counted in characters of its plain text. */
export const MEMBER_ARTICLE_TEXT_MAX = 50_000;

/**
 * Largest member-article body as stored: the UTF-8 byte length of
 * `JSON.stringify(contentJson)`. Bounds what the plain-text limit cannot see —
 * marks, attributes and empty nodes add bytes without adding text.
 */
export const MEMBER_ARTICLE_JSON_MAX_BYTES = 200_000;

/** Most images one member article may hold (rows in `article_images`). */
export const MAX_IMAGES_PER_MEMBER_ARTICLE = 20;

/** The sizes an article image may be shown at; an image without one is `large`. */
export const ARTICLE_IMAGE_SIZES = ['large', 'small'] as const;
export type ArticleImageSize = (typeof ARTICLE_IMAGE_SIZES)[number];

/** Where an article image may sit in the column; an image without one is centred. */
export const ARTICLE_IMAGE_ALIGNS = ['left', 'center', 'right'] as const;
export type ArticleImageAlign = (typeof ARTICLE_IMAGE_ALIGNS)[number];
