import { Skeleton } from '@/app/[locale]/_components/Skeleton';

function StatsCardSkeleton() {
  return (
    <div className="bg-card border border-border rounded-lg p-4">
      <Skeleton className="h-3 w-20 mt-0.5 mb-1.5 rounded-md" />
      <Skeleton className="h-8 w-16 rounded-md" />
      <Skeleton className="h-3 w-28 mt-1.5 mb-0.5 rounded-md" />
    </div>
  );
}

export function ScoreChartSkeleton() {
  return <Skeleton className="h-[250px] w-full rounded-lg" />;
}

function SessionHistoryTableSkeleton() {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border">
            <th className="text-left py-2 px-2 sm:px-3">
              <Skeleton className="h-4 w-16 rounded-md" />
            </th>
            <th className="text-right py-2 px-2 sm:px-3">
              <Skeleton className="h-4 w-12 ml-auto rounded-md" />
            </th>
            <th className="text-right py-2 px-2 sm:px-3">
              <Skeleton className="h-4 w-12 ml-auto rounded-md" />
            </th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 5 }, (_, i) => (
            <tr key={i} className="border-b border-border/50">
              <td className="py-2 px-2 sm:px-3">
                <Skeleton className="h-4 w-32 rounded-md" />
              </td>
              <td className="py-2 px-2 sm:px-3">
                <Skeleton className="h-4 w-8 ml-auto rounded-md" />
              </td>
              <td className="py-2 px-2 sm:px-3">
                <Skeleton className="h-4 w-8 ml-auto rounded-md" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Stands in for the `SectionTitle` ("Records") the dashboard renders above its
 * filters. The border and `pb-2` are the real heading's; the bar takes the
 * height of its single line (`text-base md:text-lg` at `leading-normal`).
 */
function SectionTitleSkeleton() {
  return (
    <div className="border-b border-border pb-2">
      <Skeleton className="h-6 md:h-[27px] w-24 rounded-md" />
    </div>
  );
}

/**
 * The period chips and the menu select stack at every breakpoint, period
 * first; the chips are 36px tall and stay on one line. The orientation /
 * piece filter row is left out: whether it renders depends on the menu,
 * which is not known until the data arrives.
 */
function PeriodSelectorSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex gap-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-9 w-16 rounded-full" />
        ))}
      </div>
      <Skeleton className="w-full sm:w-64 h-[38px] rounded-lg" />
    </div>
  );
}

export function DashboardContentSkeleton() {
  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        <StatsCardSkeleton />
        <StatsCardSkeleton />
      </div>

      <div className="min-w-0">
        <Skeleton className="h-5 md:h-6 w-32 rounded-md" />
        <div className="mt-4">
          <ScoreChartSkeleton />
        </div>
      </div>

      <div>
        <Skeleton className="h-5 md:h-6 w-28 rounded-md" />
        <div className="mt-4">
          <SessionHistoryTableSkeleton />
        </div>
      </div>
    </>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <SectionTitleSkeleton />
      <PeriodSelectorSkeleton />
      <DashboardContentSkeleton />
    </div>
  );
}
