'use client';

import { QuerySelectFilter } from '@/app/admin/_components/QuerySelectFilter';

type SubscriptionStatusFilterProps = {
  labels: {
    filterByStatus: string;
    allStatuses: string;
    active: string;
    trialing: string;
    pastDue: string;
    canceled: string;
    unpaid: string;
  };
};

export function SubscriptionStatusFilter({ labels }: SubscriptionStatusFilterProps) {
  return (
    <QuerySelectFilter
      param="status"
      id="subscription-status-filter"
      label={labels.filterByStatus}
      allLabel={labels.allStatuses}
      options={[
        { value: 'active', label: labels.active },
        { value: 'trialing', label: labels.trialing },
        { value: 'past_due', label: labels.pastDue },
        { value: 'canceled', label: labels.canceled },
        { value: 'unpaid', label: labels.unpaid },
      ]}
    />
  );
}
