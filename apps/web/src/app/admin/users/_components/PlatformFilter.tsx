'use client';

import { Field, Select } from '@/app/admin/_components/forms';
import { parseAsInteger, parseAsStringLiteral, useQueryStates } from 'nuqs';

import {
  PLATFORM_FILTER_VALUES,
  type PlatformNames,
  SIGNUP_PLATFORM_BUCKETS,
  type SignupPlatformBucket,
} from '../_lib/signup-platform-label';

type PlatformFilterProps = {
  labels: {
    filterByPlatform: string;
    allPlatforms: string;
  };
  platformNames: PlatformNames;
};

export function PlatformFilter({ labels, platformNames }: PlatformFilterProps) {
  const [{ platform }, setParams] = useQueryStates({
    platform: parseAsStringLiteral(PLATFORM_FILTER_VALUES).withDefault(''),
    page: parseAsInteger.withDefault(1),
  });

  return (
    <Field label={labels.filterByPlatform} htmlFor="platform-filter">
      <Select
        surface="card"
        fullWidth={false}
        id="platform-filter"
        value={platform}
        onChange={(e) => {
          setParams(
            {
              platform: (e.target.value || null) as SignupPlatformBucket | null,
              page: null,
            },
            { history: 'push', shallow: false }
          );
        }}
      >
        <option value="">{labels.allPlatforms}</option>
        {SIGNUP_PLATFORM_BUCKETS.map((bucket) => (
          <option key={bucket} value={bucket}>
            {platformNames[bucket]}
          </option>
        ))}
      </Select>
    </Field>
  );
}
