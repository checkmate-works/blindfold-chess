'use client';

import { useEffect, useState } from 'react';

import { Button } from '@/app/_components';
import { InfoModal } from '@/app/_components/InfoModal';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import {
  type GameRankGoal,
  type GameStart,
  type GoalCondition,
  gameRankGoal,
  goalConditions,
  goalFix,
  goalSettingsMet,
} from '@blindfold-chess/features/dojo-journey';
import { RANK_SLUGS, type RankSlug } from '@blindfold-chess/features/dojo-ranks';
import { HiCheckCircle, HiInformationCircle, HiXCircle } from 'react-icons/hi2';
import { IoRibbonOutline } from 'react-icons/io5';

import { getCurrentUserAchievedRankSlugs } from '@/app/[locale]/(public)/dojo/ranks/_actions/getCurrentUserAchievedRankSlugs';
import { useAuth } from '@/app/[locale]/_contexts/AuthContext';
import type { PerGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';
import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

type Props = {
  /** The settings of the game being set up. */
  settings: PerGamePreferences;
  onSettingsChange: (updates: Partial<PerGamePreferences>) => void;
  /**
   * How the game starts. A set-up position (`startingFen`) or pre-played
   * moves (`setupPlies`, an opening or a PGN) never count for 1dan.
   */
  start?: GameStart;
};

/** The highest rank in the viewer's display achieved set, in ladder order. */
function highestOf(achieved: readonly string[]): RankSlug | undefined {
  return RANK_SLUGS.filter((slug) => achieved.includes(slug)).at(-1);
}

/**
 * The game rank the viewer aims a won game at (1kyu, then 1dan), or
 * undefined until known and once both are held. Signed out, the goal is 1kyu.
 */
function useGameRankGoal(): { goal: GameRankGoal | undefined; signedIn: boolean } {
  const { user, isLoading } = useAuth();
  const [achieved, setAchieved] = useState<readonly string[] | undefined>();

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
      setAchieved([]);
      return;
    }
    let cancelled = false;
    getCurrentUserAchievedRankSlugs()
      .then((slugs) => {
        if (!cancelled) setAchieved(slugs);
      })
      .catch(() => {
        // Non-load-bearing: without the ranks the button stays hidden.
      });
    return () => {
      cancelled = true;
    };
  }, [user, isLoading]);

  return {
    goal: achieved === undefined ? undefined : gameRankGoal(highestOf(achieved)),
    signedIn: user !== null && user !== undefined,
  };
}

/**
 * What a won game needs for the next game rank (1kyu, then 1dan), beside the
 * game setup's settings heading.
 *
 * The requirement itself is one short line on the dojo's lists and buttons;
 * the conditions behind it are set out here, where the settings that meet
 * them are chosen, and each is checked against those settings with the
 * shared predicates the server grades the won game with
 * (`@blindfold-chess/features/dojo-journey`'s `goalConditions`): a check for
 * one already met, a cross for one that is not, an info mark for what only
 * the game decides (1dan's peeks, and keeping the board hidden). When a
 * setting can fix a cross, one button applies the smallest such change
 * (`goalFix`: Piece Color "All White" for 1kyu, Blindfold "Peek on demand"
 * for 1dan) to this game only, as the settings below would.
 *
 * The mobile app's AI-game setup has the same in a sheet behind a ribbon in
 * its header (`RankGoalSheet`), over the same shared logic.
 */
export function RankGoalButton({ settings, onSettingsChange, start }: Props) {
  const t = useTranslations('newGame.rankGoal');
  const tRanks = useTranslations('ranks');
  const tPrefs = useTranslations('Preferences.game');
  const { goal, signedIn } = useGameRankGoal();
  const [open, setOpen] = useState(false);

  if (!goal) return null;

  const { rank, requirement } = goal;
  const rankName = tRanks(`rankNames.${rank}`);
  const conditions = goalConditions(requirement, settings, start);
  const fix = goalFix(requirement, settings, start);
  const ready = goalSettingsMet(requirement, settings, start);
  const maxPeeks = requirement.type === 'game_publish_win_hidden_board' ? requirement.maxPeeks : 0;

  const fixLabel =
    fix?.pieceColors !== undefined
      ? t('apply', {
          setting: tPrefs('pieceColor'),
          // Preferences.game.pieceColorModes.white-only
          value: tPrefs(`pieceColorModes.${fix.pieceColors}`),
        })
      : fix?.boardVisibility !== undefined
        ? t('apply', {
            setting: tPrefs('boardVisibility'),
            // Preferences.game.boardVisibilities.peek
            value: tPrefs(`boardVisibilities.${fix.boardVisibility}`),
          })
        : undefined;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground transition-colors ${FOCUS_RING_CLASSES}`}
        data-testid="rank-goal-open"
      >
        <IoRibbonOutline className="size-4" aria-hidden="true" />
        {t('open', { rank: rankName })}
      </button>
      <InfoModal
        isOpen={open}
        onClose={() => setOpen(false)}
        title={t('title', { rank: rankName })}
      >
        <div className="space-y-4">
          <p className="font-semibold">
            {requirement.type === 'game_publish_win'
              ? tRanks('gamePublishWin')
              : tRanks('gamePublishWinHiddenBoard')}
          </p>
          <ul className="space-y-3">
            {conditions.map((condition) => (
              <ConditionItem key={condition.key} condition={condition} maxPeeks={maxPeeks} />
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">{ready ? t('ready') : t('notReady')}</p>
          {!signedIn && <p className="text-sm text-muted-foreground">{t('signInNote')}</p>}
          {fix && fixLabel && (
            <Button
              variant="primary"
              className="w-full"
              onClick={() => {
                onSettingsChange(fix);
                setOpen(false);
              }}
              data-testid="rank-goal-apply"
            >
              {fixLabel}
            </Button>
          )}
        </div>
      </InfoModal>
    </>
  );
}

function ConditionItem({ condition, maxPeeks }: { condition: GoalCondition; maxPeeks: number }) {
  const t = useTranslations('newGame.rankGoal');
  // newGame.rankGoal.conditions.{constrained,standardStart,boardHidden,peeks}
  const title = t(`conditions.${condition.key}`, { maxPeeks });
  // newGame.rankGoal.details.{constrained,standardStart,boardHidden}
  const detail =
    condition.key === 'peeks' || (condition.key === 'standardStart' && condition.met)
      ? undefined
      : t(`details.${condition.key}`);
  const Icon =
    condition.met === true
      ? HiCheckCircle
      : condition.met === false
        ? HiXCircle
        : HiInformationCircle;
  const iconClass =
    condition.met === true
      ? 'text-emerald-600 dark:text-emerald-400'
      : condition.met === false
        ? 'text-destructive'
        : 'text-muted-foreground';
  return (
    <li className="flex gap-2">
      <Icon className={`mt-0.5 size-5 shrink-0 ${iconClass}`} aria-hidden="true" />
      <div>
        <p className="text-sm">
          {title}
          {condition.met === false && <span className="sr-only">, {t('notMet')}</span>}
        </p>
        {detail && <p className="text-xs text-muted-foreground mt-0.5">{detail}</p>}
      </div>
    </li>
  );
}
