'use server';

import type { ActionResult } from '@/lib/action-types';
import { authenticateAndGuard } from '@/lib/auth';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { updateRepertoireLine } from '@/lib/repertoires/mutations';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

/**
 * Owner-only: save a line's edited title + moves.
 *
 * No `revalidatePath`: `EditLineForm` `router.push`es back to the line page.
 */
export async function updateLine(input: {
  repertoireId: string;
  lineNo: number;
  name: string | null;
  chapterId: string | null;
  pgn: string;
}): Promise<ActionResult> {
  const guard = await authenticateAndGuard(RATE_LIMITS.updateRepertoireLine);
  if ('error' in guard) return { error: guard.error };
  // A course's lines are shown to other members, so editing one needs the current terms.
  const termsError = await requireCurrentTermsAcceptance(guard.user.id);
  if (termsError) return termsError;
  const result = await updateRepertoireLine({
    repertoireId: input.repertoireId,
    lineNo: input.lineNo,
    viewerId: guard.user.id,
    name: input.name,
    chapterId: input.chapterId,
    pgn: input.pgn,
  });
  if (!result.ok) return { error: result.error };
  return { success: true };
}
