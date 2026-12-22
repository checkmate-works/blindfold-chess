'use client';

import { type ReactNode, useRef } from 'react';

import { Textarea } from '@/app/_components';
import { useConfirmModalAction } from '@/app/admin/_hooks/useConfirmModalAction';

import type { ActionResult } from '@/lib/action-types';
import { MODERATION_REASON_MAX_LENGTH } from '@/lib/moderation/validate-reason';

import { ConfirmationModal } from '@/app/[locale]/_components/ConfirmationModal';

/**
 * An admin button for an action that needs a written reason: click, read the
 * modal, type the reason, confirm. Red by default, because nearly every such
 * action is destructive; `tone="primary"` is for one that is not, so that it
 * cannot be taken for the destructive button it stands beside.
 *
 * Banning a user, deleting a topic post, and removing a challenge result each
 * carried the same ~45 lines — the reason ref, the empty-reason check, the
 * red trigger, the danger `ConfirmationModal`, and the reason `Textarea`.
 * What actually differed was only the wording and the explanation shown above
 * the reason field, so those are the props (`labels`, `children`) and every
 * caller is a thin wrapper that supplies them plus its Server Action.
 *
 * An empty or whitespace-only reason is caught here and shown as
 * `labels.reasonRequired` without calling `action`, so the round trip is
 * never spent on a request the server would reject anyway; the actions still
 * check the reason themselves. `action` receives the reason already trimmed.
 *
 * The textarea is uncontrolled (read through a ref on confirm) because nothing
 * renders from its value while the admin types.
 */
export function ReasonConfirmButton({
  reasonId,
  labels,
  action,
  tone = 'danger',
  children,
}: {
  /** The reason textarea's `id`, also its label's `htmlFor`. Must be unique on the page. */
  reasonId: string;
  labels: {
    button: string;
    title: string;
    reasonLabel: string;
    reasonPlaceholder: string;
    cancel: string;
    confirm: string;
    /** Confirm-button text while the action runs. Without it the button keeps `confirm`. */
    confirming?: string;
    /** Shown when the admin confirms without a reason. */
    reasonRequired: string;
  };
  /** Runs the action with the trimmed, non-empty reason. */
  action: (reason: string) => Promise<ActionResult>;
  /** The colour of the button and of the modal's confirm button. */
  tone?: 'danger' | 'primary';
  /** Explanation rendered in the modal above the reason label. */
  children?: ReactNode;
}) {
  const { isOpen, open, cancel, isPending, error, setError, run } = useConfirmModalAction();
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  async function handleConfirm() {
    const reason = reasonRef.current?.value.trim();
    if (!reason) {
      setError(labels.reasonRequired);
      return;
    }

    await run(() => action(reason));
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        className={`px-3 py-1 text-xs font-medium rounded hover:opacity-80 transition-opacity ${
          tone === 'danger'
            ? 'bg-destructive text-destructive-foreground'
            : 'bg-primary text-primary-foreground'
        }`}
      >
        {labels.button}
      </button>

      <ConfirmationModal
        isOpen={isOpen}
        title={labels.title}
        confirmText={isPending && labels.confirming ? labels.confirming : labels.confirm}
        cancelText={labels.cancel}
        confirmVariant={tone}
        isLoading={isPending}
        error={error}
        onConfirm={handleConfirm}
        onCancel={cancel}
      >
        {children}
        <label htmlFor={reasonId} className="block text-sm font-medium mb-2">
          {labels.reasonLabel}
        </label>
        <Textarea
          id={reasonId}
          ref={reasonRef}
          inputSize="sm"
          rows={3}
          maxLength={MODERATION_REASON_MAX_LENGTH}
          placeholder={labels.reasonPlaceholder}
        />
      </ConfirmationModal>
    </>
  );
}
