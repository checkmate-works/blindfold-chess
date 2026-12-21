'use client';

import type { ReactNode } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import type { RankSlug } from '@blindfold-chess/features/dojo-ranks';
import { HiCheck, HiOutlineBookOpen, HiOutlineDocumentText } from 'react-icons/hi2';

import { ListLink } from '@/app/[locale]/_components';

import { useGuideReading } from './guide-reading';

/**
 * A row's leading tile in one of the app's `ListIcon` tones: the glyph in
 * the tone on a pale tile of it. Blue is for what the app itself teaches (a
 * rank's guide), the greyed purple for the articles beside it.
 */
function IconTile({ tone, children }: { tone: 'blue' | 'purple'; children: ReactNode }) {
  const toneClasses =
    tone === 'blue'
      ? 'bg-accent-blue-soft text-accent-blue'
      : 'bg-list-icon-purple-soft text-list-icon-purple';
  return (
    <span
      className={`flex size-7 items-center justify-center rounded-md text-base ${toneClasses}`}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

type GuideRowProps = {
  readonly rank: RankSlug;
  /** The guide's subject (its curriculum section), not the rank's name. */
  readonly title: string;
  /** The guide's pages in reading order: `pageHrefs[n - 1]` opens page n. */
  readonly pageHrefs: readonly string[];
  readonly locale: string;
};

/**
 * A rank's guide (教本) in the learn contents, as the app's guide row: its
 * subject as the title, then "Guide" and, once the viewer's reading is
 * known, how far it is read — a page count, or "Read" with a check once
 * every page is. It opens the guide at its first unread page, or at the
 * first page for a guest, before the reading arrives, and once it is read
 * through. The rank's name is the heading above, so the row does not repeat
 * it.
 */
export function GuideRow({ rank, title, pageHrefs, locale }: GuideRowProps) {
  const t = useTranslations('learn');
  const progress = useGuideReading()?.[rank];
  const finished = progress !== undefined && progress.read >= progress.total;
  const reading =
    progress === undefined
      ? undefined
      : finished
        ? t('guideRead')
        : t('guidePagesRead', { done: progress.read, total: progress.total });
  const page = progress?.firstUnreadPage ?? 1;

  return (
    <ListLink
      href={pageHrefs[page - 1] ?? pageHrefs[0]}
      icon={
        <IconTile tone="blue">
          <HiOutlineBookOpen />
        </IconTile>
      }
      title={title}
      subtitle={reading === undefined ? t('guide') : `${t('guide')} · ${reading}`}
      badge={finished ? <HiCheck aria-hidden="true" className="text-success" /> : undefined}
      locale={locale}
    />
  );
}

/** An article in the learn contents, as the app's article row: its title only. */
export function ArticleRow({
  href,
  title,
  locale,
}: {
  readonly href: string;
  readonly title: string;
  readonly locale: string;
}) {
  return (
    <ListLink
      href={href}
      icon={
        <IconTile tone="purple">
          <HiOutlineDocumentText />
        </IconTile>
      }
      title={title}
      locale={locale}
    />
  );
}
