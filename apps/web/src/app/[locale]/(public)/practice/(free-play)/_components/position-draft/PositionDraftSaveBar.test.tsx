import { type ReactNode, createElement } from 'react';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PositionDraftSync } from '../../_hooks/use-position-draft-sync';
import { PositionDraftSaveBar } from './PositionDraftSaveBar';

const mockShowToast = vi.fn();

vi.mock('@/i18n/use-safe-translations');
vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) =>
    createElement('a', { href }, children),
}));
vi.mock('@/app/[locale]/_contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));
vi.mock('@/app/[locale]/_components/ConfirmationModal');

function makeSync(overrides: Partial<PositionDraftSync> = {}): PositionDraftSync {
  return {
    link: null,
    status: 'idle',
    errorCode: null,
    isDirty: false,
    save: vi.fn().mockResolvedValue(true),
    flush: vi.fn().mockResolvedValue(true),
    remove: vi.fn().mockResolvedValue(true),
    conflict: null,
    pendingNew: null,
    ...overrides,
  };
}

describe('PositionDraftSaveBar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('confirms a successful "Save draft" with a toast', async () => {
    const sync = makeSync();
    render(<PositionDraftSaveBar sync={sync} canSave listHref="/mypage/drafts" />);

    fireEvent.click(screen.getByRole('button', { name: 'saveDraft' }));

    await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('statusSaved', 'success'));
  });

  it('shows no toast when the server did not take the content', async () => {
    const save = vi.fn().mockResolvedValue(false);
    render(<PositionDraftSaveBar sync={makeSync({ save })} canSave listHref="/mypage/drafts" />);

    fireEvent.click(screen.getByRole('button', { name: 'saveDraft' }));

    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it('does not write "saved" into the status line once a save went through', () => {
    render(
      <PositionDraftSaveBar
        sync={makeSync({ status: 'saved', link: { draftId: 'd1', revision: 2 } })}
        canSave
        listHref="/mypage/drafts"
      />
    );

    expect(screen.queryByText('statusSaved')).not.toBeInTheDocument();
  });

  it('keeps errors in the status line', () => {
    render(
      <PositionDraftSaveBar
        sync={makeSync({ status: 'error', errorCode: 'rateLimited' })}
        canSave
        listHref="/mypage/drafts"
      />
    );

    expect(screen.getByText('errors.rateLimited')).toBeInTheDocument();
  });
});
