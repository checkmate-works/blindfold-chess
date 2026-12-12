/**
 * The colours a supporter may pick for the badge beside their name
 * (サポーターバッジ), in the order the picker offers them. Each name is a
 * theme colour, `supporterBadge<Name>` in `lightColors` / `darkColors`
 * (the web reads it as `text-supporter-badge-<name>`).
 *
 * The names, not the hex values, are what a profile stores, so a colour
 * can be retuned for either theme without touching anyone's choice.
 */
export const SUPPORTER_BADGE_COLORS = [
  "gold",
  "silver",
  "bronze",
  "red",
  "pink",
  "purple",
  "blue",
  "green",
] as const;

export type SupporterBadgeColor = (typeof SUPPORTER_BADGE_COLORS)[number];

/** The colour a supporter starts with until they pick another. */
export const DEFAULT_SUPPORTER_BADGE_COLOR: SupporterBadgeColor = "gold";

/** Whether a value read from storage or a form names a badge colour. */
export function isSupporterBadgeColor(
  value: unknown,
): value is SupporterBadgeColor {
  return (
    typeof value === "string" &&
    (SUPPORTER_BADGE_COLORS as readonly string[]).includes(value)
  );
}
