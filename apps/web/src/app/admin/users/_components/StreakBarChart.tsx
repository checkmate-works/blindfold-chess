'use client';

import { CHART_TOOLTIP_STYLE } from '@/app/_components/chartStyles';
import { HorizontalCountBarChart } from '@/app/admin/_components/HorizontalCountBarChart';
import { Tooltip, YAxis } from 'recharts';

import type { StreakStat } from '../_lib/queries';

type Props = {
  data: StreakStat[];
  labels: {
    noData: string;
    users: string;
  };
  /** Band id → display label (`Admin.stats.streakBuckets`). */
  bucketNames: Record<string, string>;
};

/**
 * Distribution of members across current-streak bands. Every band is always
 * present, so "empty" means the population itself is empty.
 *
 * The bars do not link to the users list: the list has no streak filter, and
 * a streak changes at each member's midnight, so a filtered list would not
 * stay in step with the bar for long.
 */
export function StreakBarChart({ data, labels, bucketNames }: Props) {
  return (
    <HorizontalCountBarChart
      data={data}
      isEmpty={data.every((d) => d.count === 0)}
      noDataLabel={labels.noData}
      yAxis={
        <YAxis
          type="category"
          dataKey="bucket"
          width={96}
          tickFormatter={(bucket: string) => bucketNames[bucket] ?? bucket}
        />
      }
      tooltip={
        <Tooltip
          formatter={(value) => [`${value} ${labels.users}`, '']}
          labelFormatter={(label) => bucketNames[String(label)] ?? String(label)}
          contentStyle={CHART_TOOLTIP_STYLE}
        />
      }
    />
  );
}
