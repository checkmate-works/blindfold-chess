import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PositionDraftConflictDialog } from './PositionDraftConflictDialog';

function conflict() {
  return {
    serverUpdatedAt: '2026-12-01T10:00:00.000Z',
    keepMine: vi.fn(async () => {}),
    useServer: vi.fn(),
  };
}

describe('PositionDraftConflictDialog', () => {
  it('stays open on Escape and a backdrop click, because autosave waits for a choice', () => {
    const c = conflict();
    render(<PositionDraftConflictDialog conflict={c} />);

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('dialog').parentElement!);

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(c.keepMine).not.toHaveBeenCalled();
    expect(c.useServer).not.toHaveBeenCalled();
  });

  it('hands each choice to the sync hook', () => {
    const c = conflict();
    render(<PositionDraftConflictDialog conflict={c} />);

    const [useServerButton, keepMineButton] = screen.getAllByRole('button');
    fireEvent.click(useServerButton!);
    fireEvent.click(keepMineButton!);

    expect(c.useServer).toHaveBeenCalledTimes(1);
    expect(c.keepMine).toHaveBeenCalledTimes(1);
  });

  it('renders nothing without a conflict', () => {
    render(<PositionDraftConflictDialog conflict={null} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
