import type { ServerTranslator } from '@/i18n/translator';

import { DEFAULT_PAGE_SIZE, getPageRange } from '@/lib/pagination';
import type { createAdminClient } from '@/lib/supabase/admin';

import { AdminDataTable } from '../../_components/AdminDataTable';
import { AdminPaginationNav } from '../../_components/AdminPaginationNav';
import { ENGAGEMENT_SORT_KEYS } from '../../_lib/active-engagement';
import { buildActiveMembersFilterName } from '../_lib/active-members-name';
import type { EngagementSort } from '../_lib/engagement-sort';
import { type AdminUserFilters, buildAdminUsersHref } from '../_lib/filters';
import { buildLevelBucketNames } from '../_lib/level-names';
import type { ProviderNames } from '../_lib/provider-filter';
import { fetchUsersPageData, getSignupMethod } from '../_lib/queries';
import { buildRankNames } from '../_lib/rank-names';
import type { PlatformNames } from '../_lib/signup-platform-label';
import { buildStreakBucketNames } from '../_lib/streak-names';
import { ActiveFilters } from './ActiveFilters';
import { SortableHeader } from './SortableHeader';
import { UserRow } from './UserRow';

type Translator = ServerTranslator;
type AdminClient = ReturnType<typeof createAdminClient>;

/**
 * Server-rendered "Users" tab. Owns the page-data fetch, the active-
 * filters strip, the result count line, the data table, and pagination.
 * Lifted out of the page so the tab dispatch in `page.tsx` reads as
 * a thin "load → render which tab" composition.
 */
export async function UsersListTab({
  adminClient,
  page,
  filters,
  sort,
  providerNames,
  platformNames,
  t,
}: {
  adminClient: AdminClient;
  page: number;
  filters: AdminUserFilters;
  /** Order of the list; applies only with an active members filter. */
  sort: EngagementSort;
  providerNames: ProviderNames;
  platformNames: PlatformNames;
  t: Translator;
}) {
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
  const {
    users,
    currentPage,
    totalPages,
    totalCount,
    profileMap,
    banReasonMap,
    signupPlatformMap,
    timeZoneCountryMap,
    engagementMap,
  } = await fetchUsersPageData(adminClient, page, filters, sort);

  const buildHref = (p: number) => buildAdminUsersHref(filters, p, sort);
  const pageRange = getPageRange(currentPage, DEFAULT_PAGE_SIZE, users.length);

  const rankNames = buildRankNames(t);
  const levelNames = buildLevelBucketNames(t);
  const streakNames = buildStreakBucketNames(t);

  const engagementHeaders = activeFilter
    ? ENGAGEMENT_SORT_KEYS.map((key) => {
        const label = t(`usersTable.${key}`);
        return (
          <SortableHeader
            key={key}
            column={key}
            label={label}
            sortByLabel={t('usersTable.sortBy', { column: label })}
            filters={filters}
            sort={sort}
            align={key === 'lastActive' ? 'left' : 'right'}
          />
        );
      })
    : [];

  const rowLabels = {
    anonymous: t('usersTable.anonymous'),
    deleted: t('usersTable.deleted'),
    banned: t('usersTable.banned'),
    active: t('usersTable.active'),
    viewDetail: t('usersTable.viewDetail'),
    copyUserId: t('usersTable.copyUserId'),
    copyUserIdSuccess: t('usersTable.copyUserIdSuccess'),
    revealEmail: t('usersTable.revealEmail'),
    hideEmail: t('usersTable.hideEmail'),
    filterByCountry: t('usersTable.filterByCountry'),
    ...providerNames,
    declaredCountryUnseen: t('usersTable.declaredCountryUnseen'),
    declaredCountryUnseenTitle: (country: string) =>
      t('usersTable.declaredCountryUnseenTitle', { country }),
  };

  return (
    <>
      <ActiveFilters
        statusFilter={statusFilter}
        countryFilter={countryFilter}
        rankFilter={rankFilter}
        levelFilter={levelFilter}
        streakFilter={streakFilter}
        providerFilter={providerFilter}
        platformFilter={platformFilter}
        activeFilter={activeFilter}
        usernameFilter={usernameFilter}
        rankNames={rankNames}
        levelNames={levelNames}
        streakNames={streakNames}
        providerNames={providerNames}
        platformNames={platformNames}
        activeName={buildActiveMembersFilterName(activeFilter, t)}
        labels={{
          clearAll: t('filters.clearAll'),
          completed: t('usersTable.completed'),
          active: t('usersTable.active'),
          banned: t('usersTable.banned'),
          anonymous: t('usersTable.anonymous'),
          deleted: t('usersTable.deleted'),
          usernameOrEmailLabel: t('usersTable.usernameOrEmailLabel'),
          levelLabel: t('filters.level'),
          streakLabel: t('filters.streak'),
          activeMembersLabel: t('filters.activeMembers'),
          platformLabel: t('usersTable.signupPlatform'),
        }}
      />

      {totalCount > 0 && (
        <p className="text-sm text-muted-foreground mb-2">
          Showing {pageRange.from}&ndash;{pageRange.to} of {totalCount} users
        </p>
      )}

      <AdminDataTable
        headers={[
          t('usersTable.columnId'),
          t('usersTable.email'),
          t('usersTable.username'),
          t('usersTable.status'),
          t('usersTable.signupMethod'),
          t('usersTable.signupPlatform'),
          t('usersTable.createdAt'),
          ...engagementHeaders,
          t('usersTable.viewDetail'),
        ]}
        items={users}
        emptyMessage={t('usersTable.noUsersFound')}
        renderRow={(user) => (
          <UserRow
            key={user.id}
            user={user}
            profile={profileMap.get(user.id)}
            filters={filters}
            banReason={banReasonMap.get(user.id) ?? null}
            signupMethod={getSignupMethod(user)}
            signupPlatform={signupPlatformMap.get(user.id) ?? null}
            timeZoneCountry={timeZoneCountryMap.get(user.id)}
            engagement={engagementMap.get(user.id)}
            nowInCountry={(country) => t('usersTable.tzCountryNow', { country })}
            platformLabels={platformNames}
            labels={rowLabels}
          />
        )}
      />

      <AdminPaginationNav currentPage={currentPage} totalPages={totalPages} buildHref={buildHref} />
    </>
  );
}
