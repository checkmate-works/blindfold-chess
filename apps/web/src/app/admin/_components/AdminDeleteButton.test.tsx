import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AdminDeleteButton } from './AdminDeleteButton';

const labels = {
  deleteButton: 'Delete',
  modalTitle: 'Delete this item?',
  modalMessage: 'This cannot be undone.',
  cancel: 'Cancel',
  confirm: 'Confirm delete',
  deleting: 'Deleting...',
};

describe('AdminDeleteButton', () => {
  it('explains a refused delete in words instead of showing the error code', async () => {
    const deleteAction = vi.fn(async () => ({ error: 'unauthorized' }));
    render(<AdminDeleteButton id="a1" title="Item" deleteAction={deleteAction} labels={labels} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));

    expect(await screen.findByText('You are not authorized to do this.')).toBeInTheDocument();
    expect(screen.queryByText('unauthorized')).not.toBeInTheDocument();
    expect(deleteAction).toHaveBeenCalledWith('a1');
  });
});
