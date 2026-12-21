/**
 * Placeholder for a row of filter chips (the period, the practice) while
 * its page streams in: pills of the chips' height, so nothing shifts when
 * the real row resolves.
 */
export function ChipsSkeleton({ chips }: { chips: number }) {
  return (
    <div className="flex gap-2 overflow-hidden">
      {Array.from({ length: chips }).map((_, i) => (
        <div key={i} className="h-9 w-20 shrink-0 rounded-full bg-muted" />
      ))}
    </div>
  );
}
