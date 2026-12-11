'use client';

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
};

/**
 * The supporter badge (サポーターバッジ) a member wears beside their name:
 * the shape and colour they chose on /support. Renders nothing when they
 * wear none, or when the stored pair names a shape or colour this build
 * does not offer.
 *
 * The badge is an image named "Supporter" (also its tooltip), so it is not
 * left to its colour to say what it is.
 */
export function SupporterBadge({ shape, color, size = 14, className = '' }: Props) {
  const t = useTranslations('supporterBadge');
  const badge = toSupporterBadge({ supporterBadgeShape: shape, supporterBadgeColor: color });
  if (!badge) return null;
  const label = t('label');
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-flex shrink-0 ${className}`}
    >
      <SupporterBadgeIcon
        shape={badge.shape}
        size={size}
        aria-hidden
        className={SUPPORTER_BADGE_COLOR_CLASSES[badge.color]}
      />
    </span>
  );
}
