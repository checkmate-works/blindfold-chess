'use client';

import type { ReactNode } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { Button } from '@/app/_components';
import type { ExpInfo } from '@blindfold-chess/features/exp';
import { FaRedo } from 'react-icons/fa';

import { CardLink, SectionTitle } from '@/app/[locale]/_components';
import { TEXT_LINK_CLASSES } from '@/app/[locale]/_lib/link-classes';
import type { Locale } from '@/app/[locale]/_lib/types';

import type {
  PracticeCompleteLabels,
  ProblemResult,
  ScoreStats,
} from '../_lib/practice-complete-types';
import { ExpGainDisplay } from './ExpGainDisplay';
import { PracticeCompleteSummary } from './PracticeCompleteSummary';
import { ProblemResultList } from './ProblemResultList';
import { RankAchievementModal } from './RankAchievementModal';

type Props = {
  score: number;
  total: number;
  onTryAgain: () => void;
  locale: Locale;
  labels: PracticeCompleteLabels;
  relatedModule?: {
    href: string;
    icon: ReactNode;
    title: string;
    description: string;
    sectionTitle?: string;
  };
  averageTimeText?: string;
  scoreStats?: ScoreStats;
  problemResults?: ProblemResult[];
  onExit?: () => void;
  children?: React.ReactNode;
  otherPracticeLink?: {
    href: string;
    label: string;
  };
  /**
   * Slot rendered directly under the EXP card — that is, right after the
   * score summary, before any problem list or module-specific children.
   * Holds the guest sign-up banner, or — for a signed-in player on a module
   * that keeps records — the record comparison. The two are mutually
   * exclusive by auth, and sit in the same place so the page keeps one
   * shape either way.
   *
   * It used to sit just above the action buttons. On modules with a
   * problem list (diagonal quiz, route planner) that put it below the fold,
   * where nobody found it; here it is the first thing after the score,
   * which is also where the EXP card the record complements already is.
   */
  afterExp?: React.ReactNode;
  /**
   * The screen's native ad card, server-rendered by the result page and
   * placed between the action buttons and the Related Learning block.
   *
   * This slot was `beforeRelatedContent`, a hole left by the fixed banner
   * placements that were retired with the `banner` kind — nothing had passed
   * anything to it since. It is named for what goes in it now, because a
   * generic "content before the related block" is exactly the kind of slot
   * something announces itself in later.
   *
   * Not inside the Related Learning block: that heading is a promise about
   * what follows, and only two modules pass a `relatedModule` at all, so on
   * most screens the ad would be the only thing under a heading it does not
   * belong to. The card carries its own sponsor line and disclosure badge, so
   * it needs no heading of its own either.
   */
  nativeAd?: React.ReactNode;
  /** EXP gained info for the current result, fetched server-side and passed down. */
  expInfo?: ExpInfo | null;
};

export function PracticeComplete({
  score,
  total,
  onTryAgain,
  locale,
  labels,
  relatedModule,
  averageTimeText,
  scoreStats,
  problemResults,
  onExit,
  children,
  otherPracticeLink,
  afterExp,
  nativeAd,
  expInfo = null,
}: Props) {
  const router = useRouter();

  return (
    <>
      <PracticeCompleteSummary
        score={score}
        total={total}
        labels={labels}
        averageTimeText={averageTimeText}
        scoreStats={scoreStats}
      />

      <ExpGainDisplay expInfo={expInfo} />

      {/* Sign-up banner (guest) or record comparison (member) — see `afterExp`. */}
      {afterExp}

      {problemResults && <ProblemResultList problemResults={problemResults} labels={labels} />}

      {/* Custom children (e.g. Route Planner results) */}
      {children}

      <div className="space-y-3 mt-6">
        <Button
          onClick={onTryAgain}
          variant="primary"
          size="lg"
          fullWidth
          icon={<FaRedo />}
          className="rounded-lg"
        >
          {labels.tryAgain}
        </Button>

        <Button
          onClick={onExit ? onExit : () => router.push(`/${locale}/practice`)}
          variant="secondary"
          size="lg"
          fullWidth
          className="rounded-lg"
        >
          {labels.morePractice}
        </Button>

        {otherPracticeLink && (
          <div className="text-center pt-2">
            <Link
              href={otherPracticeLink.href}
              className={`text-sm font-medium ${TEXT_LINK_CLASSES}`}
            >
              {otherPracticeLink.label}
            </Link>
          </div>
        )}
      </div>

      {nativeAd && <div className="mt-12">{nativeAd}</div>}

      {/* Related learning module */}
      {relatedModule && (
        <div className="mt-12 space-y-3">
          <SectionTitle>
            {relatedModule.sectionTitle || labels.relatedLearning || 'Related Learning'}
          </SectionTitle>
          <CardLink
            href={relatedModule.href}
            icon={relatedModule.icon}
            title={relatedModule.title}
            description={relatedModule.description}
            locale={locale}
          />
        </div>
      )}

      <RankAchievementModal locale={locale} />
    </>
  );
}
