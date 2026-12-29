import type { MetadataRoute } from 'next';

import { and, eq, isNull } from 'drizzle-orm';

import { db, positions, profiles } from '@/lib/db';
import { profilePresentable } from '@/lib/db/profile-not-deleted';
import type { PositionKind } from '@/lib/positions/kind';

import { profileProblemsHref } from '@/app/[locale]/(public)/u/[username]/_lib/profile-archive-href';

import { buildSitemapSection, localizedEntries } from './shared';

/**
 * `/u/[username]/problems/{puzzles,position-memory}` is gated to authors who
 * have posted at least one problem of that type — an empty per-type list is
 * low-value crawl surface, and enumerating every registered username
 * (regardless of whether they've ever posted) would read as thin/spammy
 * content at scale. This does not affect indexability of the pages
 * themselves (no `noindex` is set); it only controls sitemap enumeration.
 */
async function buildProblemAuthorEntries(
  now: Date,
  type: PositionKind
): Promise<MetadataRoute.Sitemap> {
  return buildSitemapSection(`Error fetching ${type} problem authors for sitemap`, async () => {
    const entries: MetadataRoute.Sitemap = [];
    const authors = await db
      .selectDistinct({ username: profiles.username })
      .from(positions)
      .innerJoin(profiles, eq(positions.userId, profiles.id))
      // `profilePresentable` rather than a condition on the joined row: the
      // exclusion (deleted and private authors, whose profile pages are 404)
      // has to hold over every row in `positions`, and testing the common
      // side of `profiles` there is what `profileNotDeleted`'s `@design` note
      // documents as the spelling that seq-scans the whole table. The join
      // stays — it is how the username is projected — but it no longer filters.
      .where(
        and(
          eq(positions.type, type),
          isNull(positions.deletedAt),
          profilePresentable(positions.userId)
        )
      );

    for (const { username } of authors) {
      const path = profileProblemsHref(username, type);
      entries.push(...localizedEntries(path, now));
    }
    return entries;
  });
}

export async function buildPuzzleProfileEntries(now: Date): Promise<MetadataRoute.Sitemap> {
  return buildProblemAuthorEntries(now, 'puzzle');
}

export async function buildPositionMemoryProfileEntries(now: Date): Promise<MetadataRoute.Sitemap> {
  return buildProblemAuthorEntries(now, 'memory');
}
