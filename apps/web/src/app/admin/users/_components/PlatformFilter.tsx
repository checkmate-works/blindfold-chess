'use client';

import { QuerySelectFilter } from '@/app/admin/_components/QuerySelectFilter';

import { type PlatformNames, SIGNUP_PLATFORM_BUCKETS } from '../_lib/signup-platform-label';

type PlatformFilterProps = {
  labels: {
    filterByPlatform: string;
    allPlatforms: string;
  };
  platformNames: PlatformNames;
};

export function PlatformFilter({ labels, platformNames }: PlatformFilterProps) {
  return (
    <QuerySelectFilter
      param="platform"
      id="platform-filter"
      label={labels.filterByPlatform}
      allLabel={labels.allPlatforms}
      options={SIGNUP_PLATFORM_BUCKETS.map((bucket) => ({
        value: bucket,
        label: platformNames[bucket],
      }))}
    />
  );
}
