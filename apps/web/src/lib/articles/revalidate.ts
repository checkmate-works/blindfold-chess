import { revalidatePublicArticlePages } from '@/app/admin/articles/_lib/revalidate-public';

/**
 * Invalidate the prerendered public detail pages of member articles, every
 * locale, after a change that alters what they show (an edit, publish,
 * unpublish, delete or takedown of a published article).
 *
 * Only the detail page is purged. `ARTICLES_CACHE_TAG` is deliberately left
 * alone: it tags the cached editorial lists (`/articles`, the home page's
 * latest articles), which never contain member articles, so expiring it
 * would only throw away the editorial cache on every member save.
 */
export function revalidateMemberArticlePages(...slugs: (string | null | undefined)[]): void {
  revalidatePublicArticlePages(...slugs);
}
