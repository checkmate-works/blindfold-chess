import type { MetadataRoute } from 'next';

import { INTERVIEW_QUESTION_KEYS } from '@/app/[locale]/_lib/interview';

import { localizedEntries } from './shared';

export function buildInterviewEntries(now: Date): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = [];

  for (const key of INTERVIEW_QUESTION_KEYS) {
    const path = `/interview/${key}`;
    entries.push(...localizedEntries(path, now));
  }

  return entries;
}
