import type {
  MobileAnnouncementPage,
  MobileAnnouncementSummary,
} from '@blindfold-chess/features/mobile-api';

import { timestampToIso } from '@/lib/db/timestamp-iso';
import { paginateItems } from '@/lib/pagination';

import { pickOnePerSlug } from '@/app/[locale]/_lib/locale-utils';

/**
 * One language version of an operator's text (an announcement, an editorial
 * article), with the columns its list shows, as the query hands it back.
 */
export type ListingRow = {
  slug: string;
  title: string;
  locale: string;
  pinnedAt: Date | string | null;
  publishedAt: Date | string | null;
};

/** The row as the list draws it, or `null` for one that is not published. */
export function toListingSummary(row: ListingRow): MobileAnnouncementSummary | null {
  const publishedAt = timestampToIso(row.publishedAt);
  if (publishedAt === null) return null;
  return { slug: row.slug, title: row.title, publishedAt, pinned: row.pinnedAt !== null };
}

/**
 * One page of the announcements' or the articles' list from every row, already
 * in the listing's order (pinned first, then newest first). Picking a slug's
 * locale here rather than in SQL keeps a slug where its first row sits, which
 * is where the order puts the slug as a whole.
 *
 * `page` is expected to come from `parsePageParam`, and the slicing and the
 * clamp to the last page are `paginateItems`, so a `?page=` value picks the
 * same page here as on every web list and the mobile records API — `2.5`
 * reads as page 2 everywhere rather than as page 1 here alone. The one
 * difference kept from `paginateItems` is the empty list: it reports 0 pages,
 * while the app is promised at least 1 (`MobileAnnouncementPage.totalPages`),
 * so an empty list answers as one empty page.
 */
export function toListingPage(
  rows: readonly ListingRow[],
  locale: string,
  page: number,
  perPage: number
): MobileAnnouncementPage {
  const items = pickOnePerSlug(rows, locale)
    .map(toListingSummary)
    .filter((summary) => summary !== null);
  const { paginatedItems, currentPage, totalPages } = paginateItems(items, perPage, page);
  return { items: paginatedItems, page: currentPage, totalPages: Math.max(1, totalPages) };
}
