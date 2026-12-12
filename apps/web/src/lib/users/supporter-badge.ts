import { isSupporterBadgeShape } from '@blindfold-chess/icons/data';
import type { SupporterBadgeShape } from '@blindfold-chess/icons/data';
import { isSupporterBadgeColor } from '@blindfold-chess/ui';
import type { SupporterBadgeColor } from '@blindfold-chess/ui';

/**
 * A supporter badge (サポーターバッジ) as chosen: a shape and a colour,
 * picked independently on /support by a member who has supported the site.
 */
export type SupporterBadge = { shape: SupporterBadgeShape; color: SupporterBadgeColor };

/**
 * Read the two stored columns as a badge, or `null` when there is none or
 * either name is one this build does not know (a shape or colour that was
 * retired after someone chose it shows as no badge rather than breaking
 * the row it sits in).
 */
export function toSupporterBadge(row: {
  supporterBadgeShape: string | null | undefined;
  supporterBadgeColor: string | null | undefined;
}): SupporterBadge | null {
  const { supporterBadgeShape: shape, supporterBadgeColor: color } = row;
  if (!isSupporterBadgeShape(shape) || !isSupporterBadgeColor(color)) return null;
  return { shape, color };
}
