import type { ReactNode } from 'react';

import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';

import { getAuthenticatedUser } from '@/lib/auth';

import { PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { generateCanonicalMetadata, resolveTitle } from '@/app/[locale]/_lib/metadata';
import type { Locale } from '@/app/[locale]/_lib/types';

import { loadPuzzleWithSolutions } from './load-puzzle';

type Props = {
  params: Promise<{ locale: Locale; id: string }>;
};

/**
 * Build the `generateMetadata` + `Page` pair for a page that edits one part
 * of a published puzzle (`/practice/puzzle/[id]/edit/<part>`): owner-only and
 * `noindex`, like the edit page it is opened from.
 *
 * Not `createPositionEditPage`, which loads the tags and seeds its form from
 * the row: these pages get what they edit from the edit draft in
 * sessionStorage, which only the browser can read, and need the row for the
 * ownership check and the breadcrumb.
 */
export function createPuzzleEditPartPage(
  /** The URL segment, and the key of the title under `practice.puzzle.edit`. */
  part: 'position' | 'solution',
  renderForm: (positionId: string) => ReactNode
) {
  async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { locale } = await params;
    const t = await getTranslations({ locale, namespace: 'practice.puzzle.edit' });
    const title = part === 'position' ? t('position') : t('solution');

    return {
      ...generateCanonicalMetadata({
        locale,
        path: `practice/puzzle/[id]/edit/${part}`,
        title,
      }),
      title: resolveTitle(title, locale),
      robots: { index: false, follow: false },
    };
  }

  async function Page({ params }: Props) {
    const { locale, id } = await params;
    const t = await getTranslations({ locale, namespace: 'practice.puzzle' });
    const tNav = await getTranslations({ locale, namespace: 'navigation' });

    const user = await getAuthenticatedUser();

    const data = await loadPuzzleWithSolutions(id);
    if (!data) {
      notFound();
    }

    const { position } = data;
    if (position.userId !== user.id) {
      redirect(`/${locale}/practice/puzzle/${id}`);
    }

    const title = part === 'position' ? t('edit.position') : t('edit.solution');

    return (
      <PageLayout
        title={title}
        locale={locale}
        breadcrumb={[
          { label: tNav('practice'), href: '/practice' },
          { label: t('title'), href: '/practice/puzzle' },
          { label: position.title, href: `/practice/puzzle/${id}` },
          { label: t('edit.title'), href: `/practice/puzzle/${id}/edit` },
          { label: title },
        ]}
      >
        <SectionTitle>{title}</SectionTitle>
        {renderForm(position.id)}
      </PageLayout>
    );
  }

  return { generateMetadata, Page };
}
