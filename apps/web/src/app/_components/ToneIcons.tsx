import {
  CelebrationIcon,
  CorrectIcon,
  IncorrectIcon,
  MedalIcon,
  SideMarkerIcon,
  TrophyIcon,
  WarningIcon,
} from '@blindfold-chess/icons';
import type { MedalRank, SideMarkerSide } from '@blindfold-chess/icons';

/**
 * The `@blindfold-chess/icons` icons whose colour is their meaning (a medal's
 * metal, a verdict's green or red), painted in the theme's colours.
 *
 * The colours are set with classes rather than as props: `text-*` paints the
 * icon's main part and `fill-*` / `stroke-*` the two the `<svg>` passes down,
 * since a `var()` inside an SVG attribute is not honoured by every browser
 * (Safari). Which part each colour paints is in the icon's data TSDoc.
 *
 * Every mark is hidden from screen readers unless given `label`: the words
 * beside it normally say the same thing.
 */

type MarkProps = {
  size?: number;
  className?: string;
  /** Read out instead of hidden, for a mark with no words beside it. */
  label?: string;
};

function a11y(label: string | undefined) {
  return label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const };
}

const MEDAL_CLASSES: Record<MedalRank, string> = {
  1: 'text-podium-gold fill-medal-ribbon stroke-podium-gold-deep',
  2: 'text-podium-silver fill-medal-ribbon stroke-podium-silver-deep',
  3: 'text-podium-bronze fill-medal-ribbon stroke-podium-bronze-deep',
};

/** Whether a 1-based rank has a medal (the podium: 1st, 2nd, 3rd). */
export function isMedalRank(rank: number): rank is MedalRank {
  return rank === 1 || rank === 2 || rank === 3;
}

/** 🥇🥈🥉: a gold, silver or bronze medal with its numeral. */
export function MedalMark({
  rank,
  size = 20,
  className = '',
  label,
}: MarkProps & { rank: MedalRank }) {
  return (
    <MedalIcon
      rank={rank}
      size={size}
      className={`shrink-0 ${MEDAL_CLASSES[rank]} ${className}`}
      {...a11y(label)}
    />
  );
}

/** 🏆: a gold cup on a darker foot. */
export function TrophyMark({ size = 20, className = '', label }: MarkProps) {
  return (
    <TrophyIcon
      size={size}
      className={`shrink-0 text-podium-gold fill-podium-gold-deep ${className}`}
      {...a11y(label)}
    />
  );
}

/** 🎉: a party popper. */
export function CelebrationMark({ size = 20, className = '', label }: MarkProps) {
  return (
    <CelebrationIcon
      size={size}
      className={`shrink-0 text-celebration-cone fill-celebration-confetti stroke-celebration-streamer ${className}`}
      {...a11y(label)}
    />
  );
}

/** ○● / ⚪⚫: White's light disc or Black's dark one, outlined. */
export function SideMark({
  side,
  size = 14,
  className = '',
  label,
}: MarkProps & { side: SideMarkerSide }) {
  return (
    <SideMarkerIcon
      side={side}
      size={size}
      className={`shrink-0 text-foreground ${side === 'w' ? 'fill-side-white' : 'fill-side-black'} ${className}`}
      {...a11y(label)}
    />
  );
}

/** ✅: a white tick on a green disc (right, legal). */
export function CorrectMark({ size = 16, className = '', label }: MarkProps) {
  return (
    <CorrectIcon
      size={size}
      className={`shrink-0 text-success stroke-success-foreground ${className}`}
      {...a11y(label)}
    />
  );
}

/** ❌: a white cross on a red disc (wrong, illegal). */
export function IncorrectMark({ size = 16, className = '', label }: MarkProps) {
  return (
    <IncorrectIcon
      size={size}
      className={`shrink-0 text-destructive stroke-destructive-foreground ${className}`}
      {...a11y(label)}
    />
  );
}

/** ⚠: an exclamation mark in an amber triangle. */
export function WarningMark({ size = 16, className = '', label }: MarkProps) {
  return (
    <WarningIcon
      size={size}
      className={`shrink-0 text-warning stroke-warning-mark ${className}`}
      {...a11y(label)}
    />
  );
}
