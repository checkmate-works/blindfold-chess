import type { MetadataRoute } from 'next';

import { ALL_RANK_SLUGS } from '@/lib/db/data/ranks';

import { localizedEntries } from './shared';

export function buildRankEntries(now: Date): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = [];

  for (const slug of ALL_RANK_SLUGS) {
    const path = `/dojo/ranks/${slug}`;
    entries.push(...localizedEntries(path, now));
  }

  return entries;
}
