import type { PuzzleSolutionMove } from "@blindfold-chess/features/puzzle";

/**
 * One answer line of a puzzle as the edit history writes it: each move in
 * SAN, its author's note in brackets right after it, one space between moves
 * ("Qh7+ (the only check) Kf8 Qh8#"). An empty line is an empty string.
 *
 * It says what the web's history page says. Only the arrangement differs: the
 * web joins all lines into one text with commas and "|", which wraps badly on
 * a phone, so here each line is a text of its own and the screen numbers
 * them when there are several. A move whose note is withheld arrives with a
 * `null` note and so stands alone; the screen says once, under the lines,
 * that the notes are not shown.
 */
export function formatSolutionLine(line: PuzzleSolutionMove[]): string {
  return line
    .map(({ san, note }) => (note ? `${san} (${note})` : san))
    .join(" ");
}
