/**
 * Placeholder for the leaderboard's Score/Exp switch while its page streams
 * in. Same pill row and pill height as the real control, so nothing shifts
 * when it resolves.
 */
export function TabsSkeleton({ segments }: { segments: number }) {
  return (
    <div className="flex rounded-lg bg-secondary p-1">
      {Array.from({ length: segments }).map((_, i) => (
        <div key={i} className="h-10 flex-1 rounded-md" />
      ))}
    </div>
  );
}
