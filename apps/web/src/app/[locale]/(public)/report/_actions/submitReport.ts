'use server';

import { assertSupportedLocale } from '@/i18n/assertSupportedLocale';

import type { ActionResult } from '@/lib/action-types';
import { authenticateCheckBanAndRequireProfile } from '@/lib/auth';
import { submitContentReport } from '@/lib/moderation/reports/submit';

import type { ReportFormInput } from '../_lib/report-form-input';

/**
 * Files a report from the report page's form.
 *
 * Signed in, not banned and registered (a profile) are checked here; the rest
 * — request rate, input, the target as this member can see it, own content,
 * duplicates and the daily quota — is the shared core's, the same one the
 * mobile API route calls. Auth errors (`signInRequired`, `banned`,
 * `profileRequired`) pass through unchanged; the form shows any code it does
 * not know as the generic error.
 */
export async function submitReport(
  locale: string,
  input: ReportFormInput
): Promise<ActionResult<{ alreadyReported: boolean }>> {
  assertSupportedLocale(locale);

  const guard = await authenticateCheckBanAndRequireProfile();
  if ('error' in guard) return { error: guard.error };

  return submitContentReport({
    reporterId: guard.user.id,
    targetType: input?.targetType,
    targetId: input?.targetId,
    reason: input?.reason,
    details: input?.details,
  });
}
