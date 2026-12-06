/**
 * Rank Detail Page (段級位の詳細, `/dojo/ranks/[slug]`)
 *
 * @description
 * Displays detailed information about a specific belt rank including
 * criteria description and score requirements.
 *
 * @flow
 * 1. Look up the rank by slug from the database.
 * 2. If not found or has no requirements, show not-found.
 *    Exception: Mukyu (無級) is UI-only and bypasses the DB lookup entirely.
 * 3. Render belt color bar, rank name, criteria, and score requirements.
 *    Each score requirement includes an inline "Challenge" link to the
 *    corresponding practice page (`/practice/{menuType}`).
 */
import type { ComponentType } from 'react';

import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { Button } from '@/app/_components';
import { SUPPORTED_LOCALES } from '@/config';
import type { ServerTranslator } from '@/i18n/translator';
import { FaLightbulb } from 'react-icons/fa';
import { HiArrowRight } from 'react-icons/hi2';

import { getNativeAdCreatives } from '@/lib/ads/ad';
import { DOJO_NATIVE_AD_SLOT } from '@/lib/ads/registry';
import { truncateContent } from '@/lib/content/truncate-content';
import { ALL_RANK_SLUGS, isMukyuSlug } from '@/lib/db/data/ranks';
import type { RankSlug } from '@/lib/db/data/ranks';
import { getValidatedRank } from '@/lib/dojo/rank-queries';
import { buildGuidePath, getRankGuide, paragraphToPlainText } from '@/lib/guides';

import { PageLayout, SectionTitle } from '@/app/[locale]/_components';
import { NativeAdCard } from '@/app/[locale]/_components/NativeAdCard';
import { generateCanonicalMetadata, resolveTitle } from '@/app/[locale]/_lib/metadata';
import type { Locale } from '@/app/[locale]/_lib/types';

import { AnchorPointsBoard } from '../_components/AnchorPointsBoard';
import { CoordinateBoard } from '../_components/CoordinateBoard';
import { DiagonalBoard } from '../_components/DiagonalBoard';
import { GuideLinkCard } from '../_components/GuideLinkCard';
import { KingMovementBoard } from '../_components/KingMovementBoard';
import { PawnBreakthroughBoard } from '../_components/PawnBreakthroughBoard';
import { RankAchievedBadge } from '../_components/RankAchievedBadge';
import { RankHeader } from '../_components/RankHeader';
import { RankNavigation } from '../_components/RankNavigation';
import { RequirementsList } from '../_components/RequirementsList';
import { ScatteredPawnsBoard } from '../_components/ScatteredPawnsBoard';
import { getBeltColorHex } from '../_lib/belt-colors';
import { buildRequirementItems } from '../_lib/requirement-items';

type Props = {
  params: Promise<{
    locale: Locale;
    slug: string;
  }>;
};

type TFunc = ServerTranslator;

/** Teaser budget for the Tips card's guide-preview paragraph. */
const TEASER_LENGTH = 100;

/**
 * Board visual shown in the Tips card, keyed by rank slug. Ranks not listed
 * here (currently 5kyu, 1dan) fall back to AnchorPointsBoard — kept explicit
 * rather than folded into a default case so a missing entry reads as "not
 * yet decided" instead of silently matching.
 */
const TIPS_BOARD_BY_SLUG: Partial<Record<RankSlug, ComponentType<{ className?: string }>>> = {
  mukyu: CoordinateBoard,
  '4kyu': KingMovementBoard,
  '3kyu': DiagonalBoard,
  '2kyu': ScatteredPawnsBoard,
  '1kyu': PawnBreakthroughBoard,
};

/** Criteria description section. Grouped in one wrapper so the panel's
    `space-y-8` treats the whole section as a single child — the heading
    and its paragraph stay tightly coupled (space-y-2) instead of each
    getting the panel's full inter-section gap. */
function CriteriaSection({ description, t }: { description: string; t: TFunc }) {
  return (
    <div className="space-y-2">
      <SectionTitle>{t('detail.criteria')}</SectionTitle>
      <p className="text-foreground/80">{description}</p>
    </div>
  );
}

/** Tips callout card with a rank-appropriate board visual, linking to the full guide. */
function TipsCard({
  slug,
  teaser,
  locale,
  rankName,
  t,
}: {
  slug: RankSlug;
  teaser: string;
  locale: Locale;
  rankName: string;
  t: TFunc;
}) {
  const Board = TIPS_BOARD_BY_SLUG[slug] ?? AnchorPointsBoard;

  return (
    <div className="space-y-3 rounded-lg bg-amber-50 p-4 dark:bg-amber-950/20">
      <p className="flex items-center gap-2 font-semibold text-foreground">
        <FaLightbulb className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        {t('detail.tips')}
      </p>
      <p className="text-foreground/80">{truncateContent(teaser, TEASER_LENGTH)}</p>
      <Link
        href={buildGuidePath(locale, slug, { kind: 'root' })}
        className="block"
        aria-label={t('detail.readFullGuide', { rankName })}
      >
        <Board className="mx-auto max-w-[10rem]" />
        <div className="mt-3 flex justify-center">
          <Button asChild variant="primary" size="sm" icon={<HiArrowRight aria-hidden="true" />}>
            {t('detail.readFullGuide', { rankName })}
          </Button>
        </div>
      </Link>
    </div>
  );
}

export function generateStaticParams() {
  return SUPPORTED_LOCALES.flatMap((locale) => ALL_RANK_SLUGS.map((slug) => ({ locale, slug })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const t = await getTranslations({ locale, namespace: 'metadata.rankDetail' });
  const ranksT = await getTranslations({ locale, namespace: 'ranks' });

  const isValidSlug = (ALL_RANK_SLUGS as readonly string[]).includes(slug);
  if (!isValidSlug) return {};

  const rankName = ranksT(`rankNames.${slug as RankSlug}`);

  const title = t('title', { rankName });
  const description = t('description', { rankName });

  return {
    ...generateCanonicalMetadata({ locale, path: `dojo/ranks/${slug}`, title, description }),
    title: resolveTitle(title, locale),
    description,
  };
}

export default async function RankDetailPage({ params }: Props) {
  const { locale, slug } = await params;

  const [t, tDojo, tGuides, [nativeAd]] = await Promise.all([
    getTranslations({ locale, namespace: 'ranks' }),
    getTranslations({ locale, namespace: 'dojo' }),
    getTranslations({ locale, namespace: 'guides' }),
    getNativeAdCreatives(DOJO_NATIVE_AD_SLOT, locale),
  ]);
  const guidesPages = tGuides.raw('pages') as Record<string, unknown>;

  // Extract a short teaser paragraph for the "tips" card, if the rank has a
  // flat guide. Chaptered guides have no single top-level teaser, so we render
  // the tips card without a preview paragraph.
  const getTeaserParagraph = (rankKey: string): string => {
    const guide = getRankGuide(guidesPages, rankKey as RankSlug);
    if (!guide || guide.format !== 'flat') return '';
    const first = guide.pages[0]?.paragraphs[0];
    return first === undefined ? '' : paragraphToPlainText(first);
  };
  const hasGuideFor = (rankKey: string): boolean =>
    getRankGuide(guidesPages, rankKey as RankSlug) !== null;

  // -----------------------------------------------------------------------
  // Mukyu (無級) — UI-only rank, not stored in DB.
  // Renders a dedicated detail page with criteria, tips, and requirements
  // sourced entirely from i18n, bypassing the DB validation path.
  // -----------------------------------------------------------------------
  if (isMukyuSlug(slug)) {
    const beltColor = getBeltColorHex(slug);
    // ranks.rankNames.<slug>: ranks.rankNames.mukyu (this branch is guarded by isMukyuSlug)
    const rankName = t(`rankNames.${slug}`);
    const mukyuRequirements = t.raw('detail.mukyuRequirements') as string[];
    const mukyuRelatedLinks = t.raw('detail.mukyuRelatedLinks') as {
      learnArticle: string;
      practiceLink: string;
      learnArticleLabel: string;
      practiceLabel: string;
    };

    const hasGuide = hasGuideFor(slug);
    const firstFlatParagraph = getTeaserParagraph(slug);

    return (
      <PageLayout
        title={rankName}
        locale={locale}
        breadcrumb={[
          { label: tDojo('pageTitle'), href: '/dojo' },
          { label: t('pageTitle'), href: '/dojo/ranks' },
          { label: rankName },
        ]}
      >
        <RankHeader
          beltColor={beltColor}
          trailing={<RankAchievedBadge slug={slug} label={t('detail.achieved')} />}
        >
          {t('requirements')}
        </RankHeader>

        {/* ranks.detail.criteriaDescriptions.<slug>: ranks.detail.criteriaDescriptions.mukyu (this branch is guarded by isMukyuSlug) */}
        <CriteriaSection description={t(`detail.criteriaDescriptions.${slug}`)} t={t} />

        {hasGuide && (
          <TipsCard
            slug={slug}
            teaser={firstFlatParagraph}
            locale={locale}
            rankName={rankName}
            t={t}
          />
        )}

        {/* Requirements */}
        <div className="space-y-4">
          <SectionTitle>{t('detail.requirements')}</SectionTitle>
          <RequirementsList
            className="space-y-3"
            iconSize="size-5"
            textSize="text-base"
            items={mukyuRequirements}
          />
        </div>

        {/* Related links */}
        <div className="space-y-3">
          <p className="text-foreground/80">{mukyuRelatedLinks.learnArticle}</p>
          <GuideLinkCard
            items={[
              {
                label: mukyuRelatedLinks.learnArticleLabel,
                href: `/${locale}/learn/notation/algebraic-notation`,
              },
            ]}
          />
          <p className="text-foreground/80">{mukyuRelatedLinks.practiceLink}</p>
          <GuideLinkCard
            items={[
              {
                label: mukyuRelatedLinks.practiceLabel,
                href: `/${locale}/practice/algebraic-notation`,
              },
            ]}
          />
        </div>

        {nativeAd && <NativeAdCard creative={nativeAd} locale={locale} variant="card" />}

        <RankNavigation locale={locale} slug={slug} t={t} />
      </PageLayout>
    );
  }

  // -----------------------------------------------------------------------
  // Standard ranks (5kyū–1dan) — DB-backed with challenge score requirements
  // -----------------------------------------------------------------------
  const result = await getValidatedRank(slug);
  if (!result) notFound();
  const { rankSlug, requirements } = result;

  const beltColor = getBeltColorHex(rankSlug);
  // ranks.rankNames.<RankSlug>: ranks.rankNames.5kyu, ranks.rankNames.4kyu, ranks.rankNames.3kyu, ranks.rankNames.2kyu, ranks.rankNames.1kyu, ranks.rankNames.1dan (getValidatedRank checks ALL_RANK_SLUGS; mukyu returned above)
  const rankName = t(`rankNames.${rankSlug}`);

  // Check if a criteria description exists for this slug
  const criteriaDescriptions = t.raw('detail.criteriaDescriptions') as Record<string, string>;
  const hasCriteriaDescription = rankSlug in criteriaDescriptions;

  // Check if guide pages exist for this slug
  const hasGuide = hasGuideFor(rankSlug);
  const firstDbGuideParagraph = getTeaserParagraph(rankSlug);

  return (
    <PageLayout
      title={rankName}
      locale={locale}
      breadcrumb={[
        { label: tDojo('pageTitle'), href: '/dojo' },
        { label: t('pageTitle'), href: '/dojo/ranks' },
        { label: rankName },
      ]}
    >
      <RankHeader
        beltColor={beltColor}
        trailing={<RankAchievedBadge slug={rankSlug} label={t('detail.achieved')} />}
      >
        {t('requirements')}
      </RankHeader>

      {/* ranks.detail.criteriaDescriptions.<RankSlug>: ranks.detail.criteriaDescriptions.5kyu, ranks.detail.criteriaDescriptions.4kyu, ranks.detail.criteriaDescriptions.3kyu, ranks.detail.criteriaDescriptions.2kyu, ranks.detail.criteriaDescriptions.1kyu, ranks.detail.criteriaDescriptions.1dan (getValidatedRank checks ALL_RANK_SLUGS; mukyu returned above) */}
      {hasCriteriaDescription && (
        <CriteriaSection description={t(`detail.criteriaDescriptions.${rankSlug}`)} t={t} />
      )}

      {hasGuide && (
        <TipsCard
          slug={rankSlug}
          teaser={firstDbGuideParagraph}
          locale={locale}
          rankName={rankName}
          t={t}
        />
      )}

      {/* Score requirements */}
      <div className="space-y-4">
        <SectionTitle>{t('detail.requirements')}</SectionTitle>
        <RequirementsList
          className="space-y-3"
          iconSize="size-5"
          textSize="text-base"
          items={buildRequirementItems(requirements, locale, t)}
        />
      </div>

      {/* Benefits — dan-tier only (ad-free entitlement). Placed last so the
          layout up through Requirements stays identical across every rank
          page; this is the only section that varies by rank. Hardcoded to
          1dan rather than driven by rank data: today only 1dan carries a
          benefit, and `hasDanTierRank` is intentionally derived from
          `user_ranks`, not materialized (ranks are never revoked, so the
          perk needs no grant row; `hasAdFreeEntitlement` in
          src/lib/ads/ad-free-entitlement.ts ORs it with the other sources).
          Add a data-driven benefits list if a second rank ever needs one. */}
      {rankSlug === '1dan' && (
        <div className="space-y-2">
          <SectionTitle>{t('detail.benefits')}</SectionTitle>
          <p className="text-emerald-600 dark:text-emerald-400">{t('detail.benefitsAdFree')}</p>
        </div>
      )}

      {nativeAd && <NativeAdCard creative={nativeAd} locale={locale} variant="card" />}

      <RankNavigation locale={locale} slug={rankSlug} t={t} />
    </PageLayout>
  );
}
