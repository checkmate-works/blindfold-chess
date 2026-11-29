/**
 * Mistake limit for challenge mode (shared across all menus).
 *
 * This value is shared by every challenge module (coordinate_quiz, legal_moves,
 * square_colors, ...). The session ends once the mistake count reaches this
 * number.
 *
 * A single value is used for all menus today. If per-menu limits become
 * necessary in the future, this should be migrated to a per-menu config table
 * or mapping. The following call sites would be affected by such a change:
 * - the `useTimedSession` call in each web challenge component
 * - the completion detection logic on the web dashboard (dashboard-utils.ts)
 * - the leaderboard display logic
 * - the mobile quadrants session, which plays by the challenge rules
 */
export const MISTAKE_LIMIT = 3;

/**
 * Time limit for challenge mode in seconds (shared across all menus).
 *
 * Challenges are always fixed to 60 seconds. Exposing this as a tunable
 * URL parameter is not acceptable — neither from a security standpoint nor
 * from a business-logic standpoint.
 */
export const CHALLENGE_TIME_LIMIT = 60;

/**
 * The lives a challenge session header shows: what is left of
 * {@link MISTAKE_LIMIT} after `incorrectCount` mistakes, never below zero.
 */
export function challengeLives(incorrectCount: number): {
  remaining: number;
  max: number;
} {
  return {
    remaining: Math.max(MISTAKE_LIMIT - incorrectCount, 0),
    max: MISTAKE_LIMIT,
  };
}
