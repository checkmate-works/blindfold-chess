import Link from 'next/link';

import { FILTER_CHIP_ROW_CLASS_NAME, filterChipClassName } from './filter-chip-style';

type FilterChipLink = {
  /** Where the chip goes: the page with this choice made. */
  href: string;
  label: string;
  /** Whether this is the choice the page shows. */
  on: boolean;
  /** Read out instead of `label`, for a chip whose label is an icon. */
  title?: string;
};

type Props = {
  chips: FilterChipLink[];
  /** Names the row as a whole ("Period"). */
  ariaLabel: string;
};

/**
 * {@link FilterChips} for a choice that is part of the URL: each chip is a
 * link to the page with that choice made, drawn the same way.
 *
 * @description
 * A link and not a button that calls `router.push`: on iOS a navigation
 * started from script without a tap on a link is classed by WebKit's
 * swipe-back hardening (WebKit bug 248303) as a "dummy" history entry, and
 * swiping back then skips it or freezes on the old page. A real `<a>` keeps
 * the tap's activation. It also works without JavaScript and gives each
 * choice its own crawlable URL.
 */
export function FilterChipLinks({ chips, ariaLabel }: Props) {
  return (
    <nav aria-label={ariaLabel} className={FILTER_CHIP_ROW_CLASS_NAME}>
      {chips.map((chip) => (
        <Link
          key={chip.href}
          href={chip.href}
          aria-current={chip.on ? 'page' : undefined}
          title={chip.title}
          className={filterChipClassName(chip.on)}
        >
          {chip.label}
        </Link>
      ))}
    </nav>
  );
}
