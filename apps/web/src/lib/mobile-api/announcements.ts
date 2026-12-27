import { unstable_cache } from 'next/cache';

import type {
  MobileAnnouncement,
  MobileAnnouncementPage,
} from '@blindfold-chess/features/mobile-api';
import { and, eq, sql } from 'drizzle-orm';
import 'server-only';

import { ANNOUNCEMENTS_CACHE_TAG } from '@/lib/cache-tags';
import { announcements, db } from '@/lib/db';
import { getAnnouncementLikeCountsBySlug } from '@/lib/db/announcement-likes';
import { publiclyVisibleAnnouncement } from '@/lib/db/announcements-visibility';
import { timestampToIso } from '@/lib/db/timestamp-iso';

import { pickByLocale, pickOnePerSlug } from '@/app/[locale]/_lib/locale-utils';

import { type ListingRow, toListingPage } from './listing-page';

/**
 * The announcements the app shows: the public ones only. A members-only
 * announcement needs the web's sign-in gate in front of its body, which the
 * app's public read does not have, so the app lists none of them rather than
 * listing titles it cannot open.
 *
 * Each slug appears once, in the reader's locale when it has that row, else
 * in the default locale, else in whichever locale it was written — the web
 * listing's rule, so the app and the web show the same text side by side.
 */

/**
 * How many announcements one page holds, on the web's `/announcements`
 * listing and in the app's list alike. Both read it from here so that page N
 * of the app is page N of the web: a reader who moves between them, or a link
 * that carries `?page=`, lands on the same rows. Server-only by way of this
 * module's imports, so only server components may import it.
 */
export const ANNOUNCEMENTS_PER_PAGE = 20;

/**
 * Every public announcement's listing columns, every locale. The home tab
 * reads this each time it comes into focus, so it is cached on the
 * announcements tag (admin CRUD expires it) rather than spending a pooled
 * connection per read; the daily timer is only the safety net. The body is
 * left out: the list shows none of it.
 */
const getPublicAnnouncementRows = unstable_cache(
  async (): Promise<ListingRow[]> => {
    const rows = await db
      .select({
        slug: announcements.slug,
        title: announcements.title,
        locale: announcements.locale,
        pinnedAt: announcements.pinnedAt,
        publishedAt: announcements.publishedAt,
      })
      .from(announcements)
      .where(publiclyVisibleAnnouncement())
      .orderBy(
        sql`${announcements.pinnedAt} DESC NULLS LAST`,
        sql`${announcements.publishedAt} DESC`
      );
    // The Data Cache round-trips its value through JSON, so a hit hands back
    // strings where a miss hands back Dates; normalise both to strings.
    return rows.map((row) => ({
      ...row,
      pinnedAt: timestampToIso(row.pinnedAt),
      publishedAt: timestampToIso(row.publishedAt),
    }));
  },
  ['mobile-public-announcements'],
  { tags: [ANNOUNCEMENTS_CACHE_TAG], revalidate: 86400 }
);

export async function listMobileAnnouncements(
  locale: string,
  page: number
): Promise<MobileAnnouncementPage> {
  return toListingPage(await getPublicAnnouncementRows(), locale, page, ANNOUNCEMENTS_PER_PAGE);
}

const getPublicAnnouncementVariants = unstable_cache(
  async (slug: string) => {
    const rows = await db
      .select({
        id: announcements.id,
        slug: announcements.slug,
        title: announcements.title,
        content: announcements.content,
        locale: announcements.locale,
        publishedAt: announcements.publishedAt,
      })
      .from(announcements)
      .where(and(eq(announcements.slug, slug), publiclyVisibleAnnouncement()));
    return rows.map((row) => ({ ...row, publishedAt: timestampToIso(row.publishedAt) }));
  },
  // Bumped when the row's shape changes: an entry cached under the old key
  // would lack the new column until it expired.
  ['mobile-public-announcement-v2'],
  { tags: [ANNOUNCEMENTS_CACHE_TAG], revalidate: 86400 }
);

/**
 * One public announcement in the reader's locale (the list's rule), or null,
 * with its like count across every locale as the like's own route counts it.
 * The count is read on each request, outside the cached rows: a like does not
 * expire the announcements tag.
 */
export async function getMobileAnnouncement(
  slug: string,
  locale: string
): Promise<MobileAnnouncement | null> {
  const rows = await getPublicAnnouncementVariants(slug);
  if (rows.length === 0) return null;
  const row = pickByLocale(rows, locale);
  if (row.publishedAt === null) return null;
  const likeCount = (await getAnnouncementLikeCountsBySlug([slug])).get(slug) ?? 0;
  return {
    slug: row.slug,
    title: row.title,
    content: row.content,
    publishedAt: row.publishedAt,
    likeCount,
  };
}

/**
 * The id of the locale variant the app shows for `slug` (the row a like is
 * written against, as the web writes it against the variant on screen), or
 * null when the slug has no public published row.
 */
export async function getMobileAnnouncementVariantId(
  slug: string,
  locale: string
): Promise<string | null> {
  const rows = await getPublicAnnouncementVariants(slug);
  if (rows.length === 0) return null;
  const row = pickByLocale(rows, locale);
  return row.publishedAt === null ? null : row.id;
}

/**
 * Each of `slugs` that has a public published row, mapped to its title in
 * the reader's locale by the list's rule. A slug with no public row (a
 * draft, a members-only one, one taken down) is absent. Reads the cached
 * listing rows, so it spends no connection of its own.
 */
export async function getMobileAnnouncementTitles(
  slugs: readonly string[],
  locale: string
): Promise<Map<string, string>> {
  const wanted = new Set(slugs);
  const rows = (await getPublicAnnouncementRows()).filter((row) => wanted.has(row.slug));
  return new Map(pickOnePerSlug(rows, locale).map((row) => [row.slug, row.title]));
}
