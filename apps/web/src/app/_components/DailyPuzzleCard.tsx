import { getTranslations } from 'next-intl/server';

import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';

import { getDailyPuzzle } from '@/lib/positions/queries';
import { ThemedBoardThumbnail } from '@/lib/positions/ui/ThemedBoardThumbnail';

import { HoverPrefetchIntlLink } from '@/app/[locale]/_components/HoverPrefetchIntlLink';
import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { Button } from './Button';

type Props = {
  locale: string;
  /**
   * `'full'` (default) — the tall marketing card used on the signed-in
   * dashboard: full-width board on top, uppercase label, title, description,
   * bottom-right CTA.
   *
   * `'compact'` — the mobile app's card, drawn between the puzzle list's
   * section title and its rows: the board on the left, and beside it the
   * caption, the title, the side to move and the button. It is as wide as the
   * list under it.
   */
  variant?: 'full' | 'compact';
};

/**
 * "Daily Puzzle" card — one puzzle per day, linking to its practice page.
 *
 * Async Server Component, so it must NOT be re-exported from the
 * `_components` barrel; import it by path. Rendered on the signed-in
 * dashboard (`/`) and over the rows of the puzzle list
 * (`/[locale]/practice/puzzle`); both share the same puzzle for the day because
 * `getDailyPuzzle` is seeded on the UTC date. The pick comes from the
 * admin-curated `featured_puzzles` pool; when the pool is empty this renders
 * `null`, which is the intended "no daily puzzle" state.
 *
 * Copy still lives under the `landing` i18n namespace, where the card was
 * first introduced. Kept there deliberately: renaming the keys would mean
 * touching every locale file for no user-visible gain.
 */
export async function DailyPuzzleCard({ locale, variant = 'full' }: Props) {
  const t = await getTranslations({ locale, namespace: 'landing' });
  const puzzle = await getDailyPuzzle();

  if (!puzzle) return null;

  const href = `/practice/puzzle/${puzzle.id}`;
  const label = t('dashboard.dailyPuzzleTitle');

  if (variant === 'compact') {
    const tPuzzle = await getTranslations({ locale, namespace: 'practice.puzzle' });

    return (
      <div className="flex gap-4 rounded-xl border border-border bg-card p-4">
        <ThemedBoardThumbnail
          fen={puzzle.fen}
          className="h-32 w-32 flex-shrink-0 overflow-hidden rounded-md"
        />
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
          <div className="space-y-1">
            <p className="text-xs font-bold text-muted-foreground">{label}</p>
            <h2 className="line-clamp-2 break-words text-base font-bold leading-5 text-foreground">
              {puzzle.title}
            </h2>
            <p className="text-sm text-muted-foreground">
              {isBlackToMoveFromFen(puzzle.fen)
                ? tPuzzle('list.blackToMove')
                : tPuzzle('list.whiteToMove')}
            </p>
          </div>
          <HoverPrefetchIntlLink
            href={href}
            locale={locale}
            className={`self-end rounded-[14px] ${FOCUS_RING_CLASSES}`}
          >
            {/* The app's button: 44px tall, a 14px corner (`!` beats the shared
                button's own `rounded-md`), a 15px semibold label. */}
            <Button
              asChild
              variant="primary"
              size="sm"
              className="min-h-11 rounded-[14px]! text-[15px] font-semibold"
            >
              {tPuzzle('detail.startSolving')}
            </Button>
          </HoverPrefetchIntlLink>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-2xl bg-card border border-border rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow">
      <div className="flex flex-col sm:flex-row">
        <div className="w-full sm:w-48 h-48 flex-shrink-0 bg-muted">
          <ThemedBoardThumbnail fen={puzzle.fen} className="w-full h-full" />
        </div>
        <div className="flex-1 p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-primary uppercase tracking-wider mb-1">
              {label}
            </h3>
            <h4 className="text-xl font-bold text-foreground line-clamp-1 mb-2">{puzzle.title}</h4>
            {puzzle.description && (
              <p className="text-sm text-muted-foreground line-clamp-2 mb-4">
                {puzzle.description}
              </p>
            )}
          </div>
          <div className="flex justify-end">
            <HoverPrefetchIntlLink href={href} locale={locale}>
              <Button variant="primary" size="sm" className="rounded-full px-6">
                {t('dashboard.dailyPuzzleAction')}
              </Button>
            </HoverPrefetchIntlLink>
          </div>
        </div>
      </div>
    </div>
  );
}
