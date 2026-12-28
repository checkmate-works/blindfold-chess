import { Link } from '@/i18n/routing';

import type { PublicPosition } from '@/lib/db/schema';

import { SectionTitle } from '@/app/[locale]/_components';
import { TEXT_LINK_MUTED_CLASSES } from '@/app/[locale]/_lib/link-classes';
import type { Locale } from '@/app/[locale]/_lib/types';

import { NextPositionCard } from './NextPositionCard';

type Props = {
  positions: Pick<PublicPosition, 'id' | 'fen' | 'title'>[];
  locale: Locale;
  /** Locale-relative detail route the tiles link into, without the id. */
  basePath: string;
  labels: {
    sectionTitle: string;
    /** Omit for a catalog with no side-to-move concept — see `NextPositionCard`. */
    whiteToMove?: string;
    blackToMove?: string;
  };
  /**
   * The same-author list link that used to stand alone under the attribution
   * row. Rendered as the section's header action so the cards (author-first)
   * and the "see all" destination read as one unit; where the heading has no
   * room beside it (a detail page's narrow column) it drops under the
   * heading rather than breaking the heading's words. Omitted for puzzles
   * whose author has no public profile.
   */
  authorLink?: {
    href: string;
    label: string;
  };
  /**
   * The section sits in a detail page's narrow right column on a desktop
   * (`PositionDetailLayout`), where four tiles in a row would be thumbnails
   * too small to read; there they go back to the phone's two by two.
   */
  inSideColumn?: boolean;
};

/**
 * Grid of up to four tappable board thumbnails, so a reader can go straight
 * to another position without the detour through the list. Four tiles lay out
 * as one row on desktop and two rows of two on a phone, which keeps the
 * section short enough that whatever follows it stays within reach.
 *
 * Four surfaces render it — the result screen and the detail page of each of
 * the two position catalogs — and the caller supplies what differs: the
 * heading and the route the tiles link into. A result screen heads it "Next"
 * for someone who has just finished; a detail page heads it "Other", above
 * the comments, for someone who has not started. The ranking behind all four
 * is one function, `loadNextPositions`.
 *
 * Renders nothing when there are no candidates, so the heading never sits
 * over an empty grid.
 */
export function NextPositionsSection({
  positions,
  locale,
  basePath,
  labels,
  authorLink,
  inSideColumn = false,
}: Props) {
  if (positions.length === 0) return null;

  const turnLabels =
    labels.whiteToMove && labels.blackToMove
      ? { whiteToMove: labels.whiteToMove, blackToMove: labels.blackToMove }
      : undefined;

  return (
    <section className="space-y-3">
      <SectionTitle>
        <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span>{labels.sectionTitle}</span>
          {authorLink && (
            <Link
              href={authorLink.href}
              locale={locale}
              className={`shrink-0 text-sm font-normal ${TEXT_LINK_MUTED_CLASSES}`}
            >
              {authorLink.label}
            </Link>
          )}
        </span>
      </SectionTitle>
      <ul
        className={`grid grid-cols-2 gap-3 sm:grid-cols-4 ${inSideColumn ? 'lg:grid-cols-2' : ''}`}
      >
        {positions.map((position) => (
          <li key={position.id}>
            <NextPositionCard
              id={position.id}
              fen={position.fen}
              title={position.title}
              locale={locale}
              basePath={basePath}
              labels={turnLabels}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
