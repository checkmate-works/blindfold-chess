'use client';

import { ReasonConfirmButton } from '@/app/admin/_components/ReasonConfirmButton';
import { adminErrorMessageFor } from '@/app/admin/_lib/action-errors';

import { banUser } from '../_actions/banUser';

export function BanButton({ userId }: { userId: string }) {
  return (
    <ReasonConfirmButton
      reasonId={`ban-reason-${userId}`}
      labels={{
        button: 'Ban',
        title: 'Ban User',
        reasonLabel: 'Reason for ban',
        reasonPlaceholder: 'Enter reason for banning this user...',
        cancel: 'Cancel',
        confirm: 'Confirm Ban',
        confirming: 'Banning...',
        reasonRequired: adminErrorMessageFor('reasonRequired'),
      }}
      action={(reason) => banUser(userId, reason)}
    >
      <p className="text-sm text-muted-foreground mb-4">
        The user loses access immediately. Any active subscription is canceled at once, without a
        refund for the remaining period.
      </p>
    </ReasonConfirmButton>
  );
}
