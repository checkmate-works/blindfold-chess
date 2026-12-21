// Auto-split from schema/tables.ts on 2026-05-27. Per-domain
// schema slice — articles.
//
// Editorial content: article categories, articles, images, tags, article ↔ tag
// join, article-embedded practice modules, and announcements (the long-form
// announcement system shown in the public 'Announcements' page).
import { sql } from 'drizzle-orm';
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
    ...timestamps,
  },
  (table) => [
    unique('uq_articles_slug_locale').on(table.slug, table.locale),
    index('idx_articles_category').on(table.categoryId),
    index('idx_articles_author').on(table.authorId),
    check('articles_member_author', sql`origin = 'member' OR author_id IS NULL`),
  ]
);

export type Article = typeof articles.$inferSelect;
export type NewArticle = typeof articles.$inferInsert;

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
