import { getLevelProgress } from "@blindfold-chess/features/exp";

/** What the mypage heading's level bar draws, in Exp within the level. */
export type LevelBar = {
  level: number;
  /** Exp earned since the level was reached. */
  current: number;
  /** Exp the level spans, from reaching it to reaching the next. */
  span: number;
  /** Exp still to earn before the next level. */
  remaining: number;
  /** `current / span`, clamped to 0–1. */
  ratio: number;
};

/**
 * The web mypage's level progress, from the account's total Exp alone.
 *
 * The level comes from the shared curve (`getLevelProgress`) rather than the
 * account's own `level` field, so the bar and the figures beside it always
 * agree with each other and with the web, which computes them the same way.
 */
export function levelBarOf(totalExp: number): LevelBar {
  const total = Math.max(totalExp, 0);
  const progress = getLevelProgress(total);
  const current = total - progress.currentLevelExp;
  const span = progress.nextLevelExp - progress.currentLevelExp;
  return {
    level: progress.level,
    current,
    span,
    remaining: Math.max(span - current, 0),
    ratio: Math.min(Math.max(progress.progress, 0), 1),
  };
}
