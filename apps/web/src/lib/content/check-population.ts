/**
 * Which rows each content check covers.
 *
 * A kind's check job (`check-unchecked-*.ts`) picks its rows from this
 * population, the moderation queue (`flaggedContentSource`) lists the flagged
 * ones among it, and `/admin/content-checks` counts it. All three read the
 * condition here, so a row the job never judges cannot sit in the queue or
 * inflate the "waiting" count, and a change to what is checked reaches all
 * three at once.
 *
 * Game comments are not here: their population depends on the parent game
 * being public, which the job states as a join and the queue as `exists()`
 * (the queue's condition must also fit an UPDATE's WHERE).
 */
import { type SQL, and, isNotNull, isNull } from 'drizzle-orm';
import 'server-only';

import { games, profiles, topicPosts } from '@/lib/db';
import { publiclyVisible } from '@/lib/db/games-visibility';
import { isLiveProfile } from '@/lib/db/profile-select';

/** A member's avatar: one is set, and the account is not deleted. */
export function avatarCheckPopulation(): SQL {
  return and(isNotNull(profiles.avatarUrl), isNull(profiles.deletedAt)) as SQL;
}

/** A member's bio: one is written, and the account is neither deleted nor banned. */
export function bioCheckPopulation(): SQL {
  return and(isNotNull(profiles.bio), isLiveProfile()) as SQL;
}

/** A post or reply that is not deleted. */
export function postCheckPopulation(): SQL {
  return isNull(topicPosts.deletedAt);
}

/** A game the public can open that a member published. */
export function gameCheckPopulation(): SQL {
  return and(publiclyVisible(), isNotNull(games.authorId)) as SQL;
}
