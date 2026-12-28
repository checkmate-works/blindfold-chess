import { eq, inArray, or } from 'drizzle-orm';
import 'server-only';

import { db, glossaryTerms, positionThemes } from '@/lib/db';

/**
 * The slugs of the glossary terms whose pages list a problem, or will once a
 * write is done: the terms linked to `positionId` now, plus `themeIds`, the
 * ones about to be linked.
 *
 * Every write that adds, changes or removes a problem reads this BEFORE it
 * writes and hands the result to `expireGlossaryTermPositions` afterwards.
 * Before, because replacing the tags drops the links that name the pages the
 * problem is leaving, and because a failed read here must fail the write
 * rather than report an error for one that already went through.
 */
export async function listTermSlugsOfPosition({
  positionId,
  themeIds = [],
}: {
  positionId?: string;
  themeIds?: readonly string[];
}): Promise<string[]> {
  if (!positionId && themeIds.length === 0) return [];

  const linkedNow = positionId
    ? inArray(
        glossaryTerms.id,
        db
          .select({ termId: positionThemes.termId })
          .from(positionThemes)
          .where(eq(positionThemes.positionId, positionId))
      )
    : undefined;
  const aboutToBeLinked =
    themeIds.length > 0 ? inArray(glossaryTerms.id, [...themeIds]) : undefined;

  const rows = await db
    .select({ slug: glossaryTerms.slug })
    .from(glossaryTerms)
    .where(or(linkedNow, aboutToBeLinked));
  return rows.map((row) => row.slug);
}
