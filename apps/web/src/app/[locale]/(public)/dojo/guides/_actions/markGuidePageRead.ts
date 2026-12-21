'use server';

import { markGuidePageRead as record } from '@/lib/dojo/guide-reading';
import type { MarkGuidePageReadResult } from '@/lib/dojo/guide-reading';

/**
 * Records a page of a rank guide as read by the signed-in viewer, for the
 * dojo's learn stage. Called from `GuidePageReadMarker`, because the guide
 * routes are static and cannot read the viewer themselves.
 */
export async function markGuidePageRead(
  rank: string,
  page: number
): Promise<MarkGuidePageReadResult> {
  return record(rank, page);
}
