'use client';

import { useConfirmModalAction } from '@/app/admin/_hooks/useConfirmModalAction';

import { ConfirmationModal } from '@/app/[locale]/_components/ConfirmationModal';

type AdminDeleteButtonProps = {
  id: string;
  title: string;
  deleteAction: (id: string) => Promise<{ error: string } | { success: true }>;
  labels: {
    deleteButton: string;
    modalTitle: string;
    modalMessage: string;
    cancel: string;
    confirm: string;
    deleting: string;
  };
};

export function AdminDeleteButton({ id, title, deleteAction, labels }: AdminDeleteButtonProps) {
  const { isOpen, open, cancel, isPending, error, run } = useConfirmModalAction();

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="px-3 py-1 text-xs font-medium rounded bg-destructive text-destructive-foreground hover:opacity-80 transition-opacity"
      >
        {labels.deleteButton}
      </button>

      <ConfirmationModal
        isOpen={isOpen}
        title={labels.modalTitle}
        confirmText={isPending ? labels.deleting : labels.confirm}
        cancelText={labels.cancel}
        confirmVariant="danger"
        isLoading={isPending}
        error={error}
        onConfirm={() => run(() => deleteAction(id))}
        onCancel={cancel}
      >
        <p className="text-sm text-muted-foreground mb-2">
          <span className="font-medium text-foreground">{title}</span>
        </p>
        <p className="text-sm text-muted-foreground">{labels.modalMessage}</p>
      </ConfirmationModal>
    </>
  );
}
