/**
 * New Position Memory Details (問題の仕上げ, `/practice/position-memory/new/details`)
 *
 * @description
 * Last step of position-memory problem creation: the title, description and tags under a preview
 * of the position, and Publish.
 */
import { getTranslations } from 'next-intl/server';

import { getAuthenticatedUser } from '@/lib/auth';
import { loadAvailableTags } from '@/lib/positions/tag-loader';

import { PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocalePageProps as Props } from '@/app/[locale]/_lib/types';

import { CreatePositionDetailsForm } from '../../_components/CreatePositionDetailsForm';

export function generateMetadata({ params }: Props) {
  return createPageMetadata({
    params,
    namespace: 'practice.positionMemory',
    path: 'practice/position-memory/new/details',
    titleKey: 'details.title',
    omitDescription: true,
  });
}

export default async function PositionMemoryNewDetailsPage({ params }: Props) {
  const { locale } = await params;
  await getAuthenticatedUser();
  const t = await getTranslations({ locale, namespace: 'practice.positionMemory' });
  const tNav = await getTranslations({ locale, namespace: 'navigation' });

  const availableTags = await loadAvailableTags(locale);

  return (
    <PageLayout
      title={t('list.title')}
      locale={locale}
      breadcrumb={[
        { label: tNav('practice'), href: '/practice' },
        { label: t('list.title'), href: '/practice/position-memory' },
        { label: t('create.title'), href: '/practice/position-memory/new' },
        { label: t('details.title') },
      ]}
    >
      <div className="space-y-6">
        <SectionTitle>{t('details.title')}</SectionTitle>
        <CreatePositionDetailsForm
          availableThemes={availableTags.themes}
          availableChunks={availableTags.chunks}
        />
      </div>
    </PageLayout>
  );
}
