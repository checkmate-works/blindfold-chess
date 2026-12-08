import type { ServerTranslator } from '@/i18n/translator';

import type { ProviderNames } from '../_lib/provider-filter';
import type { PlatformNames } from '../_lib/signup-platform-label';
import { PlatformFilter } from './PlatformFilter';
import { ProviderFilter } from './ProviderFilter';
import { StatusFilter } from './StatusFilter';

type UserFilterBarProps = {
  t: ServerTranslator;
  providerNames: ProviderNames;
  platformNames: PlatformNames;
};

/**
 * The status, signup-method and signup-platform filters shared by the users
 * list and the user stats page, which narrow their population by the same
 * three URL params.
 */
export function UserFilterBar({ t, providerNames, platformNames }: UserFilterBarProps) {
  return (
    <div className="mb-6 flex flex-wrap gap-4">
      <StatusFilter
        labels={{
          filterByStatus: t('usersTable.filterByStatus'),
          allStatuses: t('usersTable.allStatuses'),
          active: t('usersTable.active'),
          banned: t('usersTable.banned'),
          anonymous: t('usersTable.anonymous'),
          deleted: t('usersTable.deleted'),
        }}
      />
      <ProviderFilter
        labels={{
          filterByProvider: t('usersTable.filterByProvider'),
          allProviders: t('usersTable.allProviders'),
        }}
        providerNames={providerNames}
      />
      <PlatformFilter
        labels={{
          filterByPlatform: t('usersTable.filterByPlatform'),
          allPlatforms: t('usersTable.allPlatforms'),
        }}
        platformNames={platformNames}
      />
    </div>
  );
}
