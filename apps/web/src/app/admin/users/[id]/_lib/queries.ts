import type { SupabaseClient, User } from '@supabase/supabase-js';
import { and, desc, eq, inArray } from 'drizzle-orm';

import {
  db,
  moderationActions,
  profiles,
  signupPlatforms,
  subscriptions,
  userRanks,
  userRoles,
} from '@/lib/db';
import type { ModerationAction, Profile, Subscription } from '@/lib/db/schema';
import type { SignupPlatform } from '@/lib/users/signup-platform';

import { getAllRanks } from '../../_lib/queries/population';
import {
  type RemovedChallengeResult,
  fetchRemovedChallengeResults,
} from './removed-challenge-results';

export type UserRankEntry = {
  slug: string;
  level: number;
  color: string | null;
  achievedAt: Date;
};

/** A moderation action with the acting admin's username resolved (null if the profile is gone). */
export type ModerationEntry = ModerationAction & { actorUsername: string | null };

/** A removed challenge result with the removing admin's username resolved. */
export type RemovedChallengeResultEntry = RemovedChallengeResult & {
  actorUsername: string | null;
};

export type UserDetail = {
  authUser: User;
  profile: Profile | undefined;
  role: string | undefined;
  subscriptions: Subscription[];
  moderationEntries: ModerationEntry[];
  /** Challenge results moderation removed, most recently removed first. */
  removedChallengeResults: RemovedChallengeResultEntry[];
  ranks: UserRankEntry[];
  currentRank: UserRankEntry | null;
  /** Latest ban reason, surfaced for the status badge. */
  banReason: string | null;
  /** Where the member registered; null when it was not recorded. */
  signupPlatform: SignupPlatform | null;
};

/**
 * Aggregate everything the admin user-detail page needs for a single user:
 * auth record, profile, role, subscriptions, moderation history (with actor
 * usernames resolved), the challenge results moderation removed, and
 * achieved ranks. Returns `null` when no auth user
 * exists for the id so the page can `notFound()`.
 */
export async function fetchUserDetail(
  adminClient: SupabaseClient,
  id: string
): Promise<UserDetail | null> {
  const { data, error } = await adminClient.auth.admin.getUserById(id);
  if (error || !data?.user) return null;
  const authUser = data.user;

  const [profile] = await db.select().from(profiles).where(eq(profiles.id, id)).limit(1);
  const [roleRow] = await db.select().from(userRoles).where(eq(userRoles.userId, id)).limit(1);
  const [platformRow] = await db
    .select({ platform: signupPlatforms.platform })
    .from(signupPlatforms)
    .where(eq(signupPlatforms.userId, id))
    .limit(1);

  const userSubscriptions = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, id))
    .orderBy(desc(subscriptions.createdAt));

  const actions = await db
    .select()
    .from(moderationActions)
    .where(and(eq(moderationActions.targetType, 'user'), eq(moderationActions.targetId, id)))
    .orderBy(desc(moderationActions.createdAt));

  const removedResults = await fetchRemovedChallengeResults(id);

  // Resolve acting-admin usernames. Dedupe ids first — moderation history for
  // a single user is small, and admins recur.
  const uniqueActorIds = [
    ...new Set([
      ...actions.map((a) => a.actorId),
      ...removedResults.flatMap((r) => (r.actorId ? [r.actorId] : [])),
    ]),
  ];
  const actorProfiles =
    uniqueActorIds.length > 0
      ? await db
          .select({ id: profiles.id, username: profiles.username })
          .from(profiles)
          .where(inArray(profiles.id, uniqueActorIds))
      : [];
  const actorUsernameMap = new Map(actorProfiles.map((p) => [p.id, p.username]));
  const moderationEntries: ModerationEntry[] = actions.map((a) => ({
    ...a,
    actorUsername: actorUsernameMap.get(a.actorId) ?? null,
  }));
  const removedChallengeResults: RemovedChallengeResultEntry[] = removedResults.map((r) => ({
    ...r,
    actorUsername: r.actorId ? (actorUsernameMap.get(r.actorId) ?? null) : null,
  }));

  const banReason = moderationEntries.find((a) => a.action === 'ban')?.reason ?? null;

  const rankById = await getAllRanks();
  const userRankRows = await db.select().from(userRanks).where(eq(userRanks.userId, id));
  const ranks: UserRankEntry[] = userRankRows
    .map((ur) => {
      const rank = rankById.get(ur.rankId);
      if (!rank) return null;
      return {
        slug: rank.slug,
        level: rank.level,
        color: rank.color,
        achievedAt: ur.achievedAt,
      };
    })
    .filter((entry): entry is UserRankEntry => entry !== null)
    .sort((a, b) => b.level - a.level);

  return {
    authUser,
    profile,
    role: roleRow?.role,
    subscriptions: userSubscriptions,
    moderationEntries,
    removedChallengeResults,
    ranks,
    currentRank: ranks[0] ?? null,
    banReason,
    signupPlatform: platformRow?.platform ?? null,
  };
}
