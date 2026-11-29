import { createSearchParamsCache, parseAsInteger } from 'nuqs/server';

/**
 * Parses the `?page=` query of a paginated profile archive (games, posts,
 * followers). A missing or non-numeric value falls back to page 1.
 */
export const pageSearchParamsCache = createSearchParamsCache({
  page: parseAsInteger.withDefault(1),
});
