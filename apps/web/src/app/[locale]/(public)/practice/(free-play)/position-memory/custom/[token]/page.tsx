/**
 * Instant ("custom") position-memory problem start page (カスタム問題, `/practice/position-memory/custom/[token]`)
 *
 * @description
 * Mirrors the saved-position detail/start page (`[id]/page.tsx`) but for a
 * problem whose FEN is encoded in the URL token rather than stored in the DB.
 * No author, no comments, no EXP — just the shared position-detail shell with
 * the text-first piece list, a collapsible board peek, and the start form.
 *
 * @flow
 * 1. Decode + validate the Base64URL FEN token (404 on malformed input).
 * 2. Render the shared `PositionDetailLayout` with the saved-position page's
 *    columns: "Position Description", the piece list and the collapsible
 *    board in the wide one, and the same "Solve the Problem" section
 *    (`PositionMemoryPlaySection`) beside them, pointing the start form at
 *    the custom session route.
 */
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { PiecesInfo } from '@/app/[locale]/(public)/practice/_components/PiecesInfo';
import { SectionTitle } from '@/app/[locale]/_components';
import { resolveTitle } from '@/app/[locale]/_lib/metadata';
import type { Locale } from '@/app/[locale]/_lib/types';

import { PositionDetailLayout } from '../../../_components/PositionDetailLayout';
import { PositionPeekBoard } from '../../../_components/PositionPeekBoard';
import { PositionMemoryPlaySection } from '../../_components/PositionMemoryPlaySection';
import { resolveCustomProblem } from '../../_lib/custom-problem';

type Props = {
  params: Promise<{
    locale: Locale;
    token: string;
  }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'practice.positionMemory' });

  return {
    title: resolveTitle(`${t('title')} - ${t('custom.title')}`, locale),
    // Instant problems live in an unbounded URL space — keep them out of the index.
    robots: { index: false, follow: false },
  };
}

export default async function CustomPositionStartPage({ params }: Props) {
  const { locale, token } = await params;
  setRequestLocale(locale);

  const problem = resolveCustomProblem(token);
  if (!problem) {
    notFound();
  }

  const t = await getTranslations({ locale, namespace: 'practice.positionMemory' });
  const tNav = await getTranslations({ locale, namespace: 'navigation' });

  return (
    <PositionDetailLayout
      title={t('custom.title')}
      locale={locale}
      breadcrumbItems={[
        { label: tNav('practice'), href: '/practice' },
        { label: t('list.title'), href: '/practice/position-memory' },
        { label: t('custom.title') },
      ]}
      aside={
        <PositionMemoryPlaySection
          sessionPath={`/practice/position-memory/custom/${token}/session`}
          fen={problem.fen}
          locale={locale}
        />
      }
    >
      <SectionTitle>{t('detail.descriptionSection')}</SectionTitle>

      <PiecesInfo fen={problem.fen} showSideToMove={false} />

      <PositionPeekBoard fen={problem.fen} />
    </PositionDetailLayout>
  );
}
