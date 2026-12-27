import type { ReactNode } from 'react';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toggleFollow } from '@/app/[locale]/(public)/u/[username]/_actions/toggleFollow';

import { FollowingList } from './FollowingList';

vi.mock('@/i18n/use-safe-translations');

vi.mock('@/app/[locale]/(public)/u/[username]/_actions/toggleFollow', () => ({
  toggleFollow: vi.fn(),
}));

const { showToast } = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock('@/app/[locale]/_contexts/ToastContext', () => ({ useToast: () => ({ showToast }) }));

vi.mock('@/app/[locale]/_components/UserCard', () => ({
  UserCard: ({ username, actions }: { username: string; actions: ReactNode }) => (
    <div>
      {username}
      {actions}
    </div>
  ),
}));

vi.mock('@/app/[locale]/_components/ConfirmationModal', () => ({
  ConfirmationModal: ({ isOpen, onConfirm }: { isOpen: boolean; onConfirm: () => void }) =>
    isOpen ? <button onClick={onConfirm}>confirm</button> : null,
}));

function unfollowAlice() {
  render(
    <FollowingList
      locale="en"
      initialList={[
        {
          id: 'user-1',
          username: 'alice',
          displayName: 'Alice',
          avatarUrl: null,
        },
      ]}
    />
  );
  fireEvent.click(screen.getByRole('button', { name: 'unfollow' }));
  fireEvent.click(screen.getByRole('button', { name: 'confirm' }));
}

beforeEach(() => {
  vi.mocked(toggleFollow).mockReset();
  showToast.mockReset();
});

describe('FollowingList', () => {
  it('says nothing more when the unfollow went through', async () => {
    vi.mocked(toggleFollow).mockResolvedValue({ following: false });
    unfollowAlice();

    await waitFor(() => expect(toggleFollow).toHaveBeenCalledWith('alice', 'en'));
    expect(showToast).not.toHaveBeenCalled();
  });

  it('puts the member back in the list and says so when the server refuses', async () => {
    vi.mocked(toggleFollow).mockResolvedValue({ error: 'rateLimited' });
    unfollowAlice();

    await waitFor(() => expect(showToast).toHaveBeenCalledWith('unfollowError', 'error'));
    expect(await screen.findByText('alice')).toBeInTheDocument();
  });

  it('says so instead of failing the page when the request never got through', async () => {
    vi.mocked(toggleFollow).mockRejectedValue(new Error('Failed to fetch'));
    unfollowAlice();

    await waitFor(() => expect(showToast).toHaveBeenCalledWith('unfollowError', 'error'));
    expect(await screen.findByText('alice')).toBeInTheDocument();
  });
});
