import { createSearchParamsCache, parseAsInteger } from 'nuqs/server';

/**
 * Parses the `?page=` query of a list page whose only query param is `page`.
 * A missing or non-numeric value falls back to page 1.
 *
 * One cache for every such page: profile archives, admin index pages and the
 * signed-in lists each used to redefine this same one-key cache. Pages that
 * also filter or sort keep their own cache with the extra params.
 */
export const pageSearchParamsCache = createSearchParamsCache({
  page: parseAsInteger.withDefault(1),
});
