/**
 * New Puzzle Details (パズルの仕上げ, `/practice/puzzle/new/details`)
 *
 * @description
 * Last step of puzzle creation: the title, description and tags under a replay of the solution,
 * and Publish.
 */
import { getTranslations } from 'next-intl/server';

import { getAuthenticatedUser } from '@/lib/auth';
import { loadAvailableTags } from '@/lib/positions/tag-loader';

import { PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocalePageProps as Props } from '@/app/[locale]/_lib/types';

import { CreatePuzzleDetailsForm } from '../../_components/CreatePuzzleDetailsForm';

export function generateMetadata({ params }: Props) {
  return createPageMetadata({
    params,
    namespace: 'practice.puzzle',
    path: 'practice/puzzle/new/details',
    titleKey: 'details.title',
    omitDescription: true,
  });
}

export default async function PuzzleNewDetailsPage({ params }: Props) {
  const { locale } = await params;
  await getAuthenticatedUser();
  const t = await getTranslations({ locale, namespace: 'practice.puzzle' });
  const tNav = await getTranslations({ locale, namespace: 'navigation' });

  const availableTags = await loadAvailableTags(locale);

  return (
    <PageLayout
      title={t('title')}
      locale={locale}
      breadcrumb={[
        { label: tNav('practice'), href: '/practice' },
        { label: t('title'), href: '/practice/puzzle' },
        { label: t('create.title'), href: '/practice/puzzle/new' },
        { label: t('create.solutionPageTitle'), href: '/practice/puzzle/new/solution' },
        { label: t('details.title') },
      ]}
    >
      <div className="space-y-6">
        <SectionTitle>{t('details.title')}</SectionTitle>
        <CreatePuzzleDetailsForm
          availableThemes={availableTags.themes}
          availableChunks={availableTags.chunks}
        />
      </div>
    </PageLayout>
  );
}
