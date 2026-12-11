'use client';

import { Link } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { SupporterBadgeIcon } from '@blindfold-chess/icons';
import type { SupporterBadgeColor } from '@blindfold-chess/ui';

import { toSupporterBadge } from '@/lib/users/supporter-badge';

/**
 * Each badge colour as a text-colour class, written out in full so
 * Tailwind finds them. The icon paints in `currentColor`, and a class
 * rather than a `var()` in the SVG attribute is what Safari honours.
 */
export const SUPPORTER_BADGE_COLOR_CLASSES: Record<SupporterBadgeColor, string> = {
  gold: 'text-supporter-badge-gold',
  silver: 'text-supporter-badge-silver',
  bronze: 'text-supporter-badge-bronze',
  red: 'text-supporter-badge-red',
  pink: 'text-supporter-badge-pink',
  purple: 'text-supporter-badge-purple',
  blue: 'text-supporter-badge-blue',
  green: 'text-supporter-badge-green',
};

type Props = {
  shape: string | null | undefined;
  color: string | null | undefined;
  size?: number;
  className?: string;
  /**
   * When `true` (default) the badge links to the support page. Pass `false`
   * where it already sits inside a link (an anchor may not contain one).
   */
  linkToSupport?: boolean;
};

/**
 * The supporter badge (サポーターバッジ) a member wears beside their name:
 * the shape and colour they chose on /support. Renders nothing when they
 * wear none, or when the stored pair names a shape or colour this build
 * does not offer.
 *
 * The badge is named "Supporter" (also its tooltip), so it is not left to
 * its colour to say what it is. Pressing it opens the support page, where
 * anyone curious about it learns how to support and a supporter changes
 * their badge. The click does not bubble: on a card whose whole surface is
 * a link, or a row with its own click handler, it opens only the support
 * page.
 */
export function SupporterBadge({
  shape,
  color,
  size = 14,
  className = '',
  linkToSupport = true,
}: Props) {
  const t = useTranslations('supporterBadge');
  const badge = toSupporterBadge({ supporterBadgeShape: shape, supporterBadgeColor: color });
  if (!badge) return null;
  const label = t('label');
  const icon = (
    <SupporterBadgeIcon
      shape={badge.shape}
      size={size}
      aria-hidden
      className={SUPPORTER_BADGE_COLOR_CLASSES[badge.color]}
    />
  );
  if (!linkToSupport) {
    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        className={`inline-flex shrink-0 ${className}`}
      >
        {icon}
      </span>
    );
  }
  return (
    <Link
      href="/support"
      aria-label={label}
      title={label}
      onClick={(e) => e.stopPropagation()}
      className={`inline-flex shrink-0 hover:opacity-80 transition-opacity ${className}`}
    >
      {icon}
    </Link>
  );
}
