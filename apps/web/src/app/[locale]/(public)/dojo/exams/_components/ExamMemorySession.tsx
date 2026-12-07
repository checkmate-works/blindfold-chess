'use client';

import { type ReactNode, useCallback, useMemo, useState } from 'react';

import { Button } from '@/app/_components';
import { Link } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';
import type { MemoryExamProblem } from '@blindfold-chess/features/dojo-journey';
import type { EarnedRankSlug } from '@blindfold-chess/features/dojo-ranks';
import { FaPlay } from 'react-icons/fa';

import { PositionDetailLayout } from '@/app/[locale]/(public)/practice/(free-play)/_components/PositionDetailLayout';
import {
  PositionMemorySessionView,
  type SessionCompletePayload,
} from '@/app/[locale]/(public)/practice/(free-play)/position-memory/_components/session/PositionMemorySessionView';
import { SectionTitle } from '@/app/[locale]/_components';
import type { BreadcrumbItem } from '@/app/[locale]/_components/Breadcrumb';
import { TEXT_LINK_CLASSES, TEXT_LINK_MUTED_CLASSES } from '@/app/[locale]/_lib/link-classes';
import type { Locale } from '@/app/[locale]/_lib/types';

import { useExamSubmission } from '../_hooks/use-exam-submission';
import { ExamOutcome } from './ExamOutcome';

type Props = {
  rank: EarnedRankSlug;
  problem: MemoryExamProblem;
  /** Name of the rank a player has to hold before a pass is recorded. */
  prevRankName: string;
  title: string;
  locale: Locale;
  breadcrumbItems: BreadcrumbItem[];
  /**
   * What the page shows beside the start button before the attempt starts —
   * the problem's description section, rendered on the server.
   */
  intro: ReactNode;
};

/**
 * The position-memory problem of a rank's exam: the ordinary single-position
 * session, timed to the problem's memorize seconds, whose recreation is sent
 * to the server for grading.
 *
 * The page opens the way a free-play problem opens on its detail page,
 * {@link Props.intro} in the wide column and the start button beside it, so
 * the memorize clock does not start the moment the problem is opened from
 * the exam's list. Once started, the session and then the verdict take the
 * whole width of the panel, as a free-play session does. A retry mounts a
 * fresh session straight away, as the condition has already been read.
 */
export function ExamMemorySession({
  rank,
  problem,
  prevRankName,
  title,
  locale,
  breadcrumbItems,
  intro,
}: Props) {
  const t = useTranslations('dojoExam');
  const tDetail = useTranslations('practice.positionMemory.detail');
  const [started, setStarted] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { verdict, submit, fail, reset } = useExamSubmission(rank, 'position_memory');

  const presetPositions = useMemo(
    () => [{ fen: problem.fen, isBlackToMove: isBlackToMoveFromFen(problem.fen) }],
    [problem.fen]
  );

  const handleSessionComplete = useCallback(
    ({ results }: SessionCompletePayload) => {
      const item = results[0];
      // A quit run (`s` = skipped) has no recreation worth grading.
      if (!item || item.s === 1) {
        fail();
        return;
      }
      submit({ fen: item.r });
    },
    [submit, fail]
  );

  const handleRetry = useCallback(() => {
    reset();
    setAttempt((n) => n + 1);
  }, [reset]);

  if (!started) {
    return (
      <PositionDetailLayout
        title={title}
        locale={locale}
        breadcrumbItems={breadcrumbItems}
        aside={
          <>
            <SectionTitle>{tDetail('solveSection')}</SectionTitle>
            <div className="space-y-6">
              <Button
                onClick={() => setStarted(true)}
                variant="primary"
                size="lg"
                icon={<FaPlay />}
                fullWidth
              >
                {t('start')}
              </Button>
              <div className="flex flex-col items-center gap-2">
                <Link
                  href="/practice/position-memory/tutorial"
                  className={`text-sm ${TEXT_LINK_CLASSES}`}
                >
                  {tDetail('tutorialLink')}
                </Link>
                <Link href={`/dojo/exams/${rank}`} className={`text-sm ${TEXT_LINK_MUTED_CLASSES}`}>
                  {t('backToExam')}
                </Link>
              </div>
            </div>
          </>
        }
      >
        {intro}
      </PositionDetailLayout>
    );
  }

  const shell = (body: ReactNode) => (
    <PositionDetailLayout title={title} locale={locale} breadcrumbItems={breadcrumbItems}>
      {body}
    </PositionDetailLayout>
  );

  if (verdict.kind !== 'idle') {
    return shell(
      <ExamOutcome
        rank={rank}
        verdict={verdict}
        prevRankName={prevRankName}
        onRetry={handleRetry}
      />
    );
  }

  return shell(
    <PositionMemorySessionView
      key={attempt}
      timeLimit={problem.memorizeSeconds}
      shuffle={false}
      presetPositions={presetPositions}
      displayMode="board"
      behavior={{
        // No pause: the memorize seconds are the problem's condition.
        enablePause: false,
        skipBehavesAsQuit: true,
        showSkipButton: false,
        skipProblemResult: true,
      }}
      // Leaving goes back to the problem list instead of through the quit
      // dialog; nothing is recorded for an unfinished attempt either way.
      exitAction={
        <Link href={`/dojo/exams/${rank}`} className={`text-sm ${TEXT_LINK_MUTED_CLASSES}`}>
          {t('backToExam')}
        </Link>
      }
      onSessionComplete={handleSessionComplete}
    />
  );
}
