/**
 * Dojo (道場 — "training hall")
 *
 * @description
 * Single-page view of the user's current belt rank, the requirements for the
 * next rank, and a per-rank curriculum table of contents. Reuses the ranks
 * system primitives (belt colors, RankCard) but focuses on the single "what
 * should I do next?" question instead of listing every rank. Public page —
 * unauthenticated users see the unranked (mukyu / white belt) state.
 *
 * @flow
 * 1. Fetch all ranks and the current user's achieved ranks.
 * 2. Resolve the current rank, the next rank, its CTA and the curriculum
 *    cutoff via `resolveDojoNextStep` (`_lib/resolve-next-step.ts`).
 * 3. Render: belt strip (current), next rank RankCard + action links,
 *    curriculum TOC accordion.
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { CelebrationMark } from '@/app/_components/ToneIcons';

import { getNativeAdCreatives } from '@/lib/ads/ad';
import { DOJO_NATIVE_AD_SLOT } from '@/lib/ads/registry';
import { getOptionalUser } from '@/lib/auth';
import type { RankSlug } from '@/lib/db/data/ranks';
import { resolveAchievedSlugs, resolveDisplayAchievedSlugs } from '@/lib/dojo/rank-progression';
import { getAllRanks, getUserAchievedRankIds } from '@/lib/dojo/rank-queries';
import { buildGuideHrefBySlug } from '@/lib/guides/guideHrefBySlug';

import { RankCard } from '@/app/[locale]/(public)/dojo/ranks/_components/RankCard';
import { getBeltColorHex } from '@/app/[locale]/(public)/dojo/ranks/_lib/belt-colors';
import { buildRequirementItems } from '@/app/[locale]/(public)/dojo/ranks/_lib/requirement-items';
import { PublishNudgeBanner } from '@/app/[locale]/(public)/games/_components/PublishNudgeBanner';
import {
  CurriculumToc,
  HelpTourButton,
  PageLayout,
  SectionTitle,
} from '@/app/[locale]/_components';
import type { HelpStep } from '@/app/[locale]/_components';
import { NativeAdCard } from '@/app/[locale]/_components/NativeAdCard';
import { TEXT_LINK_CLASSES } from '@/app/[locale]/_lib/link-classes';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocalePageProps } from '@/app/[locale]/_lib/types';

import { BeltStrip } from './_components/BeltStrip';
import { NextRankRequirements } from './_components/NextRankRequirements';
import { resolveDojoNextStep } from './_lib/resolve-next-step';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: LocalePageProps): Promise<Metadata> {
  return createPageMetadata({ params, namespace: 'metadata.dojo', path: 'dojo' });
}

export default async function DojoPage({ params }: LocalePageProps) {
  const { locale } = await params;
  // The rank master is viewer-independent, so it loads with the translations
  // and the supabase client instead of waiting behind the session lookup.
  const [t, tHelp, tRanks, tGuides, dbRanks, [nativeAd]] = await Promise.all([
    getTranslations({ locale, namespace: 'dojo' }),
    getTranslations({ locale, namespace: 'dojo.help' }),
    getTranslations({ locale, namespace: 'ranks' }),
    getTranslations({ locale, namespace: 'guides' }),
    getAllRanks(),
    getNativeAdCreatives(DOJO_NATIVE_AD_SLOT, locale),
  ]);
  const guidesPages = tGuides.raw('pages') as Record<string, unknown>;

  const guideHrefBySlug = buildGuideHrefBySlug(locale, guidesPages);

  const user = await getOptionalUser();

  const achievedRankIds = user ? await getUserAchievedRankIds(user.id) : new Set<string>();
  const achievedSlugs = resolveAchievedSlugs(dbRanks, achievedRankIds);
  // The curriculum TOC's checkmarks use the DISPLAY set (expanded + mukyu):
  // a 1dan holder with no kyū rows should still see every lower rank checked
  // off, not just 1dan itself. `resolveDojoNextStep` below stays on the
  // literal set — it doesn't matter for its output (current/next are both
  // about the highest level), but literal is the more honest default for
  // anything beyond pure display.
  const displayAchievedSlugs = resolveDisplayAchievedSlugs(achievedSlugs);

  // The whole "what should I do next?" decision (next rank, card state, CTA
  // destination, curriculum cutoff) is made in `resolveDojoNextStep`; this
  // page only translates and renders what it returns.
  const { current, next, nextCardState, cta, maxVisibleSlug, hasHiddenCurriculum } =
    resolveDojoNextStep({ dbRanks, achievedSlugs, locale });

  // Belt strip: current rank view, defaulting to mukyu (white belt) for
  // unauthenticated users or users who have not yet earned any rank.
  const beltSlug: RankSlug = current?.slug ?? 'mukyu';
  // ranks.rankNames.<slug> — mukyu, 5kyu, 4kyu, 3kyu, 2kyu, 1kyu, 1dan (ALL_RANK_SLUGS)
  const beltLabel = tRanks(`rankNames.${beltSlug}`);

  // RankCard props for the next rank (if any). Requirements are rendered as
  // standalone links beneath the card (not inside it), so no
  // requirementLabels are passed — RankCard simply omits the section.
  const nextCardProps =
    next && nextCardState
      ? {
          slug: next.slug,
          locale,
          beltColor: getBeltColorHex(next.slug),
          // ranks.rankNames.<slug> — 5kyu, 4kyu, 3kyu, 2kyu, 1kyu, 1dan (never mukyu: it is UI-only)
          rankName: tRanks(`rankNames.${next.slug}`),
          state: nextCardState,
          comingSoonLabel: tRanks('comingSoon'),
        }
      : null;

  // Standalone requirement items for the next rank — each renders as a link
  // directly to the relevant practice page (piece parameters already handled
  // by `buildRequirementItems`).
  const nextRequirementItems = next ? buildRequirementItems(next.requirements, locale, tRanks) : [];
  const nextBeltColor = next ? getBeltColorHex(next.slug) : getBeltColorHex('mukyu');

  // dojo.<labelKey> — startAiGame | viewAllPractices
  const ctaLabel = t(cta.labelKey);

  const helpSteps: HelpStep[] = [
    {
      targetId: 'dojo-current-rank',
      title: tHelp('overview.title'),
      description: tHelp('overview.description'),
      side: 'bottom',
      align: 'start',
    },
    {
      targetId: 'dojo-next-rank',
      title: tHelp('viewAllRanks.title'),
      description: tHelp('viewAllRanks.description'),
      side: 'top',
      align: 'center',
    },
  ];

  return (
    <PageLayout
      title={t('pageTitle')}
      titleAction={<HelpTourButton steps={helpSteps} label={tHelp('label')} />}
      locale={locale}
      breadcrumb={[{ label: t('pageTitle') }]}
    >
      {/* Section 1: Current rank belt */}
      <section className="space-y-3" data-tour-id="dojo-current-rank">
        <SectionTitle>{t('currentRankTitle')}</SectionTitle>
        <BeltStrip slug={beltSlug} rankName={beltLabel} />
      </section>

      {/* A promotion one publish away beats the "next rank to grind toward"
          section below it: if a game that never counted toward the rank
          already satisfies one the viewer hasn't earned, say so right after
          their current rank. Renders nothing otherwise. */}
      <PublishNudgeBanner locale={locale} className="mt-6" />

      {/* Section 2: Next rank */}
      <section
        className="mt-8 space-y-4"
        aria-labelledby="dojo-next-rank-title"
        data-tour-id="dojo-next-rank"
      >
        <h3
          id="dojo-next-rank-title"
          className="mb-0 text-left text-sm font-medium text-muted-foreground"
        >
          {t('nextRankTitle')}
        </h3>

        {nextCardProps ? (
          <>
            <RankCard {...nextCardProps} />

            {/* Centered "View all ranks" link directly below the card */}
            <div className="flex justify-center">
              <Link href={`/${locale}/dojo/ranks`} className={`text-sm ${TEXT_LINK_CLASSES}`}>
                {t('viewAllRanks')}
              </Link>
            </div>

            {/* Requirement items — rendered as a Zenn-style flat list
                  (same visual treatment as the curriculum TOC below) so
                  rows are tightly grouped under a single bordered card.
                  Intentionally differs from `/dojo/ranks/[slug]`, which keeps
                  the spaced `RequirementsList` look. */}
            <div className="mt-4 space-y-3">
              {nextRequirementItems.length > 0 ? (
                <NextRankRequirements items={nextRequirementItems} beltColor={nextBeltColor} />
              ) : (
                <p className="text-center text-sm text-muted-foreground">
                  {t('nextRankRequirementsComingSoon')}
                </p>
              )}

              {/* Centered CTA directly below the list — the practice index, or
                  the game setup once the next rank is earned by playing
                  (decided in `resolveDojoNextStep`). */}
              <div className="flex justify-center">
                <Link href={cta.href} className={`text-sm ${TEXT_LINK_CLASSES}`}>
                  {ctaLabel}
                </Link>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div className="rounded-lg border border-border bg-card p-4 sm:p-6">
              <p className="text-foreground">
                {t('allAchieved')}
                <CelebrationMark size={20} className="ml-1.5 inline align-[-4px]" />
              </p>
            </div>
            <div className="flex justify-center">
              <Link href={`/${locale}/dojo/ranks`} className={`text-sm ${TEXT_LINK_CLASSES}`}>
                {t('viewAllRanks')}
              </Link>
            </div>
            <div className="flex justify-center">
              <Link href={`/${locale}/practice`} className={`text-sm ${TEXT_LINK_CLASSES}`}>
                {t('viewAllPractices')}
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* Section 3: Curriculum table of contents */}
      <section className="mt-8 space-y-3">
        <SectionTitle>{t('curriculum.title')}</SectionTitle>
        <CurriculumToc
          achievedSlugs={displayAchievedSlugs}
          nextSlug={next?.slug ?? null}
          maxVisibleSlug={maxVisibleSlug}
          // ranks.rankNames.<slug> — mukyu, 5kyu, 4kyu, 3kyu, 2kyu, 1kyu, 1dan (ALL_RANK_SLUGS)
          rankName={(slug) => tRanks(`rankNames.${slug}`)}
          // dojo.curriculum.sections.<titleKey> — algebraicNotation, anchorPoints,
          // blindfoldLegalMoves, diagonals, chunking, memorisation (CURRICULUM)
          sectionTitle={(key) => t(`curriculum.sections.${key}`)}
          achievedLabel={t('curriculum.achieved')}
          guideHrefBySlug={guideHrefBySlug}
        />
        {/* "View all guides" only earns its place while the truncation is
            actually hiding curriculum content — for a player far enough along
            (e.g. 1kyu holders, next=1dan) the TOC above already IS the full
            guide list, and the link would open an identical page. */}
        {hasHiddenCurriculum && (
          <div className="flex justify-center">
            <Link href={`/${locale}/dojo/guides`} className={`text-sm ${TEXT_LINK_CLASSES}`}>
              {t('viewAllGuides')}
            </Link>
          </div>
        )}
      </section>

      {nativeAd && (
        <div className="mt-8">
          <NativeAdCard creative={nativeAd} locale={locale} variant="card" />
        </div>
      )}
    </PageLayout>
  );
}
