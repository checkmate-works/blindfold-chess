import { type SQL, and, eq, isNull, sql } from 'drizzle-orm';

import { profiles } from './schema';

/**
 * Who a leaderboard lists: a profile that has not opted out
 * (`hidden_from_leaderboard`) and is not suspended (`banned_at`).
 *
 * The two conditions have different owners — the player sets the first, an
 * operator the second — but every ranking treats them alike, so they are one
 * predicate. A suspension has to take the account's past scores off the
 * boards as well as stop new ones: an account suspended for cheating would
 * otherwise keep the placement it cheated for. The scores themselves are not
 * deleted, so lifting the suspension puts them back.
 *
 * Every ranking read composes this, and the ones that paginate must compose it
 * in *both* halves — `challenge-queries` notes that letting the row query and
 * its COUNT diverge desyncs `totalCount` from what is visible and produces
 * empty trailing pages. Five call sites each wrote the comparison out, which is
 * what makes that easy to get half-right.
 *
 * Raw-SQL rankings read an aliased `profiles p`, which a predicate built on
 * the unaliased table cannot target; they compose
 * {@link listedOnLeaderboardPSql}. A condition added here is added there too.
 *
 * Whoever changes either column expires the ranking caches
 * (`expireLeaderboards`), or the boards keep the old list for the cache's
 * lifetime.
 *
 * A leaf module over the schema alone, matching `./games-visibility`.
 */
export function listedOnLeaderboard() {
  return and(eq(profiles.hiddenFromLeaderboard, false), isNull(profiles.bannedAt));
}

/** The raw-SQL spelling of {@link listedOnLeaderboard} against `profiles p`. */
export const listedOnLeaderboardPSql = (): SQL =>
  sql.raw('(NOT p.hidden_from_leaderboard AND p.banned_at IS NULL)');
