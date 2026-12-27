/**
 * Dojo (道場)
 *
 * @description
 * The belt ladder from 無級 to 初段, laid out as the mobile app's dojo tab
 * so a player sees the same screen in both: the current rank over the
 * ladder, the next goal with how far each of its stages is (learn,
 * practice, exam) and a button to the next step, its requirements, then every
 * rank as one row of the road to black belt. The page's frame (header, title, breadcrumb, footer) is the
 * web's own; what sits inside it follows the app.
 *
 * The rank is the viewer's highest one; signed out there is none, so the goal
 * is 5kyu and a line under the ladder says an account records it. The stages
 * and which requirements are met come from the rank's journey
 * (`buildRankJourney`, shared with the app) over the viewer's server record
 * (`getJourneyInput`).
 *
 * On a phone the sections stack in the app's order. On a wide screen the
 * ladder spans the panel and the next goal with its requirements sits beside
 * the road to black belt, rather than one phone-width column down a wide
 * panel.
 *
 * A publish that would earn a rank (`PublishNudgeBanner`) is a web-only
 * prompt: games are published here, so it stays, right under the ladder.
 *
 * @flow
 * 1. The next goal's button opens the first thing not done yet: the guide at
 *    its first unread page, a challenge, or a requirement
 * 2. A requirement row opens where it is met (the challenge, the exam
 *    problem, the game setup)
 * 3. A rank row, or the rank's segment of the ladder, opens the rank's page
 * 4. A stage cell of the next goal opens that stage's list: the guide index,
 *    the practice list, the rank's page with its requirements
 * 5. The title's "?" walks through the ladder, the next goal, its
 *    requirements and the road to black belt
 */
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { CelebrationMark } from '@/app/_components/ToneIcons';
import { buildRankJourney } from '@blindfold-chess/features/dojo-journey';
import { nextRankSlug } from '@blindfold-chess/features/dojo-ranks';

import { getOptionalUser } from '@/lib/auth';
import { getHighestRank } from '@/lib/dojo/highest-rank';
import { getJourneyInput } from '@/lib/dojo/journey-input';

import { PublishNudgeBanner } from '@/app/[locale]/(public)/games/_components/PublishNudgeBanner';
import { HelpTourButton, PageLayout } from '@/app/[locale]/_components';
import type { HelpStep } from '@/app/[locale]/_components';
import { TEXT_LINK_CLASSES } from '@/app/[locale]/_lib/link-classes';
import { createPageMetadata } from '@/app/[locale]/_lib/metadata';
import type { LocalePageProps } from '@/app/[locale]/_lib/types';

import { DojoRankLadder } from './_components/DojoRankLadder';
import { NextStepButton } from './_components/NextStepButton';
import { RankGoalCard } from './_components/RankGoalCard';
import { RankJourneyList } from './_components/RankJourneyList';
import { RankRequirementList } from './_components/RankRequirementList';
import { RankStageProgress } from './_components/RankStageProgress';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: LocalePageProps): Promise<Metadata> {
  return createPageMetadata({ params, namespace: 'metadata.dojo', path: 'dojo' });
}

const TOUR_IDS = {
  ladder: 'dojo-ladder',
  goal: 'dojo-goal',
  requirements: 'dojo-requirements',
  journey: 'dojo-journey',
} as const;

export default async function DojoPage({ params }: LocalePageProps) {
  const { locale } = await params;
  const [t, tHelp, user] = await Promise.all([
    getTranslations({ locale, namespace: 'dojo' }),
    getTranslations({ locale, namespace: 'dojo.help' }),
    getOptionalUser(),
  ]);

  const highest = user ? ((await getHighestRank(user.id)) ?? undefined) : undefined;
  const next = nextRankSlug(highest);
  const journey = next
    ? buildRankJourney(next, await getJourneyInput(user?.id, highest))
    : undefined;

  const helpSteps: HelpStep[] = (
    [
      ['ladder', 'bottom'],
      ['goal', 'top'],
      ...(journey ? ([['requirements', 'top']] as const) : []),
      ['journey', 'top'],
    ] as const
  ).map(([key, side]) => ({
    targetId: TOUR_IDS[key],
    // dojo.help.ladder, dojo.help.goal, dojo.help.requirements, dojo.help.journey
    title: tHelp(`${key}.title`),
    description: tHelp(`${key}.description`),
    side,
    align: 'center',
  }));

  return (
    <PageLayout
      title={t('pageTitle')}
      titleAction={<HelpTourButton steps={helpSteps} label={tHelp('label')} />}
      locale={locale}
      breadcrumb={[{ label: t('pageTitle') }]}
      panelClassName="space-y-6"
    >
      <section className="space-y-2" data-tour-id={TOUR_IDS.ladder}>
        <DojoRankLadder locale={locale} highest={highest} />
        {!user && (
          <p className="text-sm leading-[21px] text-muted-foreground">
            {t('signInNote')}{' '}
            <Link
              href={`/${locale}/sign-in?next=${encodeURIComponent(`/${locale}/dojo`)}`}
              className={TEXT_LINK_CLASSES}
            >
              {t('signInLink')}
            </Link>
          </p>
        )}
      </section>

      {/* A game that already satisfies an unearned rank, one publish away.
          Renders nothing otherwise. */}
      <PublishNudgeBanner locale={locale} />

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-8">
        <div className="space-y-6">
          <section className="lg:space-y-3" data-tour-id={TOUR_IDS.goal}>
            {/* Two columns: the road to black belt opens with its heading, so
                this column opens with one too, at the same height. The card's
                caption says the same and is hidden at this width. */}
            <h2 className="hidden text-lg font-bold text-foreground lg:block">
              {next ? t('nextGoal') : t('currentRank')}
            </h2>
            {next && journey ? (
              <RankGoalCard locale={locale} slug={next} eyebrow={t('nextGoal')}>
                <RankStageProgress locale={locale} journey={journey} />
                <NextStepButton locale={locale} journey={journey} />
              </RankGoalCard>
            ) : (
              <RankGoalCard locale={locale} slug="1dan" achieved>
                <p className="text-sm leading-[21px] text-foreground">
                  {t('allAchieved')}
                  <CelebrationMark size={18} className="ml-1 inline align-[-3px]" />
                </p>
              </RankGoalCard>
            )}
          </section>
          {journey && (
            <RankRequirementList locale={locale} journey={journey} tourId={TOUR_IDS.requirements} />
          )}
        </div>
        <RankJourneyList locale={locale} highest={highest} tourId={TOUR_IDS.journey} />
      </div>
    </PageLayout>
  );
}
