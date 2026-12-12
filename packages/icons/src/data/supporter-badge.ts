import type { TonedIconSvgData } from "./types";

/**
 * The shapes a supporter may pick for the badge beside their name
 * (サポーターバッジ). Each is a filled silhouette in one colour, so any
 * shape can be painted in any of the badge colours the app offers: the
 * shape and the colour are chosen separately.
 *
 * They are deliberately generic marks rather than drawings tied to this
 * site (a blindfold, a knight): a supporter is choosing something to wear,
 * and plain symbols read at the 14px the badge is drawn at beside a name.
 * They share the line icons' 24-unit grid.
 */
export const SUPPORTER_BADGE_SHAPES = [
  "heart",
  "star",
  "crown",
  "gem",
  "sparkle",
  "shield",
] as const;

export type SupporterBadgeShape = (typeof SUPPORTER_BADGE_SHAPES)[number];

/** Whether a value read from storage or a form names a badge shape. */
export function isSupporterBadgeShape(
  value: unknown,
): value is SupporterBadgeShape {
  return (
    typeof value === "string" &&
    (SUPPORTER_BADGE_SHAPES as readonly string[]).includes(value)
  );
}

const HEART =
  "M12 21C12 21 2.5 15.2 2.5 8.8C2.5 5.9 4.7 3.6 7.4 3.6C9.3 3.6 11 4.7 12 6.3C13 4.7 14.7 3.6 16.6 3.6C19.3 3.6 21.5 5.9 21.5 8.8C21.5 15.2 12 21 12 21Z";

/**
 * Each shape's layers, all in the `main` tone. The star and the crown are
 * filled and stroked in the same colour so their points come out rounded;
 * the gem's facets are separate pieces with a hairline between them, and
 * the shield's heart is a hole (even-odd), so both read as drawings in a
 * single colour rather than needing a second one.
 */
export const supporterBadgeData: Record<SupporterBadgeShape, TonedIconSvgData> =
  {
    heart: {
      viewBox: "0 0 24 24",
      strokeWidth: "0",
      layers: [{ d: HEART, tone: "main", paint: "fill" }],
    },
    star: {
      viewBox: "0 0 24 24",
      strokeWidth: "1.6",
      layers: [
        {
          d: "M12 3L14.53 9.12L21.13 9.63L16.09 13.92L17.64 20.37L12 16.9L6.36 20.37L7.91 13.92L2.87 9.63L9.47 9.12Z",
          tone: "main",
          paint: "both",
        },
      ],
    },
    crown: {
      viewBox: "0 0 24 24",
      strokeWidth: "1.4",
      layers: [
        {
          d: "M3 8.5L7.6 12.2L12 5.5L16.4 12.2L21 8.5L19.4 17.4H4.6Z",
          tone: "main",
          paint: "both",
        },
        {
          d: "M5.6 18.6H18.4A1 1 0 0 1 19.4 19.6V20A1 1 0 0 1 18.4 21H5.6A1 1 0 0 1 4.6 20V19.6A1 1 0 0 1 5.6 18.6Z",
          tone: "main",
          paint: "fill",
        },
        {
          d: "M1.4 7.6A1.6 1.6 0 1 0 4.6 7.6A1.6 1.6 0 1 0 1.4 7.6ZM10.4 4.4A1.6 1.6 0 1 0 13.6 4.4A1.6 1.6 0 1 0 10.4 4.4ZM19.4 7.6A1.6 1.6 0 1 0 22.6 7.6A1.6 1.6 0 1 0 19.4 7.6Z",
          tone: "main",
          paint: "fill",
        },
      ],
    },
    gem: {
      viewBox: "0 0 24 24",
      strokeWidth: "0",
      layers: [
        {
          d: "M2.86 8.75L6.68 3.91L8.54 8.75ZM7.48 3.5L11.5 3.5L9.25 8.08ZM12 4.52L14.08 8.75L9.92 8.75ZM12.5 3.5L16.52 3.5L14.75 8.08ZM17.32 3.91L21.14 8.75L15.46 8.75ZM2.86 9.65L8.84 9.65L11.34 20.19ZM9.77 9.65L14.23 9.65L12 19.05ZM15.16 9.65L21.14 9.65L12.66 20.19Z",
          tone: "main",
          paint: "fill",
        },
      ],
    },
    sparkle: {
      viewBox: "0 0 24 24",
      strokeWidth: "0",
      layers: [
        {
          d: "M10.5 3C11.3 8.4 13.9 11 19 11.8C13.9 12.6 11.3 15.2 10.5 20.6C9.7 15.2 7.1 12.6 2 11.8C7.1 11 9.7 8.4 10.5 3ZM18.5 2C18.8 4 19.8 5 21.8 5.3C19.8 5.6 18.8 6.6 18.5 8.6C18.2 6.6 17.2 5.6 15.2 5.3C17.2 5 18.2 4 18.5 2ZM18 15.6C18.2 17 18.9 17.7 20.3 17.9C18.9 18.1 18.2 18.8 18 20.2C17.8 18.8 17.1 18.1 15.7 17.9C17.1 17.7 17.8 17 18 15.6Z",
          tone: "main",
          paint: "fill",
        },
      ],
    },
    shield: {
      viewBox: "0 0 24 24",
      strokeWidth: "1.2",
      layers: [
        {
          d: "M12 2.5L20 5.5V11.2C20 16 16.6 19.8 12 21.5C7.4 19.8 4 16 4 11.2V5.5ZM12 16.4C12 16.4 7.6 13.8 7.6 10.8C7.6 9.4 8.6 8.4 9.9 8.4C10.8 8.4 11.6 8.9 12 9.7C12.4 8.9 13.2 8.4 14.1 8.4C15.4 8.4 16.4 9.4 16.4 10.8C16.4 13.8 12 16.4 12 16.4Z",
          tone: "main",
          paint: "fill",
          fillRule: "evenodd",
        },
      ],
    },
  };
