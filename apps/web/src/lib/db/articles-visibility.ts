import { type SQL, and, eq, isNotNull } from 'drizzle-orm';

import { articles } from './schema';

/**
 * The visibility rule for a published article: `published` status *and* a
 * non-null `published_at`.
 *
 * Both halves are load-bearing. `status` is what the admin publish form sets,
 * while `published_at` is what every public ordering and the locale-fallback
 * ranking read — a row with the status but no timestamp sorts as `NULL` and
 * would surface in an arbitrary position, so the reads exclude it rather than
 * guess. Spelling the pair out per query is what lets one of them drift to
 * checking only the status.
 *
 * A leaf module depending on nothing but the schema, for the same reason
 * `publiclyVisible` in `./games-visibility` is one: the predicate is needed by
 * the article queries and the sitemap, and importing it from the query module
 * would drag that module's graph along.
 *
 * Admin reads of unpublished articles are a separate path and deliberately do
 * not compose this.
 *
 * Covers both origins. Which read uses which predicate:
 * - this one: the article detail page, the only public surface that shows
 *   editorial and member articles alike;
 * - {@link publiclyVisibleEditorialArticle}: the `/articles` list and its
 *   counts, the home page's latest articles, the sitemap and the detail
 *   page's prerendered params;
 * - {@link publiclyVisibleMemberArticle}: an author's article list on their
 *   profile, and its count.
 *
 * A member article an admin took down has status `'removed'` and so fails the
 * status half here, which is what hides it from every one of those reads.
 */
export function publiclyVisibleArticle() {
  return and(eq(articles.status, 'published'), isNotNull(articles.publishedAt));
}

/**
 * {@link publiclyVisibleArticle} restricted to editorial articles
 * (`origin = 'editorial'`).
 *
 * For every listing surface except a member's own profile: the `/articles`
 * list and counts, the home page's latest articles, the sitemap and the
 * detail page's `generateStaticParams`. Member articles stay off `/articles`
 * by product decision, and off the sitemap so that a spam article is never
 * handed to search engines by us; they are reachable from their author's
 * profile and by direct link.
 */
export function publiclyVisibleEditorialArticle(): SQL {
  return and(publiclyVisibleArticle(), eq(articles.origin, 'editorial')) as SQL;
}

/**
 * {@link publiclyVisibleArticle} restricted to member articles
 * (`origin = 'member'`), for the author's article list on their profile and
 * its count. Callers add the `author_id` condition themselves.
 */
export function publiclyVisibleMemberArticle(): SQL {
  return and(publiclyVisibleArticle(), eq(articles.origin, 'member')) as SQL;
}
