/**
 * How the position is shown while it is being memorised, as on the web's
 * problem page: `board` draws the board, `text` lists the pieces by square
 * ("White Pieces: Kh4 g2 h3") so the position is learnt from notation alone.
 */
export type DisplayMode = "board" | "text";

export const DISPLAY_MODE_OPTIONS: readonly DisplayMode[] = ["board", "text"];

export const DEFAULT_DISPLAY_MODE: DisplayMode = "board";

/**
 * Reads a `display` route param or a stored value. Anything but `text` is
 * the board, so a link without the param, or a value from a newer or older
 * build, still opens on the board.
 */
export function parseDisplayMode(value: unknown): DisplayMode {
  return value === "text" ? "text" : "board";
}
