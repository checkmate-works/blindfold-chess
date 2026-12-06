'use client';

import { useState } from 'react';

import { WarningMark } from '@/app/_components/ToneIcons';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import type { AlgebraicNotation, Side } from '@blindfold-chess/types';

import type { BreadcrumbItem } from '@/app/[locale]/_components/Breadcrumb';
import { HelpTourButton } from '@/app/[locale]/_components/HelpTourButton';
import type { HelpStep } from '@/app/[locale]/_components/HelpTourButton';
import { PageLayout } from '@/app/[locale]/_components/PageLayout';
import type { Locale } from '@/app/[locale]/_lib/types';

import { RecallClient } from './RecallClient';
import type { RecallFeedback } from './RecallClient';

type Props = {
  locale: Locale;
  pgn: string;
  moves?: AlgebraicNotation[];
  playerColor: Side;
  initialOffset: number;
  /**
   * Starting value of "auto-fill opponent's moves", from the URL's
   * `autoOpponent` param. The user can toggle it mid-review; "play again"
   * keeps whatever they left it on rather than reverting to this.
   */
  initialAutoOpponent: boolean;
  startingFen?: string;
  gameId?: string;
  /**
   * Validated same-origin return path for the summary's back link (the
   * mid-game recall entry sets it to the live game's URL). Undefined for the
   * finished-game deep-link and the paste-PGN flow.
   */
  returnTo?: string;
  breadcrumbItems: BreadcrumbItem[];
};

export function RecallSessionClient({
  locale,
  pgn,
  moves,
  playerColor,
  initialOffset,
  initialAutoOpponent,
  startingFen,
  gameId,
  returnTo,
  breadcrumbItems,
}: Props) {
  const t = useTranslations('recall');
  const [feedback, setFeedback] = useState<RecallFeedback | null>(null);
  // Bumping this remounts RecallClient, resetting the whole review (moves,
  // log, completion) to a clean run — the "play again" action.
  const [runId, setRunId] = useState(0);
  // "Play again" must start from move 1. The review writes its progress into
  // the URL's `offset` as you play (see use-recall-init), so by completion
  // the URL points at the end — reusing it on remount would re-complete
  // instantly. Once the user restarts, force offset 0 and ignore the initial prop.
  const [forceStartOver, setForceStartOver] = useState(false);
  // The help tour explains the live review controls (input, "don't know",
  // settings, moves). Once the review is completed those panels are replaced by
  // the summary, so the tour has nothing left to point at — hide it.
  const [isCompleted, setIsCompleted] = useState(false);

  const effectiveOffset = forceStartOver ? 0 : initialOffset;
  // The remount on "play again" would reset the review's auto-opponent toggle
  // to its starting value, silently undoing a change the user made mid-review.
  // RecallClient hands back the value it ended on, and the next run starts
  // from it.
  const [runAutoOpponent, setRunAutoOpponent] = useState(initialAutoOpponent);

  const helpSteps: HelpStep[] = [
    {
      targetId: 'recall-input',
      title: t('help.input.title'),
      description: t('help.input.description'),
      side: 'bottom',
      align: 'start',
    },
    {
      targetId: 'recall-dont-know',
      title: t('help.dontKnow.title'),
      description: t('help.dontKnow.description'),
      side: 'top',
      align: 'center',
    },
    {
      // Gear is now pinned to the board's top-right corner, matching
      // games/play's BoardSettingsButton — mirror its tour placement too
      // (see PlayHelpTour's 'play-settings-gear' step).
      targetId: 'recall-settings',
      title: t('help.settings.title'),
      description: t('help.settings.description'),
      side: 'bottom',
      align: 'end',
    },
    {
      targetId: 'recall-moves',
      title: t('help.moves.title'),
      description: t('help.moves.description'),
      side: 'left',
      align: 'start',
    },
  ];

  // Title color follows the latest feedback tone, mirroring the play screen's
  // live status title.
  const titleToneClass =
    feedback?.tone === 'incorrect'
      ? 'text-destructive'
      : feedback?.tone === 'correct'
        ? 'text-success'
        : feedback?.tone === 'skipped'
          ? 'text-muted-foreground'
          : '';

  return (
    <PageLayout
      title={
        <span className={`truncate block ${titleToneClass}`}>
          {/* A wrong move leads with a warning mark, as the play screen's
              invalid-move title does. */}
          {feedback?.tone === 'incorrect' && (
            <WarningMark size={22} className="mr-2 inline align-[-3px]" />
          )}
          {feedback ? feedback.text : t('title')}
        </span>
      }
      titleAction={!isCompleted && <HelpTourButton steps={helpSteps} label={t('help.label')} />}
      locale={locale}
      breadcrumb={breadcrumbItems}
    >
      <RecallClient
        key={runId}
        pgn={pgn}
        moves={moves}
        playerColor={playerColor}
        autoOpponent={runAutoOpponent}
        initialOffset={effectiveOffset}
        startingFen={startingFen}
        gameId={gameId}
        returnTo={returnTo}
        onFeedbackChange={setFeedback}
        onCompletedChange={setIsCompleted}
        onRestart={({ autoOpponent }) => {
          setRunAutoOpponent(autoOpponent);
          setForceStartOver(true);
          setRunId((n) => n + 1);
        }}
      />
    </PageLayout>
  );
}
