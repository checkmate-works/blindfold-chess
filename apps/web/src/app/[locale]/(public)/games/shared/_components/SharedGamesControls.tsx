'use client';

import { startTransition, useId, useOptimistic } from 'react';

import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { type GalleryView, galleryHref } from '../_lib/gallery-href';
import { SHARED_GAMES_SORT_MODES, type SharedGamesSortMode } from '../_lib/sort';

type Props = {
  view: GalleryView;
  /** Whether the viewer has games of their own to narrow the list to. */
  offersMineOnly: boolean;
};

/**
 * What decides which shared games are listed and in what order: a checkbox
 * that narrows the list to the viewer's own, and the order's native `<select>`
 * (the topics `SortSelect` affordance).
 *
 * The own games are a checkbox rather than one more entry of the select,
 * because they are not an order: as an entry, the viewer could not have their
 * own games by the strongest opponent.
 *
 * A change navigates, from the first page, so that the server lists the games
 * anew; the control shows the new choice at once while it does.
 */
export function SharedGamesControls({ view, offersMineOnly }: Props) {
  const t = useTranslations('sharedGames');
  const router = useRouter();
  const selectId = useId();
  const [shown, setShown] = useOptimistic(view);

  function show(next: GalleryView) {
    startTransition(() => {
      setShown(next);
      router.push(galleryHref(next));
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
      {offersMineOnly && (
        <label className="mr-auto flex cursor-pointer items-center gap-2 py-1.5 text-sm text-foreground">
          <input
            type="checkbox"
            checked={shown.mineOnly}
            onChange={(event) => show({ ...shown, mineOnly: event.target.checked })}
            className="h-4 w-4 cursor-pointer rounded border-border"
          />
          {t('list.mineOnly')}
        </label>
      )}
      <div className="flex items-center gap-2">
        {/* Beside the checkbox a phone has no room for the word in one row; it
            stays the select's name for a screen reader. */}
        <label
          htmlFor={selectId}
          className={`text-sm font-medium text-muted-foreground ${offersMineOnly ? 'max-sm:sr-only' : ''}`}
        >
          {t('list.sortBy')}
        </label>
        <select
          id={selectId}
          value={shown.sort}
          onChange={(event) => show({ ...shown, sort: event.target.value as SharedGamesSortMode })}
          className="rounded-md border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary focus:outline-none focus:ring-2 focus:ring-ring"
        >
          {SHARED_GAMES_SORT_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {/* sharedGames.list.sort.<mode>: sharedGames.list.sort.new, sharedGames.list.sort.clean, sharedGames.list.sort.strong (SHARED_GAMES_SORT_MODES) */}
              {t(`list.sort.${mode}`)}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
