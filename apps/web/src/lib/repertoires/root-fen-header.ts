/**
 * A line's PGN with the position its repertoire starts from in a `[FEN]`
 * header, which the PGN parser and the line form's board replay the moves
 * from. Unchanged for a repertoire that starts from the initial position,
 * and for a PGN that already carries a header: a stored line of a
 * non-standard root does (`generatePgn`), and that text prefills the editor.
 */
export function withRootFenHeader(pgn: string, startingFen: string | null | undefined): string {
  if (!startingFen || /\[FEN\b/i.test(pgn)) return pgn;
  return `[FEN "${startingFen}"]\n[SetUp "1"]\n\n${pgn}`;
}
