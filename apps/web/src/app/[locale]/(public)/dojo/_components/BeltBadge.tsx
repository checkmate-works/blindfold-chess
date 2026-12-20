import { BELT_COLOR_HEX, MUKYU_SLUG, type RankSlug } from '@blindfold-chess/features/dojo-ranks';
import { BeltIcon } from '@blindfold-chess/icons';

/**
 * A rank's badge: a circle in the belt colour with the belt drawn on it in
 * white, as the app's `BeltBadge` draws it. Mukyu has no colour yet, so it
 * is a muted circle with a grey belt. The 1px border keeps the near-black
 * 1dan circle visible on the dark theme. Decorative: the row or card it sits
 * in names the rank.
 */
export function BeltBadge({ slug, size = 32 }: { slug: RankSlug; size?: number }) {
  const mukyu = slug === MUKYU_SLUG;
  return (
    <span
      aria-hidden="true"
      data-testid={`belt-badge-${slug}`}
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-border ${
        mukyu ? 'bg-muted text-muted-foreground' : 'text-white'
      }`}
      style={{
        width: size,
        height: size,
        ...(mukyu ? {} : { backgroundColor: BELT_COLOR_HEX[slug] }),
      }}
    >
      <BeltIcon size={Math.round(size * 0.58)} />
    </span>
  );
}
