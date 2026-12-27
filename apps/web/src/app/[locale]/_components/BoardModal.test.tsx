import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BoardModal } from './BoardModal';

const renderDialog = (sheetOnMobile?: boolean) => {
  render(
    <BoardModal title="1. e4 e5" onClose={vi.fn()} sheetOnMobile={sheetOnMobile}>
      <div>board</div>
    </BoardModal>
  );
  return document.querySelector('[role="dialog"]') as HTMLDivElement;
};

describe('BoardModal', () => {
  it('is centered at every width by default', () => {
    const dialog = renderDialog();
    expect(dialog.parentElement).toHaveClass('items-center');
    expect(dialog).not.toHaveClass('rounded-t-2xl');
  });

  it('with sheetOnMobile, rests on the bottom edge below sm and is centered from sm up', () => {
    const dialog = renderDialog(true);
    expect(dialog.parentElement).toHaveClass('items-end', 'sm:items-center');
    expect(dialog.parentElement).not.toHaveClass('items-center');
    expect(dialog).toHaveClass('rounded-t-2xl', 'sm:rounded-md');
  });
});
