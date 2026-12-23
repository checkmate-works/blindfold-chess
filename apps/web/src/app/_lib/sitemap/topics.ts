import type { MetadataRoute } from 'next';

import { db, topicPosts } from '@/lib/db';

import { liveTopLevelPosts } from '@/app/[locale]/(public)/topics/_lib/post-filters';

import { buildSitemapSection, localizedEntries } from './shared';

export async function buildOpeningTopicEntries(now: Date): Promise<MetadataRoute.Sitemap> {
  return buildSitemapSection('Error fetching opening topics for sitemap', async () => {
    const entries: MetadataRoute.Sitemap = [];
    const openingTopics = await db
      .selectDistinct({ topicKey: topicPosts.topicKey })
      .from(topicPosts)
      .where(liveTopLevelPosts('opening'));

    for (const { topicKey } of openingTopics) {
      const path = `/topics/openings/${topicKey}`;
      entries.push(...localizedEntries(path, now));
    }
    return entries;
  });
}

export async function buildSquareTopicEntries(now: Date): Promise<MetadataRoute.Sitemap> {
  return buildSitemapSection('Error fetching square topics for sitemap', async () => {
    const entries: MetadataRoute.Sitemap = [];
    const squareTopics = await db
      .selectDistinct({ topicKey: topicPosts.topicKey })
      .from(topicPosts)
      .where(liveTopLevelPosts('square'));

    for (const { topicKey } of squareTopics) {
      const path = `/topics/squares/${topicKey}`;
      entries.push(...localizedEntries(path, now));
    }
    return entries;
  });
}
