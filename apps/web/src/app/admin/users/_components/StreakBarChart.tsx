'use client';

import { CHART_TOOLTIP_STYLE } from '@/app/_components/chartStyles';
import { HorizontalCountBarChart } from '@/app/admin/_components/HorizontalCountBarChart';
import { Tooltip, YAxis } from 'recharts';

import type { StreakStat } from '../_lib/queries';
import { useStatsBarClick } from './StatsChartNav';

type Props = {
  data: StreakStat[];
  labels: {
    noData: string;
    users: string;
  };
  /** Band id → display label (`Admin.stats.streakBuckets`). */
  bucketNames: Record<string, string>;
  /** Overrides the handler from the enclosing `StatsChartNav`, if any. */
  onBarClick?: (value: string) => void;
};

/**
 * Distribution of members across current-streak bands. Every band is always
 * present, so "empty" means the population itself is empty.
 *
 * A bar click opens the users list filtered to that band. The list recounts
 * each streak when it loads, so a member whose midnight passed between the
 * two page loads can land in the neighbouring band and the list total can
 * differ from the bar by those few members.
 */
export function StreakBarChart({ data, labels, bucketNames, onBarClick }: Props) {
  const contextBarClick = useStatsBarClick();
  const handleBarClick = onBarClick ?? contextBarClick;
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
      onBarClick={
        handleBarClick && ((entry: StreakStat) => entry.bucket && handleBarClick(entry.bucket))
      }
    />
  );
}
