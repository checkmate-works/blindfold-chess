/**
 * Position Memory Result (ポジションの記憶 結果, `/practice/position-memory/[id]/result`)
 *
 * @description
 * Result of one position-memory attempt with the Exp grant and the next problems to try.
 */
import { Suspense } from 'react';

import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';

import { resolveNativeThumbCreatives } from '@/lib/ads/ad';
import { POSITION_MEMORY_RESULT_NATIVE_AD_SLOT } from '@/lib/ads/registry';
import { getOptionalUser } from '@/lib/auth';
import { getExpInfoBySource } from '@/lib/db/get-exp-info-by-source';
import { getPositionLikeMeta } from '@/lib/positions/like-queries';
import { loadNextPositions } from '@/lib/positions/next-positions';
import { getPositionWithProfileById } from '@/lib/positions/queries';
import { resolveAuthorName } from '@/lib/users/display-name';
import { UUID_RE } from '@/lib/validations/uuid';

import { Breadcrumb } from '@/app/[locale]/_components/Breadcrumb';
import { generateCanonicalMetadata, resolveTitle } from '@/app/[locale]/_lib/metadata';
import type { Locale } from '@/app/[locale]/_lib/types';

import { NextPositionsSection } from '../../../_components/NextPositionsSection';
import { SinglePositionResult } from '../../_components/single-position/SinglePositionResult';
import { SinglePositionResultLoadingSkeleton } from '../../_components/single-position/SinglePositionResultLoadingSkeleton';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{
    locale: Locale;
    id: string;
  }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'practice.positionMemory' });

  return {
    ...generateCanonicalMetadata({ locale, path: 'practice/position-memory' }),
    title: resolveTitle(`${t('title')} - ${t('result')}`, locale),
  };
}

export default async function PositionResultPage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  if (!UUID_RE.test(id)) {
    notFound();
  }

  const t = await getTranslations({ locale, namespace: 'practice.positionMemory' });
  const tNav = await getTranslations({ locale, namespace: 'navigation' });
  const tCommon = await getTranslations({ locale, namespace: 'Common' });

  const sp = await searchParams;
  const grantRaw = sp.grant;
  const grant = typeof grantRaw === 'string' ? grantRaw : undefined;

  // Resolve EXP info server-side via ?grant=<exp_event_id> so the display
  // survives reloads and direct URL access. Mirrors the challenge flow's
  // `resolveExpInfoFromGrantParam` helper in createPracticeResultPage.
  let expInfo = null;
  if (grant) {
    const user = await getOptionalUser();
    if (user) {
      expInfo = await getExpInfoBySource(user.id, 'practice_result', grant);
    }
  }

  // Tolerant of a missing/soft-deleted position (unlike the puzzle result
  // page, which 404s) — the breadcrumb and result panel already render
  // without it; the like CTA / attribution row below simply stays hidden
  // in that case too.
  const row = await getPositionWithProfileById({ id, type: 'memory' });
  const position = row?.position;
  const displayName = row
    ? resolveAuthorName(row.profile, { fallback: tCommon('anonymousUser') })
    : undefined;

  const currentUser = await getOptionalUser();
  const likeMeta = position ? await getPositionLikeMeta(position.id, currentUser?.id) : undefined;

  // Both reads are skipped when the position is gone: this page tolerates a
  // missing or soft-deleted one (unlike the puzzle result page, which 404s),
  // and with nothing to rank against there is no grid — and therefore no cell
  // for an ad either.
  const [nextPositions, nativeAdCreatives] = position
    ? await Promise.all([
        loadNextPositions(position, 'memory'),
        resolveNativeThumbCreatives(
          POSITION_MEMORY_RESULT_NATIVE_AD_SLOT,
          currentUser?.id ?? null,
          locale
        ),
      ])
    : [[], []];

  const nextPositionsSection = position ? (
    <NextPositionsSection
      positions={nextPositions}
      nativeAdCreatives={nativeAdCreatives}
      locale={locale}
      basePath="/practice/position-memory"
      labels={{ sectionTitle: t('nextProblems') }}
      authorLink={
        row?.profile?.username
          ? {
              href: `/u/${row.profile.username}/problems/position-memory`,
              label: t('detail.viewOtherPositions'),
            }
          : undefined
      }
    />
  ) : null;

  const breadcrumb = (
    <Breadcrumb
      items={[
        { label: tNav('practice'), href: '/practice' },
        { label: t('list.title'), href: '/practice/position-memory' },
        ...(position ? [{ label: position.title, href: `/practice/position-memory/${id}` }] : []),
        { label: t('result') },
      ]}
      locale={locale}
      density="compact"
    />
  );

  return (
    // Fallback covers the soft-navigation gap between loading.tsx resolving and
    // the SinglePositionResult client chunk arriving. That component owns the
    // PagePanel chrome, so without a fallback the page would flash to bare
    // background. Reuse the same skeleton as loading.tsx for a continuous shape.
    <Suspense fallback={<SinglePositionResultLoadingSkeleton grantsExp />}>
      <SinglePositionResult
        locale={locale}
        sessionPath={`/practice/position-memory/${id}/session`}
        breadcrumb={breadcrumb}
        expInfo={expInfo}
        positionId={position?.id}
        profile={row?.profile}
        displayName={displayName}
        initialLikeCount={likeMeta?.likeCount}
        initialLikedByMe={likeMeta?.likedByMe}
        nextPositions={nextPositionsSection}
      />
    </Suspense>
  );
}
