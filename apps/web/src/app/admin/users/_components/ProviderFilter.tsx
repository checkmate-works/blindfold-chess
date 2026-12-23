'use client';

import { QuerySelectFilter } from '@/app/admin/_components/QuerySelectFilter';

import type { ProviderNames } from '../_lib/provider-filter';
import { SIGNUP_METHOD_ORDER } from '../_lib/signup-method';

type ProviderFilterProps = {
  labels: {
    filterByProvider: string;
    allProviders: string;
  };
  providerNames: ProviderNames;
};

export function ProviderFilter({ labels, providerNames }: ProviderFilterProps) {
  return (
    <QuerySelectFilter
      param="provider"
      id="provider-filter"
      label={labels.filterByProvider}
      allLabel={labels.allProviders}
      options={SIGNUP_METHOD_ORDER.map((method) => ({
        value: method,
        label: providerNames[method],
      }))}
    />
  );
}
