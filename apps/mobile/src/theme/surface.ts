import { darkColors, lightColors, type ThemeColors } from "@blindfold-chess/ui";

/**
 * Surface colors: the app-only colors that paint the page and the panels on
 * it, merged by `ThemeProvider` into `useTheme().colors` on top of the shared
 * `@blindfold-chess/ui` palette.
 *
 * @description
 * The app's look is "flat", and these tokens exist to express that rule:
 *
 * - The page behind every screen is white (`page`).
 * - A panel (card, list, bottom bar) is white with a 1px pale border
 *   (`panelBorder`); rows inside it are split by an even paler full-width
 *   line (`rowSeparator`).
 * - A panel laid on the page casts no shadow.
 * - While pressed, a control changes only its fill (`primaryPressed` for the
 *   primary button) — never its position or its opacity.
 * - `primary` is kept for the main action (the primary button); headers and
 *   tabs are ink, so the screen's main action is the one coloured control on
 *   it. It is blue in light and a warm white in dark (why: `darkColors` in
 *   `@blindfold-chess/ui`).
 * - What shows an amount (a chart's marks, the fill of every progress bar,
 *   a timer's ring) is `chart1`, blue in both schemes.
 * - Text the player taps (a text action, an inline link, an outline or
 *   ghost button's label) is `linkPrimary`, blue in both schemes (a softer
 *   blue in dark), so it still reads as tappable where the dark `primary`
 *   is white.
 *
 * What makes the look is the rule, not a palette: the brand colors stay the
 * ones shared with the web app, so the two apps do not drift apart in hue.
 *
 * Why here and not in `@blindfold-chess/ui`: the shared palette also feeds
 * the web app's CSS custom properties through `generateThemeCSS()`, so adding
 * these keys there would put values the web never uses into the web's source
 * of truth for its look. Merging them on the app side keeps every existing
 * `useTheme().colors.*` call working unchanged. Overwriting
 * `lightColors.background` with white instead was rejected — see `page`.
 *
 * The dark values are used when the player's appearance setting
 * (`theme/appearance.ts`) is "dark", or "system" on a device in dark mode.
 */
export const surfaceColors = {
  light: {
    page: "#ffffff",
    panelBorder: "#dddddd",
    rowSeparator: "#ececec",
    primaryPressed: "#2c7ac4",
    linkPressed: "#2c7ac4",
    control: "#ffffff",
    controlPressed: lightColors.muted,
    controlBorder: "#dddddd",
    snackbar: "#1c3550",
    snackbarForeground: "#ffffff",
    snackbarAction: "#8ec5f5",
    snackbarPressed: "#2d4966",
    like: "#e11d48",
    likeTint: "#fff1f2",
    spotlightScrim: "rgba(0,0,0,0.45)",
    sheetBackdrop: "rgba(0,0,0,0.45)",
    spotlightRing: lightColors.primary,
  },
  dark: {
    page: "#161512",
    panelBorder: "#3a3835",
    rowSeparator: "#2f2d2a",
    primaryPressed: "#c9c5bf",
    linkPressed: "#6fb0eb",
    control: darkColors.secondary,
    controlPressed: "#423f3b",
    controlBorder: "#4f4c4a",
    snackbar: "#e8e6e3",
    snackbarForeground: "#161512",
    snackbarAction: "#1f6fb8",
    snackbarPressed: "#d6d4d1",
    like: "#fb7185",
    likeTint: "#2a1418",
    spotlightScrim: "rgba(0,0,0,0.6)",
    sheetBackdrop: "rgba(0,0,0,0.6)",
    spotlightRing: darkColors.ring,
  },
} as const satisfies Record<"light" | "dark", SurfaceColors>;

/** The surface tokens of one color scheme. */
export type SurfaceColors = {
  /**
   * The page: what `Screen`, the stack header and content, and the
   * full-screen loading view are painted with.
   *
   * Not `colors.background`: that grey stays as the recessed fill laid on a
   * panel (board input keys, preview wells, file/rank buttons — over ten
   * places). Turning `background` white would melt all of those into the
   * page, so the page got its own token instead.
   */
  page: string;
  /**
   * The 1px border around a panel (card, list, the top edge of a bottom bar).
   *
   * Paler than `colors.border` (`#cccccc`), which stays the border of form
   * controls (text fields, choice chips, board keys): on a white page, a
   * panel bordered as dark as an input reads as one big input. A full 1px is
   * used rather than a hairline, which vanishes on white on some devices.
   */
  panelBorder: string;
  /**
   * The 1px line between rows inside a panel, spanning the panel's full
   * width. One step paler than `panelBorder` so the rows read as parts of
   * one panel rather than as separate panels.
   */
  rowSeparator: string;
  /**
   * The primary button's fill while it is pressed: one step darker than
   * `primary` (1.39:1 in light, 1.31:1 in dark), the label still above 10:1
   * on the dark one.
   */
  primaryPressed: string;
  /**
   * `linkPrimary` text while it is pressed: one step darker than the link,
   * so still blue in dark, where `primaryPressed` turned into a warm grey
   * along with `primary`.
   */
  linkPressed: string;
  /**
   * The fill of a button that is not the primary one (`Button`'s
   * secondary, outline and destructive variants): a surface raised above
   * the panel it sits on.
   *
   * In light that is white, as the panel is, and the border alone draws the
   * button. In dark a 1px border on a near-black panel is too faint to carry
   * that on its own, so the button takes the dark palette's neutral fill,
   * one step lighter than the panel, the way the web's secondary button
   * takes `bg-secondary`. Without it, a button in the bottom bar was only
   * its outline and read as part of the bar.
   */
  control: string;
  /**
   * `control` while pressed. In dark it must be lighter still: `muted`,
   * which light uses, is the same colour as the dark `control`.
   */
  controlPressed: string;
  /**
   * The border of `control`. In light it is `panelBorder`; in dark it is
   * the web secondary button's border (the foreground at 20% over the
   * fill), so the two apps draw the button alike.
   */
  controlBorder: string;
  /**
   * The snackbar's fill: the inverse of the page in lightness, so the one
   * message that floats over the content stands apart from every panel on
   * it without a shadow (the flat look has none).
   *
   * On the light page it is a navy of the primary blue's hue rather than
   * Material's neutral `#323232`: a colorless near-black was the only such
   * surface in the app and read as foreign to it. It is not the primary
   * blue itself, for two reasons: white 14px text on `#3893E8` has a
   * contrast of about 3.2:1, and a blue bar along the bottom reads as a
   * primary button.
   */
  snackbar: string;
  /** The snackbar's message. */
  snackbarForeground: string;
  /**
   * The snackbar's action. The primary blue is too dark on the inverse
   * fill, so the action takes a lighter blue of the same hue.
   */
  snackbarAction: string;
  /** The fill behind the snackbar's action while it is pressed. */
  snackbarPressed: string;
  /**
   * The heart, its label and the like button's border: the web's rose
   * (`rose-600` / `rose-400`), so a like reads the same on both. Not
   * `primary`: that is kept for the main action, and a like is not one.
   */
  like: string;
  /** The like button's fill once liked, and while pressed. */
  likeTint: string;
  /**
   * The help spotlight's scrim: the shade laid over the screen behind an
   * open help sheet, with a hole cut where the part the page describes is.
   *
   * It sits under the OS's own sheet backdrop, so outside the hole the
   * screen is shaded twice and inside it only by the OS. A token rather than
   * a literal because a page is never painted with a hex, and dark needs a
   * deeper shade to read as dimmed on its dark page.
   */
  spotlightScrim: string;
  /**
   * The outline drawn around the spotlight's hole. The OS backdrop still
   * dims the hole a little, so the outline is what marks it as the thing
   * being pointed at.
   *
   * The brand blue (`ring`) rather than white: the outline is drawn under
   * the OS backdrop too, so it is dimmed exactly as much as the page inside
   * the hole. On the white light page a white outline therefore came out the
   * same grey as the page around the part and could not be seen at all; the
   * blue keeps its contrast with the page after both are dimmed alike. Not
   * `primary`, which is a warm white in dark.
   */
  spotlightRing: string;
  /**
   * The shade behind a `BottomSheet` in the web build
   * (`components/BottomSheet.web.tsx`). On iOS and Android the OS draws the
   * sheet's backdrop and this is not used; react-native-web has no native
   * sheet, so the fallback draws its own and needs a colour for it.
   */
  sheetBackdrop: string;
};

/**
 * The type of `useTheme().colors`: the shared palette plus the surface
 * tokens. A subtype of `ThemeColors`, so it passes as-is to any function
 * that takes `ThemeColors`.
 */
export type AppColors = ThemeColors & SurfaceColors;
