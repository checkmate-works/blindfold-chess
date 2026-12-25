// Semantic UI colors for light mode
export const lightColors = {
  background: "#f0f0f0",
  foreground: "#3d3d3d",
  card: "#ffffff",
  cardForeground: "#3d3d3d",
  primary: "#3893E8",
  primaryForeground: "#ffffff",
  secondary: "#e8e8e8",
  secondaryForeground: "#3d3d3d",
  muted: "#e8e8e8",
  mutedForeground: "#7f7f7f",
  accent: "#f0f0f0",
  accentForeground: "#3d3d3d",
  destructive: "#dc524a",
  destructiveForeground: "#ffffff",
  destructiveSoft: "#fde8e8",
  destructiveSoftForeground: "#991b1b",
  success: "#16a34a",
  successForeground: "#ffffff",
  successSoft: "#dcfce7",
  successSoftForeground: "#166534",
  warning: "#d97706",
  warningForeground: "#ffffff",
  warningSoft: "#fef9c3",
  warningSoftForeground: "#854d0e",
  info: "#2563eb",
  infoForeground: "#ffffff",
  infoSoft: "#dbeafe",
  infoSoftForeground: "#1e40af",
  caution: "#ea580c",
  cautionForeground: "#ffffff",
  cautionSoft: "#ffedd5",
  cautionSoftForeground: "#9a3412",
  // A list row's leading tile in colour (the mobile app's `ListIcon`
  // tones): the glyph in the accent on a pale tile of it, never a solid
  // fill, which reads as a button. Blue is the brand's, for what the app
  // itself teaches or drills (a practice, a rank's guide); purple is for
  // the articles beside them. Not `primary`: dark mode's primary is a warm
  // white, which drew these tiles as grey as the plain ones.
  accentBlue: "#3893E8",
  accentBlueSoft: "#e6f1fc",
  // The articles' tile, a greyed lavender rather than `accentPurple`: the
  // saturated purple stood out ahead of the guide's blue tile above it,
  // where an article should read as further reading beside the guide.
  // Dark mode keeps `accentPurple`'s values, which sit quietly there.
  listIconPurple: "#9a85d1",
  listIconPurpleSoft: "#f1eefa",
  accentPurple: "#9333ea",
  accentPurpleSoft: "#f3e8ff",
  accentOrange: "#ea580c",
  accentOrangeSoft: "#ffedd5",
  // Vivid metallic medal colors for the podium accents (the leaderboard
  // rows' left borders). The former values were pale tints (#fef9c3 /
  // #f3f4f6 / #ffedd5) that read as washed-out yellow/gray/cream, which
  // left silver & bronze too faint next to gold. These saturated medal
  // tones give the top 3 comparable visual weight.
  podiumGold: "#e6b422",
  podiumGoldForeground: "#854d0e",
  podiumSilver: "#b0b3b8",
  podiumSilverForeground: "#4b5563",
  podiumBronze: "#c17f3f",
  podiumBronzeForeground: "#c2410c",
  // The deeper tone of each medal's metal: the numeral on `MedalIcon`'s
  // disc and the trophy's foot. The same in both themes, since it is read
  // against the metal, not the page.
  podiumGoldDeep: "#8a6100",
  podiumSilverDeep: "#5b6068",
  podiumBronzeDeep: "#7a4a1c",
  // The medal's ribbon: the brand blue, so the metal is the only colour
  // that differs between the three medals.
  medalRibbon: "#3893E8",
  // The streak's flame (`StreakIcon`, 連続練習日数): a warm orange with a
  // lighter yellow core, so the drawing reads as fire as the 🔥 emoji did.
  // The icon is decorative (the words beside it say "streak"), so it is not
  // held to a contrast ratio; the orange is a step lighter than
  // `accentOrange` because the darker one read as red-brown at 14px.
  streakFlame: "#f97316",
  streakFlameCore: "#fcd34d",
  // The supporter badge's colours (サポーターバッジ): the supporter picks
  // one, and any of them paints any badge shape. Vivid so the small badge
  // reads beside a name. The badge is decorative (it carries an accessible
  // name), so these are not held to a contrast ratio. Dark mode lifts each a
  // step so it does not sink into the warm dark page.
  supporterBadgeGold: "#e6b422",
  supporterBadgeSilver: "#a3a7ad",
  supporterBadgeBronze: "#c17f3f",
  supporterBadgeRed: "#e5484d",
  supporterBadgePink: "#ec4899",
  supporterBadgePurple: "#9333ea",
  supporterBadgeBlue: "#3893E8",
  supporterBadgeGreen: "#16a34a",
  // The party popper (`CelebrationIcon`, the 🎉 it replaces): an amber
  // cone, pink confetti and blue streamers. Decorative like the flame.
  celebrationCone: "#f59e0b",
  celebrationConfetti: "#ec4899",
  celebrationStreamer: "#3893E8",
  // The sides of a chess game (`SideMarkerIcon`, outlined in `foreground`):
  // White is light and Black dark in both themes. The text colour would
  // not do for Black, as dark mode's is a light grey.
  sideWhite: "#ffffff",
  sideBlack: "#3d3d3d",
  // The exclamation mark in `WarningIcon`'s `warning` triangle: white on
  // light mode's deeper amber, near-black on dark mode's brighter one.
  warningMark: "#ffffff",
  // What shows an amount: a chart's data marks (a score line, an Exp bar, a
  // heatmap cell), the fill of a progress bar, the ring of a timer. Its own
  // token rather than `primary`: dark mode's primary is a warm white, which
  // drew all of them in black and white. Marks of a position or a choice (a
  // page dot, a selected chip) stay `primary`, with the controls. What a series is
  // compared with (the previous period) stays `mutedForeground`, dashed, as
  // it is context and not a second category. The admin overrides this
  // variable with its own blue.
  chart1: "#3893E8",
  border: "#cccccc",
  input: "#ffffff",
  ring: "#3893E8",
  linkPrimary: "#3893E8",
  linkSecondary: "#7f7f7f",
} as const;

// Semantic UI colors for dark mode (Lichess-inspired warm dark)
export const darkColors = {
  background: "#161512",
  foreground: "#bababa",
  card: "#262421",
  cardForeground: "#bababa",
  // The main action is a warm white with the page's near-black as its label
  // (13.9:1), not light mode's blue: #3893E8 under white text stood only
  // 3.2:1 and read as a cold patch on the warm dark page. Being the
  // brightest thing on the screen is what makes it the main action here.
  // What the player taps as text (`linkPrimary`), the focus ring (`ring`)
  // and a switch that is on stay blue: a warm white link reads as body text,
  // and a white switch thumb vanishes on a warm white track.
  //
  // Considered and kept to return to: a soft blue fill #8ec5f5 with the same
  // #161512 label (10:1). It was the first recommendation, keeping the
  // brand's hue in dark mode. Going back is these two values plus the dark
  // `primaryPressed` in the mobile app's `theme/surface.ts` (#6fb0eb, under
  // which the label keeps 7.9:1).
  primary: "#e3e0db",
  primaryForeground: "#161512",
  // The neutral fills (secondary, muted, accent) mirror light mode's step
  // off the card rather than being picked by eye: #34312e stands 1.20:1
  // from `card` as #e8e8e8 does (1.23:1) from white, and `mutedForeground`
  // on it keeps light's 3.2:1. The former #2b2926 stood 1.07:1 from `card`,
  // so a secondary button, a muted chip or a selected segment laid on a card
  // all but vanished. A lighter fill (#3a3835) separates more but drops
  // muted text on it to 2.9:1.
  secondary: "#34312e",
  secondaryForeground: "#bababa",
  muted: "#34312e",
  mutedForeground: "#7f7f7f",
  accent: "#34312e",
  accentForeground: "#bababa",
  destructive: "#dc524a",
  destructiveForeground: "#ffffff",
  destructiveSoft: "rgba(220, 82, 74, 0.15)",
  destructiveSoftForeground: "#fca5a5",
  success: "#22c55e",
  successForeground: "#ffffff",
  successSoft: "rgba(34, 197, 94, 0.15)",
  successSoftForeground: "#86efac",
  warning: "#f59e0b",
  warningForeground: "#ffffff",
  warningSoft: "rgba(245, 158, 11, 0.15)",
  warningSoftForeground: "#fde68a",
  info: "#3b82f6",
  infoForeground: "#ffffff",
  infoSoft: "rgba(59, 130, 246, 0.15)",
  infoSoftForeground: "#93c5fd",
  caution: "#f97316",
  cautionForeground: "#ffffff",
  cautionSoft: "rgba(249, 115, 22, 0.15)",
  cautionSoftForeground: "#fdba74",
  // `linkPrimary`'s soft blue, the brand's hue at dark mode's brightness.
  // The tile is a deep blue laid thin, as `accentPurpleSoft` is: the soft
  // blue itself laid thin turned grey on the warm dark card.
  accentBlue: "#8ec5f5",
  accentBlueSoft: "rgba(37, 99, 235, 0.28)",
  listIconPurple: "#c084fc",
  listIconPurpleSoft: "rgba(88, 28, 135, 0.3)",
  accentPurple: "#c084fc",
  accentPurpleSoft: "rgba(88, 28, 135, 0.3)",
  accentOrange: "#fb923c",
  accentOrangeSoft: "rgba(124, 45, 18, 0.3)",
  // Brighter metal tones so all three podium accents read clearly against
  // the warm dark background. See lightColors note above.
  podiumGold: "#f0c44d",
  podiumGoldForeground: "#fbbf24",
  podiumSilver: "#c4c7cc",
  podiumSilverForeground: "#d1d5db",
  podiumBronze: "#d18f52",
  podiumBronzeForeground: "#fb923c",
  podiumGoldDeep: "#8a6100",
  podiumSilverDeep: "#5b6068",
  podiumBronzeDeep: "#7a4a1c",
  medalRibbon: "#8ec5f5",
  // A step lighter than light mode's flame, as the other accents are, so
  // it glows rather than sits dark on the warm near-black page.
  streakFlame: "#fb923c",
  streakFlameCore: "#fde68a",
  supporterBadgeGold: "#f0c44d",
  supporterBadgeSilver: "#c9ccd1",
  supporterBadgeBronze: "#d39257",
  supporterBadgeRed: "#f87171",
  supporterBadgePink: "#f472b6",
  supporterBadgePurple: "#c084fc",
  supporterBadgeBlue: "#60a5fa",
  supporterBadgeGreen: "#4ade80",
  celebrationCone: "#fbbf24",
  celebrationConfetti: "#f472b6",
  celebrationStreamer: "#8ec5f5",
  sideWhite: "#e3e0db",
  sideBlack: "#161512",
  warningMark: "#161512",
  // The brand's hue one step brighter (6.1:1 on a card). Not
  // `linkPrimary`'s paler #8ec5f5: a heatmap lays this colour thin for its
  // lower levels, where the pale blue turns grey on the warm card.
  chart1: "#5ba8f0",
  border: "#7f7f7f",
  input: "#2b2926",
  ring: "#3893E8",
  // A soft blue (#8ec5f5, 10:1 on the page, 8.4:1 on a card) rather than
  // light mode's #3893E8: the saturated blue stood out as a cold patch
  // among the warm greys of every dark screen, where links are the one
  // coloured text. Lifting it keeps the brand's hue and reads as tappable
  // without pulling the eye ahead of the main action.
  linkPrimary: "#8ec5f5",
  linkSecondary: "#7f7f7f",
} as const;

// Type for theme colors (widened to string so both light and dark satisfy it)
export type ThemeColors = { [K in keyof typeof lightColors]: string };

/**
 * Chess-specific colors (not affected by light/dark mode). JS-only — not
 * emitted as CSS variables by `generateThemeCSS`; read directly by mobile.
 */
export const chessColors = {
  boardLight: "#f0d9b5",
  boardDark: "#b58863",
  boardHighlight: "#ffff00",
  boardHighlightCorrect: "#22c55e",
  boardHighlightIncorrect: "#ef4444",
  /**
   * The coordinate quiz's answer square once a question is answered:
   * Tailwind's `green-500` with an inset `green-600` ring at half opacity.
   * The same in both modes, as the squares around it are. The web darkens
   * it to `green-700` in dark mode; the app keeps the board one picture in
   * both modes instead.
   */
  boardTarget: "#22c55e",
  boardTargetRing: "rgba(22, 163, 74, 0.5)",
  /**
   * The square a board points the player to (a quiz's target, the square
   * just filled in a help picture, the rank being read), laid over the
   * square at partial opacity. The brand's blue in both modes, not
   * `primary`: the board does not change with the mode, and dark mode's
   * `primary` is a warm white that washed the square out instead of
   * marking it.
   */
  boardFocus: "#3893E8",
  /**
   * A mark drawn on a square (the knight tour's cross on a visited square).
   * Light mode's text colour in both modes, for the same reason: dark
   * mode's light `foreground` faded into the light squares.
   */
  boardMark: "#3d3d3d",
  /**
   * Text laid over the board itself (the coordinate quiz's target name, the
   * countdown before a timed session). White in both modes, with a dark
   * shadow behind it: the board's squares do not change with the mode, so a
   * mode colour such as `primaryForeground` (near-black in dark mode) would
   * vanish on the dark squares. The web draws the same text `text-white`.
   */
  boardOverlayText: "#ffffff",
} as const;

/**
 * The four colours of an arrow or a circle a member draws over a board (a
 * chunk's representative position): lichess's default brushes, which the
 * web's `BoardAnnotationOverlay` draws with too. The same in both modes, as
 * the board under them is. JS-only; read directly by mobile.
 */
export const boardAnnotationColors = {
  green: "#15781b",
  red: "#882020",
  yellow: "#e68f00",
  blue: "#003088",
} as const;

/**
 * Semantic feedback colors (not affected by light/dark mode). JS-only — not
 * emitted as CSS variables by `generateThemeCSS`.
 */
export const feedbackColors = {
  success: "#22c55e",
  error: "#ef4444",
  warning: "#f59e0b",
  /** Translucent tint of `success` — for subtle highlight backgrounds. */
  successSoft: "rgba(34, 197, 94, 0.1)",
  /** Translucent tint of `error` — for subtle highlight backgrounds. */
  errorSoft: "rgba(239, 68, 68, 0.1)",
} as const;

// Board theme colors (moved from @blindfold-chess/types to keep that package type-only)
import type { BoardTheme, BoardThemeColors } from "@blindfold-chess/types";

export const boardThemeColors = {
  monotone: {
    light: "#e6e3de",
    dark: "#78716c",
    lightText: "#57534e",
    darkText: "#d6d3d1",
  },
  lichess: {
    light: "#f0d9b5",
    dark: "#b58863",
    lightText: "#b58863",
    darkText: "#f0d9b5",
  },
  chesscom: {
    light: "#eeeed2",
    dark: "#769656",
    lightText: "#769656",
    darkText: "#eeeed2",
  },
} as const satisfies Record<BoardTheme, BoardThemeColors>;
