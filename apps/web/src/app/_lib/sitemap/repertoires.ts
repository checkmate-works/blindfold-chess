import type { MetadataRoute } from 'next';

import { db, repertoires } from '@/lib/db';
import { publicRepertoiresOnly } from '@/lib/db/repertoire-visibility';

import { buildSitemapSection, localizedEntries } from './shared';

export async function buildRepertoireEntries(now: Date): Promise<MetadataRoute.Sitemap> {
  return buildSitemapSection('Error fetching repertoires for sitemap', async () => {
    const entries: MetadataRoute.Sitemap = [];
    const publicRepertoires = await db
      .select({ id: repertoires.id })
      .from(repertoires)
      .where(publicRepertoiresOnly());

    for (const { id } of publicRepertoires) {
      const path = `/repertoires/${id}`;
      entries.push(...localizedEntries(path, now));
    }
    return entries;
  });
}
