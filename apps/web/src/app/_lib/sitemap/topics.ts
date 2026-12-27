import type { MetadataRoute } from 'next';

import { db, topicPosts } from '@/lib/db';

import { liveTopLevelPosts } from '@/app/[locale]/(public)/topics/_lib/post-filters';

import { buildSitemapSection, localizedEntries } from './shared';

/** The topic pages of one kind that have a post to show, `/topics/<segment>/<key>`. */
async function topicEntries(
  topicType: 'opening' | 'square',
  segment: string,
  now: Date
): Promise<MetadataRoute.Sitemap> {
  const topics = await db
    .selectDistinct({ topicKey: topicPosts.topicKey })
    .from(topicPosts)
    .where(liveTopLevelPosts(topicType));
  return topics.flatMap(({ topicKey }) => localizedEntries(`/topics/${segment}/${topicKey}`, now));
}

export async function buildOpeningTopicEntries(now: Date): Promise<MetadataRoute.Sitemap> {
  return buildSitemapSection('Error fetching opening topics for sitemap', () =>
    topicEntries('opening', 'openings', now)
  );
}

export async function buildSquareTopicEntries(now: Date): Promise<MetadataRoute.Sitemap> {
  return buildSitemapSection('Error fetching square topics for sitemap', () =>
    topicEntries('square', 'squares', now)
  );
}
