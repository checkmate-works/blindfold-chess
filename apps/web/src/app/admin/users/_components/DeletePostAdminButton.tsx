'use client';

import { ReasonConfirmButton } from '@/app/admin/_components/ReasonConfirmButton';

import { deletePostAdmin } from '../_actions/deletePostAdmin';

/**
 * Deletes a topic post after the admin gives a reason.
 *
 * `labels.deleteModalDeleting` is accepted but not shown: the confirm button
 * has always kept `deleteModalConfirm` while the deletion runs.
 */
export function DeletePostAdminButton({
  postId,
  labels,
}: {
  postId: string;
  labels: {
    deleteButton: string;
    deleteModalTitle: string;
    deleteModalReasonLabel: string;
    deleteModalReasonPlaceholder: string;
    deleteModalCancel: string;
    deleteModalConfirm: string;
    deleteModalDeleting: string;
    deleteModalReasonRequired: string;
  };
}) {
  return (
    <ReasonConfirmButton
      reasonId={`delete-reason-${postId}`}
      labels={{
        button: labels.deleteButton,
        title: labels.deleteModalTitle,
        reasonLabel: labels.deleteModalReasonLabel,
        reasonPlaceholder: labels.deleteModalReasonPlaceholder,
        cancel: labels.deleteModalCancel,
        confirm: labels.deleteModalConfirm,
        reasonRequired: labels.deleteModalReasonRequired,
      }}
      action={(reason) => deletePostAdmin(postId, reason)}
    />
  );
}
