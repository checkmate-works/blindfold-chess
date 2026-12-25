'use client';

import type { ReactNode } from 'react';

import Link from 'next/link';

import { CHART_TOOLTIP_ITEM_STYLE, CHART_TOOLTIP_STYLE } from '@/app/_components/chartStyles';
import { parseAsString, useQueryState } from 'nuqs';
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

import { type MetricSeries, type PeriodShare, formatRatio } from '../_lib/kpi-math';
import type { DailyCount } from '../_lib/queries';
import { DeltaBadge } from './DeltaBadge';
import { KpiBreakdownList, type KpiBreakdownRow } from './KpiBreakdownList';

export type KpiBreakdown = {
  /** Unique within its metric. */
  key: string;
  title: string;
  /** A sentence above the rows giving the figure they lead to, e.g. a share of the total. */
  summary?: string;
  /** What the rows do not say themselves, e.g. that they overlap. */
  note?: string;
  rows: KpiBreakdownRow[];
};

export type KpiMetric = {
  key: string;
  /** Card heading, e.g. "New Users". */
  label: string;
  /** Chart heading for this metric, e.g. "New Users per day". */
  chartTitle: string;
  /** Follows the daily average instead of the shared suffix, e.g. "avg. DAU". */
  averageSuffix?: string;
  series: MetricSeries;
  /**
   * For a metric that is a rate: the card leads with it, and `series` counts
   * what the rate is taken of.
   */
  rate?: PeriodShare;
  /** One more figure on the card or tab, e.g. "34.5% from visitors". */
  cardNote?: string;
  /** What the chart counts, where its title does not say; shown below it. */
  chartNote?: string;
  /** What the metric's figure is made of, drawn below its chart. */
  breakdowns: KpiBreakdown[];
  /** A section of the metric's own, for what a breakdown's rows cannot show. */
  detail?: ReactNode;
  /** Admin pages where what the metric counts is managed. */
  links: { href: string; label: string }[];
};

/** A metric with a card of its own, and the metrics that belong under it. */
export type KpiCategory = KpiMetric & { children?: KpiMetric[] };

type Props = {
  categories: KpiCategory[];
  labels: {
    /** Follows the daily average on a card, e.g. "/ day". */
    perDaySuffix: string;
    thisPeriod: string;
    previousPeriod: string;
    noComparison: string;
    noData: string;
    /** Names the selected metric's list of admin pages. */
    relatedPages: string;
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

/** The figure a card leads with; "—" for a rate of nothing. */
function metricFigure({ rate, series }: KpiMetric): string {
  if (!rate) return series.total.toLocaleString('en');
  return rate.share === null ? '—' : formatRatio(rate.share);
}

type ChartPoint = {
  date: string;
  current: number;
  previous: number | null;
  previousDate: string | null;
};

function MetricDelta({
  metric,
  noComparisonLabel,
}: {
  metric: KpiMetric;
  noComparisonLabel: string;
}) {
  const { rate, series } = metric;
  return (
    <DeltaBadge
      current={rate ? rate.share : series.total}
      previous={rate ? rate.previousShare : series.previousTotal}
      isRate={rate !== undefined}
      noComparisonLabel={noComparisonLabel}
    />
  );
}

/**
 * The period view's centrepiece: one card per KPI category with its change
 * from the previous period, and below them the selected KPI: day by day
 * against the previous period, what it is made of, and links to the admin
 * pages where it is managed.
 *
 * A category with metrics under it opens a row of tabs, itself first. Only the
 * categories have cards: with one for every metric the row had grown too long
 * to take in.
 *
 * The cards and tabs switch everything below them. The selection is in the URL
 * (`kpi`), so that coming back from one of those pages finds it unchanged; an
 * unknown value selects the first category.
 *
 * One metric at a time is drawn because the metrics differ by an order of
 * magnitude (a handful of sign-ups against hundreds of likes): on a shared
 * axis the small one is a flat line.
 */
export function KpiOverview({ categories, labels }: Props) {
  const [selectedKey, setSelectedKey] = useQueryState('kpi', parseAsString);
  const openCategory =
    categories.find((category) =>
      [category, ...(category.children ?? [])].some((metric) => metric.key === selectedKey)
    ) ?? categories[0];
  if (!openCategory) return null;
  const { children = [] } = openCategory;
  const selected: KpiMetric = children.find((metric) => metric.key === selectedKey) ?? openCategory;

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
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {categories.map((metric) => {
          const isSelected = metric.key === openCategory.key;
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
              className={`flex min-w-0 flex-col rounded-lg border bg-card p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                isSelected
                  ? 'border-[var(--color-chart-1)] ring-1 ring-[var(--color-chart-1)]'
                  : 'border-border hover:bg-secondary'
              }`}
            >
              <div className="text-sm font-medium text-muted-foreground">{metric.label}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">
                {metricFigure(metric)}
              </div>
              <div className="mt-1 mb-2 flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1">
                <MetricDelta metric={metric} noComparisonLabel={labels.noComparison} />
                <span className="text-xs tabular-nums text-muted-foreground">
                  {metric.series.avgPerDay.toLocaleString('en', {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })}{' '}
                  {metric.averageSuffix ?? labels.perDaySuffix}
                </span>
              </div>
              {metric.cardNote && (
                <div className="mb-2 text-xs tabular-nums text-muted-foreground">
                  {metric.cardNote}
                </div>
              )}
              {/* At the foot of every card, so the lines stay level although
                  only some cards have a note above them. */}
              <div className="mt-auto w-full">
                <Sparkline daily={metric.series.daily} />
              </div>
            </button>
          );
        })}
      </div>

      <div className="rounded-lg border border-border bg-card">
        {children.length > 0 && (
          <div
            role="group"
            aria-label={openCategory.label}
            className="grid grid-cols-2 border-b border-border sm:grid-cols-4 sm:px-5 lg:flex"
          >
            {[openCategory, ...children].map((metric) => {
              const isSelected = metric.key === selected.key;
              return (
                <button
                  key={metric.key}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedKey(metric.key)}
                  className={`-mb-px flex min-w-0 flex-col gap-1 border-b-2 px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-4 lg:min-w-44 ${
                    isSelected
                      ? 'border-[var(--color-chart-1)]'
                      : 'border-transparent hover:bg-secondary'
                  }`}
                >
                  <span
                    className={`text-sm font-medium ${isSelected ? 'text-[var(--color-chart-1)]' : 'text-muted-foreground'}`}
                  >
                    {metric.label}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-lg font-semibold tabular-nums">
                      {metricFigure(metric)}
                    </span>
                    <MetricDelta metric={metric} noComparisonLabel={labels.noComparison} />
                  </span>
                  {metric.cardNote && (
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {metric.cardNote}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
        <div className="p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <h2 className="text-base font-semibold">{selected.chartTitle}</h2>
            {selected.links.length > 0 && (
              <nav aria-label={labels.relatedPages}>
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
                  {selected.links.map((link) => (
                    <li key={link.href}>
                      <Link href={link.href} className="underline underline-offset-4">
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </div>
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
          {selected.chartNote && (
            <p className="mt-4 text-xs text-muted-foreground">{selected.chartNote}</p>
          )}
        </div>
      </div>

      {selected.detail}

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        {selected.breakdowns.map((breakdown, i) => {
          // Three abreast would leave the rows no room for their bars, so an
          // odd one out takes a full row, and the first is the one that does.
          const fullRow = i === 0 && selected.breakdowns.length % 2 === 1;
          const titleId = `kpi-breakdown-${breakdown.key}`;
          return (
            <section
              key={breakdown.key}
              aria-labelledby={titleId}
              className={`min-w-0 rounded-lg border border-border bg-card p-4 sm:p-5 ${fullRow ? 'xl:col-span-2' : ''}`}
            >
              <h2 id={titleId} className="mb-4 text-base font-semibold">
                {breakdown.title}
              </h2>
              {breakdown.summary && <p className="mb-4 text-sm">{breakdown.summary}</p>}
              <KpiBreakdownList
                rows={breakdown.rows}
                noComparisonLabel={labels.noComparison}
                noDataLabel={labels.noData}
              />
              {breakdown.note && (
                <p className="mt-4 text-xs text-muted-foreground">{breakdown.note}</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
