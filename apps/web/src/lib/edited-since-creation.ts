/**
 * Whether a row was changed after it was created, judged by its two
 * timestamps alone: what the "(edited)" beside an author's date says for
 * content that keeps no edit history.
 *
 * Up to a second apart is not an edit, which leaves room for writes that are
 * part of creating the row. A save that changed nothing does count, so this
 * is not evidence that the content differs.
 */
export function isEditedSinceCreation(row: { createdAt: Date; updatedAt: Date }): boolean {
  return row.updatedAt.getTime() - row.createdAt.getTime() > 1000;
}
