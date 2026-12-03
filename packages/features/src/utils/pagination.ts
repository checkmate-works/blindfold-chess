/** Result of paginating an in-memory array. */
export type PaginatedResult<T> = {
  totalCount: number;
  totalPages: number;
  currentPage: number;
  paginatedItems: T[];
};

/**
 * Clamp a requested page number into `[1, totalPages]`.
 *
 * `totalPages === 0` (an empty list) collapses to page 1 rather than 0, so the
 * empty state renders as "page 1 of 0 results" instead of a nonexistent page.
 */
export function clampPage(requestedPage: number, totalPages: number): number {
  return Math.max(1, Math.min(requestedPage, totalPages || 1));
}

/**
 * Paginate an in-memory array.
 *
 * Clamps `requestedPage` with {@link clampPage}.
 */
export function paginateItems<T>(
  items: T[],
  pageSize: number,
  requestedPage: number,
): PaginatedResult<T> {
  const totalCount = items.length;
  const totalPages = Math.ceil(totalCount / pageSize);
  const currentPage = clampPage(requestedPage, totalPages);
  const paginatedItems = items.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  return { totalCount, totalPages, currentPage, paginatedItems };
}
