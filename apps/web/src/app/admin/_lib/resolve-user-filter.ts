import type { SupabaseClient } from '@supabase/supabase-js';
import { type SQL, ilike, inArray, or } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import { db, profiles } from '@/lib/db';
import { escapeLikePattern } from '@/lib/db/escape-like-pattern';

export type ResolvedUserFilter = {
  /** Deduped user ids matching the filter (empty = no match). */
  matchingIds: string[];
};

/**
 * Resolve a free-text admin user filter against `profiles.username /
 * displayName` (ILIKE) AND Supabase Auth `users.email` (via the admin
 * client, capped at 100 users — the established scope of these admin
 * views).
 */
export async function resolveUserFilter(
  adminClient: SupabaseClient,
  userFilter: string
): Promise<ResolvedUserFilter> {
  const pattern = `%${escapeLikePattern(userFilter)}%`;
  const matchingProfiles = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(or(ilike(profiles.username, pattern), ilike(profiles.displayName, pattern)));

  const listUsersResult = await adminClient.auth.admin.listUsers({ page: 1, perPage: 100 });
  const matchingEmailUserIds = (listUsersResult.data?.users ?? [])
    .filter((u) => u.email?.toLowerCase().includes(userFilter.toLowerCase()))
    .map((u) => u.id);

  return {
    matchingIds: [...new Set([...matchingProfiles.map((p) => p.id), ...matchingEmailUserIds])],
  };
}

/**
 * The filter as a condition: `column` holds the id of a matching user. When
 * nobody matches it is false for every row, so the list and its page count
 * are both empty.
 */
export async function userFilterCondition(
  adminClient: SupabaseClient,
  userFilter: string,
  column: AnyPgColumn
): Promise<SQL> {
  const { matchingIds } = await resolveUserFilter(adminClient, userFilter);
  return inArray(column, matchingIds);
}
