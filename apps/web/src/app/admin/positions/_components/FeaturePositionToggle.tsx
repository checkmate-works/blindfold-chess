'use client';

import { useState } from 'react';

import { adminErrorMessage } from '@/app/admin/_lib/action-errors';

import type { ActionResult } from '@/lib/action-types';

/**
 * Curated-pool toggle for a row in an admin position list (puzzles: the
 * featured / Daily Puzzle pool; position memory: the set the mobile app
 * lists). Featuring is low-stakes and instantly reversible, so unlike delete
 * there is no confirmation modal — the button flips membership directly and
 * the row re-renders via the action's `revalidatePath`.
 */
export function FeaturePositionToggle({
  id,
  featured,
  setFeatured,
}: {
  id: string;
  featured: boolean;
  /** The kind's Server Action (`setPuzzleFeatured` / `setMemoryPositionFeatured`). */
  setFeatured: (id: string, featured: boolean) => Promise<ActionResult>;
}) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleToggle() {
    setIsPending(true);
    setError(null);

    const result = await setFeatured(id, !featured);

    if ('error' in result) {
      setError(adminErrorMessage(result.error));
    }
    setIsPending(false);
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleToggle}
        disabled={isPending}
        className={`px-3 py-1 text-xs font-medium rounded transition-opacity hover:opacity-80 disabled:opacity-50 ${
          featured
            ? 'bg-primary text-primary-foreground'
            : 'bg-background text-foreground border border-border'
        }`}
      >
        {isPending ? '...' : featured ? '★ Featured' : '☆ Feature'}
      </button>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
