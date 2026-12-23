'use client';

import { useState } from 'react';

import { CHART_TOOLTIP_ITEM_STYLE, CHART_TOOLTIP_STYLE } from '@/app/_components/chartStyles';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import type { MetricSeries } from '../_lib/kpi-math';
import type { DailyCount } from '../_lib/queries';
import { DeltaBadge } from './DeltaBadge';

export type KpiMetric = {
  key: string;
  /** Card heading, e.g. "New Users". */
  label: string;
  /** Chart heading for this metric, e.g. "New Users per day". */
  chartTitle: string;
  /** Follows the daily average instead of the shared suffix, e.g. "avg. DAU". */
  averageSuffix?: string;
  series: MetricSeries;
};

type Props = {
  metrics: KpiMetric[];
  labels: {
    /** Follows the daily average on a card, e.g. "/ day". */
    perDaySuffix: string;
    thisPeriod: string;
    previousPeriod: string;
    noComparison: string;
    noData: string;
  };
};

const SPARK_WIDTH = 100;
const SPARK_HEIGHT = 28;

/** `MM/DD` of a `YYYY-MM-DD` key. */
function shortDate(date: string): string {
  const [, m, d] = date.split('-');
  return `${m}/${d}`;
}

/**
 * The shape of the period at a glance. Decorative: the card's number and
 * change badge say the same thing in words, so it is hidden from assistive
 * technology.
 */
function Sparkline({ daily }: { daily: DailyCount[] }) {
  if (daily.length < 2) return <div style={{ height: SPARK_HEIGHT }} />;

  const max = Math.max(...daily.map((d) => d.count), 1);
  const points = daily
    .map((d, i) => {
      const x = (i / (daily.length - 1)) * SPARK_WIDTH;
      // 2px of headroom top and bottom so the stroke is not clipped.
      const y = SPARK_HEIGHT - 2 - (d.count / max) * (SPARK_HEIGHT - 4);
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
      preserveAspectRatio="none"
      width="100%"
      height={SPARK_HEIGHT}
      aria-hidden="true"
    >
      <polyline
        points={points}
        fill="none"
        stroke="var(--color-chart-1)"
        strokeWidth={1.5}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

type ChartPoint = {
  date: string;
  current: number;
  previous: number | null;
  previousDate: string | null;
};

/**
 * The dashboard's centrepiece: one card per KPI with its change from the
 * previous period, and below them the selected KPI day by day against the
 * previous period.
 *
 * The cards are the chart's metric switch. One metric at a time is drawn
 * because the metrics differ by an order of magnitude (a handful of sign-ups
 * against hundreds of likes): on a shared axis the small one is a flat line.
 */
export function KpiOverview({ metrics, labels }: Props) {
  const [selectedKey, setSelectedKey] = useState(metrics[0]?.key);
  const selected = metrics.find((m) => m.key === selectedKey) ?? metrics[0];
  if (!selected) return null;

  // Day N of the period is drawn over day N of the previous one: both periods
  // have the same length, so the index is what aligns them.
  const data: ChartPoint[] = selected.series.daily.map((d, i) => {
    const before = selected.series.previousDaily[i];
    return {
      date: d.date,
      current: d.count,
      previous: before?.count ?? null,
      previousDate: before?.date ?? null,
    };
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-5">
        {metrics.map((metric) => {
          const isSelected = metric.key === selected.key;
          // The selected card is outlined in the chart's blue rather than the
          // near-black primary: it is the switch for the chart below, so it
          // shares the colour of the line it puts there, and black beside the
          // blue sparklines read as a stray mark of the monochrome chrome.
          return (
            <button
              key={metric.key}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedKey(metric.key)}
              className={`min-w-0 rounded-lg border bg-card p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isSelected
                  ? 'border-[var(--color-chart-1)] ring-1 ring-[var(--color-chart-1)]'
                  : 'border-border hover:bg-secondary'
              }`}
            >
              <div className="text-sm font-medium text-muted-foreground">{metric.label}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">
                {metric.series.total.toLocaleString('en')}
              </div>
              <div className="mt-1 mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <DeltaBadge
                  current={metric.series.total}
                  previous={metric.series.previousTotal}
                  noComparisonLabel={labels.noComparison}
                />
                <span className="text-xs tabular-nums text-muted-foreground">
                  {metric.series.avgPerDay.toLocaleString('en', {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })}{' '}
                  {metric.averageSuffix ?? labels.perDaySuffix}
                </span>
              </div>
              <Sparkline daily={metric.series.daily} />
            </button>
          );
        })}
      </div>

      <div className="rounded-lg border border-border bg-card p-4 sm:p-5">
        <h2 className="mb-4 text-base font-semibold">{selected.chartTitle}</h2>
        {data.length === 0 ? (
          <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">
            {labels.noData}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={280} minHeight={240}>
            <LineChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
              <CartesianGrid vertical={false} stroke="var(--color-border)" />
              <XAxis
                dataKey="date"
                tickFormatter={shortDate}
                minTickGap={24}
                tick={{ fill: 'var(--color-muted-foreground)', fontSize: 12 }}
                stroke="var(--color-border)"
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: 'var(--color-muted-foreground)', fontSize: 12 }}
                stroke="var(--color-border)"
              />
              <Tooltip
                contentStyle={CHART_TOOLTIP_STYLE}
                itemStyle={CHART_TOOLTIP_ITEM_STYLE}
                labelFormatter={(label) => String(label)}
                // The previous period's point belongs to another date than the
                // tooltip's heading, so its row names that date.
                formatter={(value, name, item) => {
                  const point = item.payload as ChartPoint;
                  return item.dataKey === 'previous' && point.previousDate
                    ? [value, `${name} (${point.previousDate})`]
                    : [value, name];
                }}
              />
              {/* Recharts paints each legend label in its series' colour; the
                  swatch beside it already carries that, and the comparison
                  grey is too faint to read as text. */}
              <Legend
                formatter={(value) => (
                  <span style={{ color: 'var(--color-foreground)' }}>{value}</span>
                )}
              />
              {/* Drawn first so the selected period's line lies on top of it.
                  Grey and dashed against the selected period's solid blue, so
                  the two lines differ by shape as well as by colour and stay
                  apart for a reader who cannot tell the colours apart.
                  `plainline` carries the dash into the legend swatch. */}
              <Line
                type="monotone"
                dataKey="previous"
                name={labels.previousPeriod}
                legendType="plainline"
                stroke="var(--color-chart-2)"
                strokeWidth={1.5}
                strokeDasharray="6 4"
                dot={false}
                activeDot={{ fill: 'var(--color-chart-2)', r: 4 }}
              />
              <Line
                type="monotone"
                dataKey="current"
                name={labels.thisPeriod}
                legendType="plainline"
                stroke="var(--color-chart-1)"
                strokeWidth={2}
                dot={false}
                activeDot={{ fill: 'var(--color-chart-1)', r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
