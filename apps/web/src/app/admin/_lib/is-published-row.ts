/**
 * Whether an article or an announcement is out in public, from the two
 * columns that decide it: a draft can keep the date of an earlier
 * publication, and a published row without a date is not shown to anyone.
 *
 * TODO: a `publishedAt` in the future means "scheduled", not yet published.
 * That check is not implemented, so any date counts as published for now.
 */
export function isPublishedRow(row: {
  status: string | null;
  publishedAt: Date | string | null;
}): boolean {
  return row.status === 'published' && row.publishedAt !== null;
}
