'use server';

import { and, eq, inArray } from 'drizzle-orm';

import { contentReports, db } from '@/lib/db';
import { logModerationAction } from '@/lib/moderation/audit';
import { withReportResolutionClaim } from '@/lib/moderation/reports/resolution-claim';
import { isReportTargetType } from '@/lib/moderation/reports/types';
import { validateModerationReason } from '@/lib/moderation/validate-reason';
import { getClientIp } from '@/lib/security/client-ip';
import { handleAdminActionError } from '@/lib/server-action-error';
import { isValidUUID } from '@/lib/validations/uuid';

import type { AdminActionResult } from '../../_lib/action-errors';
import { requireAdmin } from '../../_lib/auth';

/** Erase reviewed evidence while retaining the report outcome and an audit of the erasure. */
export async function redactReportEvidence(input: {
  targetType: string;
  targetId: string;
  reportIds: string[];
  reason: string;
}): Promise<
  AdminActionResult<
    | 'unauthorized'
    | 'invalidReportTarget'
    | 'reasonRequired'
    | 'reasonTooLong'
    | 'reportResolutionBusy'
    | 'failedToRedactEvidence'
  >
> {
  const auth = await requireAdmin();
  if ('error' in auth) return auth;
  const reason = validateModerationReason(input.reason);
  if ('error' in reason) return reason;
  const { targetType, targetId, reportIds } = input;
  if (
    !isReportTargetType(targetType) ||
    !isValidUUID(targetId) ||
    !Array.isArray(reportIds) ||
    reportIds.length === 0 ||
    !reportIds.every((id) => typeof id === 'string' && isValidUUID(id))
  )
    return { error: 'invalidReportTarget' };
  const ipAddress = await getClientIp();
  try {
    return await withReportResolutionClaim(`${targetType}:${targetId.toLowerCase()}`, async () => {
      await db.transaction(async (tx) => {
        const rows = await tx
          .update(contentReports)
          .set({
            details: null,
            contentSnapshot: {
              title: null,
              body: null,
              attachments: [],
              context: { evidenceRedactedAt: new Date().toISOString() },
            },
          })
          .where(
            and(
              eq(contentReports.targetType, targetType),
              eq(contentReports.targetId, targetId),
              inArray(contentReports.id, reportIds)
            )
          )
          .returning({ id: contentReports.id });
        if (rows.length)
          await logModerationAction(tx, {
            actorId: auth.userId,
            action: 'redact_report',
            targetType,
            targetId,
            reason: reason.trimmed,
            ipAddress,
            metadata: { reportIds: rows.map((row) => row.id) },
          });
      });
      return { success: true } as const;
    });
  } catch (error) {
    return handleAdminActionError(error, '[redactReportEvidence]', 'failedToRedactEvidence');
  }
}
