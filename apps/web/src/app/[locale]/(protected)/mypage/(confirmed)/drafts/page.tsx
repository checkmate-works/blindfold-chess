/**
 * My Drafts (下書き, `/mypage/drafts`)
 *
 * @description
 * The puzzles and position-memory problems the member has started and not
 * published, newest change first, with the count against the per-member
 * limit. Each draft reopens in its creation page or is deleted after a
 * confirmation; a draft this build cannot read is listed but only deletable.
 *
 * The route sits under `(confirmed)`, whose layout sends a member without a
 * profile to username setup. That matches who can have drafts at all: saving
 * one requires a profile (accepting the terms is asked only when publishing),
 * so a member without a profile has none to list.
 *
 * @flow
 * 1. View the drafts, up to the per-member limit, so no pagination
 * 2. "Continue" opens `/practice/{puzzle,position-memory}/new?draft=<id>`
 * 3. "Delete" asks for confirmation, deletes, and refreshes the list
 */
import { getTranslations } from 'next-intl/server';

import { POSITION_DRAFTS_MAX_PER_USER } from '@blindfold-chess/features/position-draft';

import { getAuthenticatedUser } from '@/lib/auth';
import { listPositionDraftsForUser } from '@/lib/position-drafts/store';

import { RefreshOnDraftChange } from '@/app/[locale]/(public)/practice/(free-play)/_components/RefreshOnDraftChange';
import { formatRelativeTime } from '@/app/[locale]/(public)/topics/_lib/relative-time';
import { PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocalePageProps } from '@/app/[locale]/_lib/types';

import { DraftList, type DraftListItem, type DraftListLabels } from './_components/DraftList';

export function generateMetadata({ params }: LocalePageProps) {
  return createPageMetadata({
    params,
    namespace: 'metadata.mypageDrafts',
    path: 'mypage/drafts',
    noIndex: true,
  });
}

export default async function MyDraftsPage({ params }: LocalePageProps) {
  const { locale } = await params;
  const [t, tMypage, tDrafts, tPuzzle, tError] = await Promise.all([
    getTranslations({ locale, namespace: 'MypageDrafts' }),
    getTranslations({ locale, namespace: 'Mypage' }),
    getTranslations({ locale, namespace: 'practice.positionDrafts' }),
    getTranslations({ locale, namespace: 'practice.puzzle' }),
    getTranslations({ locale, namespace: 'error' }),
  ]);

  const user = await getAuthenticatedUser();
  const summaries = await listPositionDraftsForUser(user.id);

  // The same relative wording ("3 hours ago") the published-problem lists
  // print under each card, so a draft and a problem read their times alike.
  const justNowLabel = tPuzzle('justNow');
  const drafts: DraftListItem[] = summaries.map((summary) => ({
    ...summary,
    updatedAtLabel: t('updatedAt', {
      date: formatRelativeTime(new Date(summary.updatedAt), locale, justNowLabel),
    }),
  }));

  const labels: DraftListLabels = {
    empty: t('empty'),
    kind: { puzzle: t('kindPuzzle'), memory: t('kindMemory') },
    untitled: t('untitled'),
    continue: t('continue'),
    unreadableBadge: t('unreadableBadge'),
    unreadableReason: {
      newerVersion: tDrafts('unreadableNewerVersion'),
      invalid: tDrafts('unreadableInvalid'),
    },
    deleteDraft: tDrafts('deleteDraft'),
    deleteConfirmTitle: tDrafts('deleteConfirmTitle'),
    deleteConfirmMessage: tDrafts('deleteConfirmMessage'),
    deleteConfirm: tDrafts('deleteConfirm'),
    deleteCancel: tDrafts('deleteCancel'),
    deleteRateLimited: tDrafts('errors.rateLimited'),
    deleteFailed: tError('title'),
  };

  return (
    <PageLayout
      title={t('title')}
      locale={locale}
      breadcrumb={[{ label: tMypage('title'), href: '/mypage' }, { label: t('title') }]}
    >
      <RefreshOnDraftChange kind="any" />
      <div className="space-y-4">
        <SectionTitle>{t('sectionTitle')}</SectionTitle>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm text-muted-foreground">{t('description')}</p>
          <p className="text-sm text-muted-foreground tabular-nums">
            {t('count', { count: summaries.length, limit: POSITION_DRAFTS_MAX_PER_USER })}
          </p>
        </div>
        <DraftList drafts={drafts} labels={labels} locale={locale} />
      </div>
    </PageLayout>
  );
}
