import type { ReactNode } from 'react';

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ReasonConfirmButton } from './ReasonConfirmButton';

// The shared `__mocks__` stub drops `children` and `error`, and this suite
// needs both: the reason textarea lives in the children and the
// empty-reason message arrives through `error`.
vi.mock('@/app/[locale]/_components/ConfirmationModal', () => ({
  ConfirmationModal: ({
    isOpen,
    title,
    confirmText,
    cancelText,
    confirmVariant,
    error,
    children,
    onConfirm,
    onCancel,
  }: {
    isOpen: boolean;
    title: string;
    confirmText: string;
    cancelText: string;
    confirmVariant?: string;
    error?: string | null;
    children?: ReactNode;
    onConfirm: () => void;
    onCancel: () => void;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={title}>
        {children}
        {error && <p role="alert">{error}</p>}
        <button type="button" data-variant={confirmVariant} onClick={onConfirm}>
          {confirmText}
        </button>
        <button type="button" onClick={onCancel}>
          {cancelText}
        </button>
      </div>
    ) : null,
}));

afterEach(cleanup);

const labels = {
  button: 'Remove',
  title: 'Remove thing',
  reasonLabel: 'Reason',
  reasonPlaceholder: 'Why?',
  cancel: 'Cancel',
  confirm: 'Confirm removal',
  reasonRequired: 'A reason is required.',
};

function renderButton(action = vi.fn().mockResolvedValue({ success: true })) {
  render(
    <ReasonConfirmButton reasonId="reason-1" labels={labels} action={action}>
      <p>What removal does</p>
    </ReasonConfirmButton>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
  return action;
}

describe('ReasonConfirmButton', () => {
  it('opens the modal with the explanation above a labelled reason field', () => {
    renderButton();

    const dialog = screen.getByRole('dialog', { name: 'Remove thing' });
    expect(dialog).toHaveTextContent('What removal does');
    expect(screen.getByLabelText('Reason')).toHaveAttribute('id', 'reason-1');
  });

  it('shows the reason-required message and does not call the action for a blank reason', async () => {
    const action = renderButton();

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm removal' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('A reason is required.');
    expect(action).not.toHaveBeenCalled();
  });

  it('calls the action with the trimmed reason', async () => {
    const action = renderButton();

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: '  spam  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm removal' }));

    await waitFor(() => expect(action).toHaveBeenCalledWith('spam'));
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('is red unless told otherwise, on the page and in the modal', () => {
    renderButton();

    expect(screen.getByRole('button', { name: 'Remove' })).toHaveClass('bg-destructive');
    expect(screen.getByRole('button', { name: 'Confirm removal' })).toHaveAttribute(
      'data-variant',
      'danger'
    );
  });

  it('drops the red in both places for the primary tone', () => {
    render(
      <ReasonConfirmButton reasonId="reason-1" labels={labels} action={vi.fn()} tone="primary" />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(screen.getByRole('button', { name: 'Remove' })).not.toHaveClass('bg-destructive');
    expect(screen.getByRole('button', { name: 'Confirm removal' })).toHaveAttribute(
      'data-variant',
      'primary'
    );
  });
});
