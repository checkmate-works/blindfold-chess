'use client';

import { CHART_TOOLTIP_ITEM_STYLE, CHART_TOOLTIP_STYLE } from '@/app/_components/chartStyles';
import { HorizontalCountBarChart } from '@/app/admin/_components/HorizontalCountBarChart';
import { Tooltip, YAxis } from 'recharts';

import { useStatsBarClick } from './StatsChartNav';

type BucketRow = { bucket: string; count: number };

type Props<T extends BucketRow> = {
  data: T[];
  labels: {
    noData: string;
    users: string;
  };
  /** Bucket id → display label. */
  bucketNames: Record<string, string>;
  /** Overrides the handler from the enclosing `StatsChartNav`, if any. */
  onBarClick?: (value: string) => void;
};

/**
 * Distribution of users across named bands (level, current streak), one bar
 * per band. The aggregates fill every band, zeros included, so "empty" means
 * the population itself is empty, not that rows are missing. A bar click
 * hands the band id to the enclosing `StatsChartNav`.
 */
export function BucketBarChart<T extends BucketRow>({
  data,
  labels,
  bucketNames,
  onBarClick,
}: Props<T>) {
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
          itemStyle={CHART_TOOLTIP_ITEM_STYLE}
        />
      }
      onBarClick={handleBarClick && ((entry: T) => entry.bucket && handleBarClick(entry.bucket))}
    />
  );
}
