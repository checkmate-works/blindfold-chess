'use client';

import { useRouter } from 'next/navigation';

import { ReasonConfirmButton } from '@/app/admin/_components/ReasonConfirmButton';
import { adminErrorMessageFor } from '@/app/admin/_lib/action-errors';

import { redactReportEvidence } from '../_actions/redactReportEvidence';

export function RedactEvidenceButton({
  targetType,
  targetId,
  reportIds,
}: {
  targetType: string;
  targetId: string;
  reportIds: string[];
}) {
  const router = useRouter();
  return (
    <ReasonConfirmButton
      reasonId={`redact-${targetId}`}
      labels={{
        button: 'Erase saved evidence',
        title: 'Permanently erase saved evidence',
        confirm: 'Erase evidence',
        confirming: 'Erasing...',
        cancel: 'Cancel',
        reasonLabel: 'Retention or erasure decision (do not repeat personal data)',
        reasonPlaceholder: 'Why is this evidence no longer needed?',
        reasonRequired: adminErrorMessageFor('reasonRequired'),
      }}
      action={async (reason) => {
        const result = await redactReportEvidence({ targetType, targetId, reportIds, reason });
        if ('success' in result) router.refresh();
        return result;
      }}
    >
      <p>
        Deletes the saved snapshots and reporter details shown on this page, including attachment
        references. This cannot be undone. Report outcomes, content hashes and existing moderation
        audit records remain. Live content is not deleted.
      </p>
    </ReasonConfirmButton>
  );
}
