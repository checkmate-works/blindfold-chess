/**
 * Path of one line of a repertoire, without the locale. `ply` opens the line
 * on that move, through the `?move=` parameter the line page reads; without
 * it the page opens on its own default.
 */
export function buildLineHref(repertoireId: string, lineNo: number, ply?: number): string {
  const path = `/repertoires/${repertoireId}/lines/${lineNo}`;
  return ply === undefined ? path : `${path}?move=${ply}`;
}
