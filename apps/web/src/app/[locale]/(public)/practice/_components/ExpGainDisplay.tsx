import type { ExpInfo } from '@blindfold-chess/features/exp';

import { StreakNote } from './StreakNote';

type Props = {
  expInfo: ExpInfo | null;
  /** Spacing around the card; defaults to the gap it takes on a result screen. */
  className?: string;
};

/**
 * Displays earned EXP, current level, and level progress bar on the practice
 * result screen. Rendered as a Server Component — the `expInfo` is fetched by
 * the result page Server Component via `getExpInfoBySource` (keyed off the
 * `?grant=<challenge_result_id>` query param) and passed in as a prop.
 *
 * Renders `null` when `expInfo` is null (e.g., unauthenticated users, direct
 * access without a `grant` param, or when the event is not found).
 *
 * The streak note beside the label is the streak's main place on the site:
 * an Exp grant is what records a practice day, so this card is on screen
 * exactly when there is a day to count.
 */
export function ExpGainDisplay({ expInfo, className = 'mt-4' }: Props) {
  if (!expInfo) return null;

  const { earnedExp, level, levelUp, progressPercent } = expInfo;

  return (
    <div className={`${className} rounded-lg border border-border bg-card p-4`}>
      {/* Earned EXP */}
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-muted-foreground">
          EXP
          <StreakNote />
        </span>
        <span className="text-lg font-bold text-primary">+{earnedExp} EXP</span>
      </div>

      {/* Level and progress */}
      <div className="mt-3">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-sm font-semibold text-foreground">Lv.{level}</span>
          <span className="text-xs text-muted-foreground">{progressPercent}%</span>
        </div>
        <div className="w-full bg-secondary rounded-full h-2">
          <div
            className="bg-primary h-2 rounded-full transition-all duration-500"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Level up notification */}
      {levelUp && (
        <div className="mt-3 text-center">
          <span className="inline-block rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">
            Level Up!
          </span>
        </div>
      )}
    </div>
  );
}
