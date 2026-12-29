import type { ReactNode } from 'react';

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { FlaggedContentKind } from '@/lib/moderation/flagged-content/kinds';

import { FlaggedItemActions } from './FlaggedItemActions';

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  resetProfile: vi.fn(),
  deletePost: vi.fn(),
  deleteGame: vi.fn(),
  deleteGameComment: vi.fn(),
  deleteChunk: vi.fn(),
  removeChunkEditRequest: vi.fn(),
  deleteProblem: vi.fn(),
  removeProblemRevision: vi.fn(),
  removePositionEditRequest: vi.fn(),
  removeArticle: vi.fn(),
  allow: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('@/app/admin/reports/_actions/removeChunkEditRequestAdmin', () => ({
  removeChunkEditRequestAdmin: mocks.removeChunkEditRequest,
}));
vi.mock('@/app/admin/reports/_actions/removePositionEditRequestAdmin', () => ({
  removePositionEditRequestAdmin: mocks.removePositionEditRequest,
}));
vi.mock('@/app/admin/reports/_actions/removeProblemRevisionAdmin', () => ({
  removeProblemRevisionAdmin: mocks.removeProblemRevision,
}));
vi.mock('@/app/admin/reports/_actions/resetProfileContentAdmin', () => ({
  resetProfileContentAdmin: mocks.resetProfile,
}));
vi.mock('@/app/admin/users/_actions/deletePostAdmin', () => ({
  deletePostAdmin: mocks.deletePost,
}));
vi.mock('@/app/admin/reports/_actions/deleteGameAdmin', () => ({
  deleteGameAdmin: mocks.deleteGame,
}));
vi.mock('@/app/admin/reports/_actions/deleteGameCommentAdmin', () => ({
  deleteGameCommentAdmin: mocks.deleteGameComment,
}));
vi.mock('@/app/admin/positions/_actions/deleteProblem', () => ({
  deleteProblem: mocks.deleteProblem,
}));
vi.mock('@/app/admin/chunks/_actions/deleteChunk', () => ({ deleteChunk: mocks.deleteChunk }));
vi.mock('@/app/admin/member-articles/_actions/removeMemberArticle', () => ({
  removeMemberArticle: mocks.removeArticle,
}));
vi.mock('../_actions/allowFlaggedContent', () => ({ allowFlaggedContent: mocks.allow }));
// The shared `__mocks__` stub drops `children` and `error`; the reason field
// and the message of a failed action are in them.
vi.mock('@/app/[locale]/_components/ConfirmationModal', () => ({
  ConfirmationModal: ({
    isOpen,
    error,
    children,
    onConfirm,
  }: {
    isOpen: boolean;
    error?: string | null;
    children?: ReactNode;
    onConfirm: () => void;
  }) =>
    isOpen ? (
      <div role="dialog">
        {children}
        {error && <p role="alert">{error}</p>}
        <button type="button" onClick={onConfirm}>
          confirm
        </button>
      </div>
    ) : null,
}));

const ID = '00000000-0000-4000-8000-0000000000c1';

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset().mockResolvedValue({ success: true });
});
afterEach(cleanup);

function decide(kind: FlaggedContentKind, button: string) {
  render(<FlaggedItemActions kind={kind} id={ID} version="v1" />);
  fireEvent.click(screen.getByRole('button', { name: button }));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'because' } });
  fireEvent.click(screen.getByRole('button', { name: 'confirm' }));
}

describe('FlaggedItemActions', () => {
  it.each([
    ['avatar', 'Reset profile', mocks.resetProfile],
    ['bio', 'Reset profile', mocks.resetProfile],
    ['post', 'Remove', mocks.deletePost],
    ['game', 'Remove', mocks.deleteGame],
    ['game_comment', 'Remove', mocks.deleteGameComment],
    ['chunk', 'Remove', mocks.deleteChunk],
    ['chunk_edit_request', 'Remove', mocks.removeChunkEditRequest],
    ['problem', 'Remove', mocks.deleteProblem],
    ['problem_revision', 'Remove', mocks.removeProblemRevision],
    ['position_edit_request', 'Remove', mocks.removePositionEditRequest],
    ['article', 'Take down', mocks.removeArticle],
  ] as const)('takes a flagged %s down with "%s" and refreshes', async (kind, button, action) => {
    decide(kind, button);

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce());
    expect(action).toHaveBeenCalledExactlyOnceWith(ID, 'because');
    expect(mocks.allow).not.toHaveBeenCalled();
  });

  it('allows the version that is on screen and refreshes', async () => {
    decide('post', 'Allow');

    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce());
    expect(mocks.allow).toHaveBeenCalledExactlyOnceWith({
      kind: 'post',
      id: ID,
      version: 'v1',
      reason: 'because',
    });
    expect(mocks.deletePost).not.toHaveBeenCalled();
  });

  it('colours only the button that takes the content down red', () => {
    render(<FlaggedItemActions kind="post" id={ID} version="v1" />);

    expect(screen.getByRole('button', { name: 'Remove' })).toHaveClass('bg-destructive');
    expect(screen.getByRole('button', { name: 'Allow' })).not.toHaveClass('bg-destructive');
  });

  it('says that removing an edit of a problem leaves the problem as it is', () => {
    render(<FlaggedItemActions kind="problem_revision" id={ID} version={ID} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

    expect(screen.getByRole('dialog')).toHaveTextContent('The problem itself does not change');
  });

  it('says so, without refreshing, when the content changed since it was listed', async () => {
    mocks.allow.mockResolvedValue({ error: 'flaggedContentChanged' });
    decide('post', 'Allow');

    expect((await screen.findByRole('alert')).textContent).toBe(
      'The content changed or was already handled. Reload the page.'
    );
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
