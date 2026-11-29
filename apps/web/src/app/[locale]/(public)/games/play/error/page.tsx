/**
 * Play Error Recovery (ゲームの復旧, `/games/play/error`)
 *
 * @description
 * Recovery screen shown when a game cannot be resumed.
 */
import { Suspense } from 'react';

import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';

import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import { generateLocaleStaticParams } from '@/app/[locale]/_lib/static-params';
import type { Locale } from '@/app/[locale]/_lib/types';

import { PlayErrorClient } from './_components/PlayErrorClient';

type Props = {
  params: Promise<{
    locale: Locale;
  }>;
};

export const generateStaticParams = generateLocaleStaticParams;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return createPageMetadata({
    params,
    namespace: 'playError',
    path: 'games/play/error',
    omitDescription: true,
  });
}

export default async function PlayErrorPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <Suspense>
      <PlayErrorClient locale={locale} />
    </Suspense>
  );
}
