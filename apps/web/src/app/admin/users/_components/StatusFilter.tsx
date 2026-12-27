'use client';

import { QuerySelectFilter } from '@/app/admin/_components/QuerySelectFilter';

type StatusFilterProps = {
  labels: {
    filterByStatus: string;
    allStatuses: string;
    completed: string;
    active: string;
    banned: string;
    anonymous: string;
    deleted: string;
  };
};

export function StatusFilter({ labels }: StatusFilterProps) {
  return (
    <QuerySelectFilter
      param="status"
      id="status-filter"
      label={labels.filterByStatus}
      allLabel={labels.allStatuses}
      options={[
        { value: 'completed', label: labels.completed },
        { value: 'active', label: labels.active },
        { value: 'banned', label: labels.banned },
        { value: 'anonymous', label: labels.anonymous },
        { value: 'deleted', label: labels.deleted },
      ]}
    />
  );
}
