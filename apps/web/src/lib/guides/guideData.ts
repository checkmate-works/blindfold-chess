import type {
  FlatGuide,
  GuideListParagraph,
  GuidePage,
  GuideParagraph,
} from '@blindfold-chess/features/dojo-guides';

import type { RankSlug } from '@/lib/db/data/ranks';

export type {
  FlatGuide,
  GuideHeadingParagraph,
  GuideListParagraph,
  GuidePage,
  GuideParagraph,
} from '@blindfold-chess/features/dojo-guides';

/** Narrow a paragraph to its bulleted-list shape. */
export function isGuideListParagraph(paragraph: GuideParagraph): paragraph is GuideListParagraph {
  return typeof paragraph !== 'string' && 'items' in paragraph;
}

/**
 * Flatten a paragraph to plain text, for callers that need prose without
 * markup (teasers, metadata descriptions). Line breaks collapse to spaces
 * because the consumers are single-line contexts.
 */
export function paragraphToPlainText(paragraph: GuideParagraph): string {
  const raw =
    typeof paragraph === 'string'
      ? paragraph
      : isGuideListParagraph(paragraph)
        ? paragraph.items.join(' ')
        : `${paragraph.heading} ${paragraph.body}`;
  return raw.replace(/\s*\n\s*/g, ' ').trim();
}

export type GuideChapter = {
  slug: string;
  title: string;
  description: string;
  pages: GuidePage[];
};

export type ChapteredGuide = {
  format: 'chaptered';
  chapters: GuideChapter[];
};

export type RankGuide = FlatGuide | ChapteredGuide;

/**
 * Resolve the guide definition for a rank slug from `guides.pages` translations.
 * Returns `null` if the rank has no guide data configured.
 */
export function getRankGuide(
  guidesPages: Record<string, unknown>,
  slug: RankSlug
): RankGuide | null {
  const raw = guidesPages[slug];
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<RankGuide>;
  if (candidate.format === 'flat' && Array.isArray((candidate as FlatGuide).pages)) {
    return candidate as FlatGuide;
  }
  if (candidate.format === 'chaptered' && Array.isArray((candidate as ChapteredGuide).chapters)) {
    return candidate as ChapteredGuide;
  }
  return null;
}

export function findChapter(guide: ChapteredGuide, chapterSlug: string): GuideChapter | null {
  return guide.chapters.find((c) => c.slug === chapterSlug) ?? null;
}

/**
 * The 1-based page number a chapter's `page` has in its whole guide: the
 * pages of every chapter before it, then `page`. The dojo counts a guide's
 * pages in this order (`GUIDE_PAGE_COUNTS` in `@/lib/dojo/journey-input`
 * sums every chapter's pages), so a `guide:<rank>:<page>` step key names a
 * page of a chaptered guide by this number, not by its page within the
 * chapter. Returns null for a chapter the guide does not have.
 */
export function guideStepPage(
  guide: ChapteredGuide,
  chapterSlug: string,
  page: number
): number | null {
  let before = 0;
  for (const chapter of guide.chapters) {
    if (chapter.slug === chapterSlug) return before + page;
    before += chapter.pages.length;
  }
  return null;
}
