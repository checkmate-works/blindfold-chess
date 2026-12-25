import type { User } from '@supabase/supabase-js';
import { inArray } from 'drizzle-orm';

import { db, profiles } from '@/lib/db';

import { fetchSignupPlatformByUser } from '../../users/_lib/queries/population';
import { getSignupMethod } from '../../users/_lib/queries/signup-methods';
import type { SignupMethod } from '../../users/_lib/signup-method';
import {
  type SignupPlatformBucket,
  signupPlatformBucketOf,
} from '../../users/_lib/signup-platform-label';
import { type SignupProgress, signupProgressOf } from '../../users/_lib/signup-progress';

/** One account in the buckets the dashboard splits accounts into. */
export type Signup = {
  user: User;
  progress: SignupProgress;
  method: SignupMethod;
  /**
   * Null for an incomplete registration: the platform is recorded when it is
   * completed, so these accounts would all land in "not recorded" beside
   * members from before it was recorded.
   */
  platform: SignupPlatformBucket | null;
};

/** Which of the given auth users have a profile, i.e. completed registration. */
async function getIdsWithProfile(userIds: readonly string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(inArray(profiles.id, [...userIds]));
  return new Set(rows.map((r) => r.id));
}

/**
 * How far each account got through registration, how it signs in and where it
 * registered, as of now. Both dashboard views bucket accounts through here, so
 * a period's new users and all users cannot be split by different rules.
 */
export async function describeSignups(users: readonly User[]): Promise<Signup[]> {
  const userIds = users.map((user) => user.id);
  const [platformByUser, idsWithProfile] = await Promise.all([
    fetchSignupPlatformByUser(userIds),
    getIdsWithProfile(userIds),
  ]);
  return users.map((user) => {
    const hasProfile = idsWithProfile.has(user.id);
    return {
      user,
      progress: signupProgressOf(user, hasProfile),
      method: getSignupMethod(user),
      platform: hasProfile ? signupPlatformBucketOf(platformByUser.get(user.id)) : null,
    };
  });
}
