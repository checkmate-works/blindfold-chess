// Auto-split from schema/tables.ts on 2026-05-27. Per-domain
// schema slice — articles.
//
// Editorial content: article categories, articles, images, tags, article ↔ tag
// join, article-embedded practice modules, and announcements (the long-form
// announcement system shown in the public 'Announcements' page).
import { type SQL, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import type { ArticleOrigin } from '@/lib/articles/constants';

import { createdAtOnly, localeColumn, timestamps } from './columns';

// Article Categories
export const articleCategories = pgTable('article_categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: varchar('slug', { length: 100 }).unique().notNull(),
  displayOrder: integer('display_order').notNull().default(0),
  ...createdAtOnly,
});

export type ArticleCategory = typeof articleCategories.$inferSelect;
export type NewArticleCategory = typeof articleCategories.$inferInsert;

// Article Category Translations
export const articleCategoryTranslations = pgTable(
  'article_category_translations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => articleCategories.id, { onDelete: 'cascade' }),
    locale: localeColumn(), // BCP 47
    name: varchar('name', { length: 100 }).notNull(),
    ...timestamps,
  },
  (table) => [unique('uq_category_translation_locale').on(table.categoryId, table.locale)]
);

export type ArticleCategoryTranslation = typeof articleCategoryTranslations.$inferSelect;
export type NewArticleCategoryTranslation = typeof articleCategoryTranslations.$inferInsert;

/**
 * Articles: the editorial articles admins write in `/admin/articles`, and the
 * member articles (会員記事) members write from their own page. Both share the
 * table, the public detail page `/[locale]/articles/[slug]`, `article_images`
 * and the Tiptap renderer.
 *
 * @design `origin` and `author_id`
 * `origin` (`'editorial'` | `'member'`) says who wrote the row; `author_id` is
 * the member who did, and is NULL on every editorial article. The two are
 * separate columns because `author_id` references `auth.users` with
 * `ON DELETE SET NULL` (a deleted member's published article stays up,
 * anonymised, like their games, chunks and posts): if a NULL author were what
 * marked an article editorial, that article would turn into one of ours the
 * moment its author left. The CHECK `articles_member_author` keeps the one
 * direction that must hold — only a member article has an author.
 * A separate table for member articles was not taken: it would duplicate the
 * public page, the image table and the renderer.
 *
 * @design `status`
 * `'draft'` and `'published'`, plus `'removed'` for a member article an admin
 * took down (`ARTICLE_STATUS_REMOVED`). A removed row is kept: visibility is
 * decided only by `publiclyVisibleArticle()` (`status = 'published'`), so the
 * extra value hides it with no new column, and the row stays as the evidence
 * a report was resolved against.
 *
 * The slug's uniqueness is per `(slug, locale)` across both origins; member
 * slugs are server-generated random hex so a member cannot claim an
 * editorial URL.
 */
export const articles = pgTable(
  'articles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: varchar('slug', { length: 255 }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    excerpt: text('excerpt'),
    description: text('description'),
    content: text('content').notNull(),
    contentJson: jsonb('content_json'),
    contentFormat: varchar('content_format', { length: 20 }).notNull().default('markdown'),
    locale: localeColumn(), // BCP 47
    status: varchar('status', { length: 20 }).default('draft'),
    categoryId: uuid('category_id').references(() => articleCategories.id),
    displayOrder: integer('display_order').notNull().default(0),
    icon: varchar('icon', { length: 10 }),
    pinnedAt: timestamp('pinned_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    // references auth.users — FK defined in custom SQL (ON DELETE SET NULL).
    authorId: uuid('author_id'),
    origin: varchar('origin', { length: 20 }).$type<ArticleOrigin>().notNull().default('editorial'),

    // --- Text check of a member article's title, excerpt and body ---
    /**
     * The SHA-256 (lowercase hex) of the text the text check last judged,
     * `articleTextSql()`, and what it found (`content_check_verdict`:
     * `'passed'` or `'flagged'`). Same types and meaning as the `games` and
     * `topic_posts` columns of the same names. An article's text counts as
     * checked only when `articleTextPassedSql()` holds. Both `null` means
     * never checked.
     *
     * @design Member articles only
     * The check judges published member articles (`origin = 'member'`), which
     * anyone allowed to write can publish without review. An editorial
     * article is written by an admin, so its four columns stay `null` for
     * good; the columns are on the shared table because member and editorial
     * articles share it.
     *
     * @design The verdict is bound to the text it was made for
     * No write path resets these columns. Saving a published article rewrites
     * its title, excerpt and body; the hash then no longer matches and the
     * article is unchecked on its own until the new text is judged. The hash
     * is computed by Postgres both when it is written and when it is
     * compared, over the same expression.
     *
     * @design Judged after the write, never during it
     * Publishing and saving do not wait for the check, which for a long body
     * is several calls to an external service. The article is judged right
     * after the response, with the cron behind it
     * (`check-unchecked-article-texts.ts`).
     *
     * @design Never sent to visitors
     * The public article pages select {@link PUBLIC_ARTICLE_COLUMNS}, which
     * leaves all four columns out: the verdict and the categories are a
     * classifier's judgement about a member's writing, kept for the
     * moderators.
     *
     * To re-judge every member article under a new policy, write a migration
     * that sets both columns back to `NULL`. No index: the unchecked rows are
     * a short queue the cron drains.
     */
    contentCheckHash: varchar('content_check_hash', { length: 64 }),
    contentCheckVerdict: varchar('content_check_verdict', { length: 16 }),
    /**
     * The categories the text check flagged the article for
     * (`TextCheckCategory` names, e.g. `INSULTS`), for the moderator who
     * decides about it. Written in the same UPDATE as the verdict, with a
     * value only for `'flagged'`. For a body judged in several pieces they
     * are the categories of the first piece that was flagged; the pieces
     * after it were not judged.
     */
    contentCheckCategories: text('content_check_categories').array(),
    /**
     * When the text check last failed to judge this article; `null` when it
     * has not failed since its last verdict. The check skips the article for
     * `TEXT_CHECK_RETRY_AFTER_HOURS` after a failure: every attempt spends
     * the check's daily budget, up to about 55 units for one article.
     */
    contentCheckFailedAt: timestamp('content_check_failed_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    unique('uq_articles_slug_locale').on(table.slug, table.locale),
    index('idx_articles_category').on(table.categoryId),
    index('idx_articles_author').on(table.authorId),
    check('articles_member_author', sql`origin = 'member' OR author_id IS NULL`),
    check(
      'articles_chk_content_check_verdict',
      sql`${table.contentCheckVerdict} IN ('passed', 'flagged')`
    ),
  ]
);

export type Article = typeof articles.$inferSelect;
export type NewArticle = typeof articles.$inferInsert;

/**
 * The `articles` columns a public page may read: every column but the text
 * check's own (`content_check_*`). A query whose articles are shown to
 * visitors selects these, never the whole table.
 *
 * @design The check's columns never reach a visitor
 * An article read for a public page is handed on to components, structured
 * data and caches (`unstable_cache` stores the whole value it is given), so
 * whatever the query selects can end up in a page's payload. The verdict and
 * the categories are a classifier's judgement about a member's writing, kept
 * for the moderators; sending them along would publish that judgement beside
 * the article.
 *
 * The columns are listed one by one rather than taken from the table minus
 * the check's, so a column added to `articles` later stays private until
 * someone decides here that visitors may have it.
 */
export const PUBLIC_ARTICLE_COLUMNS = {
  id: articles.id,
  slug: articles.slug,
  title: articles.title,
  excerpt: articles.excerpt,
  description: articles.description,
  content: articles.content,
  contentJson: articles.contentJson,
  contentFormat: articles.contentFormat,
  locale: articles.locale,
  status: articles.status,
  categoryId: articles.categoryId,
  displayOrder: articles.displayOrder,
  icon: articles.icon,
  pinnedAt: articles.pinnedAt,
  publishedAt: articles.publishedAt,
  authorId: articles.authorId,
  origin: articles.origin,
  createdAt: articles.createdAt,
  updatedAt: articles.updatedAt,
} as const;

/** The text check's own columns, by their name prefix so that a new one is covered. */
type ArticleCheckColumn = Extract<keyof Article, `contentCheck${string}`>;

/**
 * An article as {@link PUBLIC_ARTICLE_COLUMNS} selects it, the only shape a
 * public page may pass on. The check's columns are declared as absent, not
 * merely left out: TypeScript accepts an object with extra properties, so
 * without that a whole {@link Article} would still pass as one of these and
 * take the verdict with it.
 */
export type PublicArticle = Pick<Article, keyof typeof PUBLIC_ARTICLE_COLUMNS> & {
  [Column in ArticleCheckColumn]?: never;
};

/**
 * SQL: the text of an article that the text check judges — the title, a
 * newline, the excerpt (empty when there is none), a newline, then the body's
 * plain text (`content`). What is judged, what is hashed
 * ({@link articleTextHashSql}) and what is compared before a verdict is
 * written are this one expression.
 *
 * @design `content`, not `content_json`
 * A member article is stored twice: `content_json`, the Tiptap document the
 * public page renders, and `content`, the plain text of that same document.
 * Both are written by one UPDATE from one validated document
 * (`validateMemberArticleContent`, which rebuilds the plain text on the
 * server and never takes it from the client), so `content` is exactly the
 * words a reader is shown, in reading order, without the JSON's keys and
 * attributes, which would cost budget and mean nothing to a text classifier.
 * What `content` leaves out is not prose: link targets and embed URLs, which
 * the write path restricts by scheme and host instead.
 *
 * @design The excerpt is judged although it repeats the body
 * A member article's excerpt is the first 160 characters of `content`. It is
 * a column of its own and is what lists show, so it is part of the judged
 * text: the verdict then covers every member-written column a reader sees,
 * whatever later decides how an excerpt is made, for at most one more text
 * unit per article.
 */
export const articleTextSql = (): SQL<string> =>
  sql<string>`(${articles.title} || E'\\n' || coalesce(${articles.excerpt}, '') || E'\\n' || ${articles.content})`;

/**
 * SQL: the SHA-256 (hex) of the article's current {@link articleTextSql}, as
 * Postgres computes it; the value to store in `content_check_hash` and to
 * compare it against.
 */
export const articleTextHashSql = (): SQL<string> =>
  sql<string>`encode(sha256(convert_to(${articleTextSql()}, 'UTF8')), 'hex')`;

/**
 * SQL: the article's current title, excerpt and body were judged `passed`.
 * False for a flagged article, a never-checked one, and one saved since its
 * check (its hash no longer matches).
 */
export const articleTextPassedSql = (): SQL<boolean> =>
  sql<boolean>`(${articles.contentCheckVerdict} = 'passed' and ${articles.contentCheckHash} = ${articleTextHashSql()})`;

// Article Images (intermediate table for Supabase Storage managed images)
export const articleImages = pgTable(
  'article_images',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    articleId: uuid('article_id')
      .notNull()
      .references(() => articles.id, { onDelete: 'cascade' }),
    storagePath: varchar('storage_path', { length: 1024 }).notNull(),
    publicUrl: varchar('public_url', { length: 2048 }).notNull(),
    altText: varchar('alt_text', { length: 255 }),
    contentType: varchar('content_type', { length: 50 }).notNull(),
    fileSize: integer('file_size').notNull(),
    ...createdAtOnly,
  },
  (table) => [index('idx_article_images_article').on(table.articleId)]
);

export type ArticleImage = typeof articleImages.$inferSelect;
export type NewArticleImage = typeof articleImages.$inferInsert;

// Tags
export const tags = pgTable('tags', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: varchar('slug', { length: 100 }).unique().notNull(),
  ...createdAtOnly,
});

export type Tag = typeof tags.$inferSelect;
export type NewTag = typeof tags.$inferInsert;

// Article Tags (junction table)
export const articleTags = pgTable(
  'article_tags',
  {
    articleId: uuid('article_id')
      .notNull()
      .references(() => articles.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (table) => [unique('uq_article_tag').on(table.articleId, table.tagId)]
);

export type ArticleTag = typeof articleTags.$inferSelect;
export type NewArticleTag = typeof articleTags.$inferInsert;

// Article Practice Modules (junction table)
export const articlePracticeModules = pgTable(
  'article_practice_modules',
  {
    articleId: uuid('article_id')
      .notNull()
      .references(() => articles.id, { onDelete: 'cascade' }),
    practiceModuleId: varchar('practice_module_id', { length: 100 }).notNull(),
    displayOrder: integer('display_order').notNull().default(0),
  },
  (table) => [unique('uq_article_practice_module').on(table.articleId, table.practiceModuleId)]
);

export type ArticlePracticeModule = typeof articlePracticeModules.$inferSelect;
export type NewArticlePracticeModule = typeof articlePracticeModules.$inferInsert;

// Announcements
export const announcements = pgTable(
  'announcements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: varchar('slug', { length: 255 }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    content: text('content').notNull(),
    locale: localeColumn(), // BCP 47
    status: varchar('status', { length: 20 }).default('draft'),
    visibility: varchar('visibility', { length: 20 }).default('public'),
    // Opt-in gate for the public top banner. When false the announcement is
    // published normally but never surfaces in the banner slot, so publishing
    // does not unconditionally push a banner to every page.
    showAsBanner: boolean('show_as_banner').default(false).notNull(),
    pinnedAt: timestamp('pinned_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    unique('uq_announcements_slug_locale').on(table.slug, table.locale),
    index('idx_announcements_status_published').on(table.status, table.publishedAt),
  ]
);

export type Announcement = typeof announcements.$inferSelect;
export type NewAnnouncement = typeof announcements.$inferInsert;
