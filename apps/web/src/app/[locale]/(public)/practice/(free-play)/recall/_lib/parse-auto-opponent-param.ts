/**
 * Read the recall session's `autoOpponent` query param into the review's
 * starting value for "auto-fill opponent's moves".
 *
 * The finished-game recall link (`buildRecallPath`) sets `autoOpponent=true`,
 * so a review opened from a game replays the opponent's moves on its own and
 * the user only recalls their own side. Every other entry (the paste-PGN setup
 * form, the kata line's recall link) omits the param and starts with it off.
 *
 * Only `true`/`1` and `false`/`0` are accepted; anything else — a typo, an
 * empty value, a repeated param (Next.js hands that over as an array) — is
 * treated as absent, so a tampered URL can only ever land on the default.
 */
export function parseAutoOpponentParam(value: string | string[] | undefined): boolean {
  return value === 'true' || value === '1';
}
