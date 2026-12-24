import type { TimeZoneCountrySummary } from '@blindfold-chess/features/streak';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { and, desc, eq, inArray } from 'drizzle-orm';

import { db, moderationActions, profiles, userRanks, userRoles } from '@/lib/db';
import type { Profile } from '@/lib/db/schema';
import { DEFAULT_PAGE_SIZE, getPaginationParams } from '@/lib/pagination';
import type { SignupPlatform } from '@/lib/users/signup-platform';

import { type ActiveMemberEngagement, compareEngagement } from '../../../_lib/active-engagement';
import { DEFAULT_ENGAGEMENT_SORT, type EngagementSort } from '../engagement-sort';
import type { AdminUserFilters } from '../filters';
import { type CountryStat, aggregateCountryStats } from './country-stats';
import { type LevelStat, aggregateLevelStats } from './level-stats';
import {
  fetchSignupPlatformByUser,
  fetchTotalExpByUser,
  getAllRanks,
  getFilteredPopulation,
} from './population';
import { groupRankSlugsByUser } from './population-filter';
import { type RankStat, aggregateRankStats } from './rank-stats';
import { type SignupMethodStat, aggregateSignupMethodStats } from './signup-methods';
import { fetchStreakSettingsCounts, fetchStreakSnapshots, fetchTimeZoneCountries } from './streak';
import { type StreakStats, aggregateStreakStats } from './streak-stats';

export type UsersPageData = {
  users: User[];
  currentPage: number;
  totalPages: number;
  totalCount: number;
  profileMap: Map<string, Profile>;
  roleMap: Map<string, string>;
  banReasonMap: Map<string, string | null>;
  /** Where each member on the page registered; absent when not recorded. */
  signupPlatformMap: Map<string, SignupPlatform>;
  /** Where each member's practice days place them; absent for members who never practised. */
  timeZoneCountryMap: Map<string, TimeZoneCountrySummary>;
  /** How engaged each member on the page was; empty without an active members filter. */
  engagementMap: Map<string, ActiveMemberEngagement>;
};

/**
 * Orders users by their engagement. The active members filter lets only
 * members with an engagement through; the type cannot say so, and a user
 * without one would go last.
 */
function compareUsersByEngagement(
  engagementByUser: ReadonlyMap<string, ActiveMemberEngagement>,
  { key, direction }: EngagementSort
): (a: User, b: User) => number {
  const compare = compareEngagement(key, direction);
  return (a, b) => {
    const engagementA = engagementByUser.get(a.id);
    const engagementB = engagementByUser.get(b.id);
    if (engagementA && engagementB) return compare(engagementA, engagementB);
    return Number(!engagementA) - Number(!engagementB);
  };
}

/**
 * One page of the users list. `sort` applies only with an active members
 * filter; every other list keeps the order Supabase Auth returns.
 */
export async function fetchUsersPageData(
  adminClient: SupabaseClient,
  page: number,
  filters: AdminUserFilters,
  sort: EngagementSort = DEFAULT_ENGAGEMENT_SORT
): Promise<UsersPageData> {
  const {
    statusFilter,
    countryFilter,
    rankFilter,
    levelFilter,
    streakFilter,
    providerFilter,
    platformFilter,
    activeFilter,
    usernameFilter,
  } = filters;
  let users: User[];
  let currentPage: number;
  let totalPages: number;
  let totalCount: number;
  let profileMap: Map<string, Profile>;
  const engagementMap = new Map<string, ActiveMemberEngagement>();

  const hasFilter =
    statusFilter ||
    countryFilter ||
    rankFilter ||
    levelFilter ||
    streakFilter ||
    providerFilter ||
    platformFilter ||
    activeFilter ||
    usernameFilter;

  if (hasFilter) {
    const {
      filteredUsers,
      profileMap: allProfileMap,
      engagementByUser,
    } = await getFilteredPopulation(adminClient, filters);
    // Sorted as a copy: the cached population is shared within the request.
    const orderedUsers = activeFilter
      ? [...filteredUsers].sort(compareUsersByEngagement(engagementByUser, sort))
      : filteredUsers;

    totalCount = filteredUsers.length;
    const pagination = getPaginationParams(page, totalCount);
    currentPage = pagination.currentPage;
    totalPages = pagination.totalPages;

    users = orderedUsers.slice(pagination.offset, pagination.offset + pagination.limit);

    profileMap = new Map<string, Profile>();
    for (const u of users) {
      const p = allProfileMap.get(u.id);
      if (p) profileMap.set(u.id, p);
      const engagement = engagementByUser.get(u.id);
      if (engagement) engagementMap.set(u.id, engagement);
    }
  } else {
    const { data: usersData } = await adminClient.auth.admin.listUsers({
      page: page,
      perPage: DEFAULT_PAGE_SIZE,
    });

    users = usersData?.users ?? [];
    totalCount = usersData && 'total' in usersData ? (usersData.total as number) : 0;
    const pagination = getPaginationParams(page, totalCount);
    currentPage = pagination.currentPage;
    totalPages = pagination.totalPages;

    const userIds = users.map((u) => u.id);
    const userProfiles =
      userIds.length > 0
        ? await db.select().from(profiles).where(inArray(profiles.id, userIds))
        : [];
    profileMap = new Map(userProfiles.map((p) => [p.id, p]));
  }

  const userIds = users.map((u) => u.id);

  const roles =
    userIds.length > 0
      ? await db.select().from(userRoles).where(inArray(userRoles.userId, userIds))
      : [];
  const roleMap = new Map(roles.map((r) => [r.userId, r.role]));

  const signupPlatformMap = await fetchSignupPlatformByUser(userIds);
  const timeZoneCountryMap = await fetchTimeZoneCountries(userIds);

  const bannedUserIds = [...profileMap.values()].filter((p) => p.bannedAt != null).map((p) => p.id);
  const banReasonMap = new Map<string, string | null>();
  if (bannedUserIds.length > 0) {
    const banReasons = await db
      .select({
        targetId: moderationActions.targetId,
        reason: moderationActions.reason,
        createdAt: moderationActions.createdAt,
      })
      .from(moderationActions)
      .where(
        and(
          eq(moderationActions.action, 'ban'),
          eq(moderationActions.targetType, 'user'),
          inArray(moderationActions.targetId, bannedUserIds)
        )
      )
      .orderBy(desc(moderationActions.createdAt));

    for (const row of banReasons) {
      if (!banReasonMap.has(row.targetId)) {
        banReasonMap.set(row.targetId, row.reason);
      }
    }
  }

  return {
    users,
    currentPage,
    totalPages,
    totalCount,
    profileMap,
    roleMap,
    banReasonMap,
    signupPlatformMap,
    timeZoneCountryMap,
    engagementMap,
  };
}

/**
 * Fetch user counts grouped by country.
 *
 * Uses `getFilteredPopulation` (cache-wrapped) so subsequent stat fetches
 * in the same request reuse the same expensive Supabase Auth pagination.
 */
export async function fetchCountryStats(
  adminClient: SupabaseClient,
  filters: AdminUserFilters
): Promise<CountryStat[]> {
  const { filteredUsers, profileMap } = await getFilteredPopulation(adminClient, filters);
  return aggregateCountryStats(filteredUsers, profileMap);
}

/**
 * Fetch user counts grouped by rank, including unranked (mukyu) users.
 *
 * Uses `getFilteredPopulation` (cache-wrapped) and delegates aggregation
 * to the pure `aggregateRankStats` helper.
 */
export async function fetchRankStats(
  adminClient: SupabaseClient,
  filters: AdminUserFilters
): Promise<RankStat[]> {
  const { filteredUsers } = await getFilteredPopulation(adminClient, filters);

  const filteredUserIds = filteredUsers.map((u) => u.id);
  const rankById = await getAllRanks();

  const userRankRows =
    filteredUserIds.length > 0
      ? await db.select().from(userRanks).where(inArray(userRanks.userId, filteredUserIds))
      : [];

  const userSlugs = groupRankSlugsByUser(userRankRows, rankById);

  return aggregateRankStats(filteredUsers, { rankById, userSlugs });
}

/**
 * Fetch user counts grouped by signup method (google / email / unknown).
 *
 * Mirrors `fetchCountryStats` — uses the cached population so the chart is
 * consistent with the list view, and delegates aggregation to the pure
 * `aggregateSignupMethodStats` helper.
 */
export async function fetchSignupMethodStats(
  adminClient: SupabaseClient,
  filters: AdminUserFilters
): Promise<SignupMethodStat[]> {
  const { filteredUsers } = await getFilteredPopulation(adminClient, filters);
  return aggregateSignupMethodStats(filteredUsers);
}

/**
 * Fetch user counts grouped by level band, plus the bucket of users with no
 * Exp at all.
 *
 * Uses `getFilteredPopulation` (cache-wrapped) and delegates aggregation to
 * the pure `aggregateLevelStats` helper.
 */
export async function fetchLevelStats(
  adminClient: SupabaseClient,
  filters: AdminUserFilters
): Promise<LevelStat[]> {
  const { filteredUsers } = await getFilteredPopulation(adminClient, filters);
  const totalExpByUser = await fetchTotalExpByUser(filteredUsers.map((u) => u.id));
  return aggregateLevelStats(filteredUsers, totalExpByUser);
}

/**
 * Members of the filtered population per current-streak band, with the
 * reminder and display settings counted over the same members.
 */
export async function fetchStreakStats(
  adminClient: SupabaseClient,
  filters: AdminUserFilters
): Promise<StreakStats> {
  const { filteredUsers } = await getFilteredPopulation(adminClient, filters);
  const userIds = filteredUsers.map((u) => u.id);
  const [snapshots, settings] = await Promise.all([
    fetchStreakSnapshots(userIds),
    fetchStreakSettingsCounts(userIds),
  ]);
  return aggregateStreakStats(filteredUsers, snapshots, settings);
}
