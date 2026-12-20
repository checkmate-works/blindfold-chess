import Link from 'next/link';

import { RANK_COLORS, type RankSlug } from '@/lib/db/data/ranks';

import { getBeltColorHex, isWhiteBelt } from '@/app/[locale]/(public)/dojo/ranks/_lib/belt-colors';

/**
 * Belt colors light enough to need dark text for contrast.
 *
 * Only the white belt (mukyu) qualifies. Yellow (3kyu) intentionally uses
 * white text along with the other kyu/dan ranks: in dark mode the
 * `text-foreground` token resolves to a light tone, which collapses contrast
 * against a yellow background, and visually it kept 3kyu out of sync with
 * the other belts. White-on-yellow is the consistent choice that reads
 * acceptably under both color schemes.
 */
const LIGHT_BELT_COLORS = new Set(['white']);

type Props = {
  slug: RankSlug;
  label: string;
  locale: string;
  /**
   * What the badge is saying about the rank.
   *
   * `'target'` (default) invites the reader toward a rank they could earn —
   * under a practice card, or above the games list — and carries a trailing
   * arrow, because there the badge is a call to action.
   *
   * `'held'` states a rank someone already holds, on their public profile.
   * There is nowhere the reader is being sent, so the arrow is noise: it
   * reads as an instruction attached to a fact.
   */
  meaning?: 'target' | 'held';
  /**
   * Makes the badge a button that runs this instead of a link to the rank's
   * page — the practice list opens the rank's introduction over itself —
   * and drops the arrow, since nothing is followed.
   * Only from a client component, which can hand a function down.
   */
  onPress?: () => void;
  /** The button's accessible name when `onPress` is given ("About 5th Kyū"). */
  pressLabel?: string;
};

/**
 * Belt-colored pill link to a rank detail page (`/<locale>/dojo/ranks/<slug>`).
 *
 * The one way a kyu/dan rank is shown anywhere: under each practice card, on
 * the games page, and as a member's held rank on their public profile. The
 * belt's colour has to be the pill's own fill rather than a swatch beside a
 * neutral pill — a small dark dot on a white pill reads as a white belt, which
 * is what 初段 looked like on the profile before this became shared.
 *
 * Every variant is still a link to the rank's page; `meaning` changes only
 * whether the badge asks to be followed. See that prop.
 */
export function BeltRankBadge({
  slug,
  label,
  locale,
  meaning = 'target',
  onPress,
  pressLabel,
}: Props) {
  const beltColor = getBeltColorHex(slug);
  const useDarkText = LIGHT_BELT_COLORS.has(RANK_COLORS[slug]);
  const className = `inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold leading-none shadow-sm transition-opacity hover:opacity-80 ${
    useDarkText ? 'text-foreground' : 'text-white'
  } ${isWhiteBelt(beltColor) ? 'border border-border' : ''}`;
  // The arrow promises a page to go to; a badge that opens a sheet over the
  // page has none, as the app's rank pill has none.
  const text = meaning === 'held' || onPress ? label : `${label} →`;

  if (onPress) {
    return (
      <button
        type="button"
        onClick={onPress}
        aria-label={pressLabel}
        className={`cursor-pointer ${className}`}
        style={{ backgroundColor: beltColor }}
      >
        {text}
      </button>
    );
  }
  return (
    <Link
      href={`/${locale}/dojo/ranks/${slug}`}
      className={className}
      style={{ backgroundColor: beltColor }}
    >
      {text}
    </Link>
  );
}
