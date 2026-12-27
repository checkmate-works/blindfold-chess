import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toggleFollow } from '../_actions/toggleFollow';
import { FollowButton } from './FollowButton';

vi.mock('@/i18n/use-safe-translations');

vi.mock('../_actions/toggleFollow', () => ({ toggleFollow: vi.fn() }));

const { showToast } = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock('@/app/[locale]/_contexts/ToastContext', () => ({ useToast: () => ({ showToast }) }));

vi.mock('@/app/[locale]/_components/AuthPromptModal', () => ({
  AuthPromptModal: () => <div role="dialog" />,
}));

function renderButton({ isAuthenticated = true } = {}) {
  render(
    <FollowButton
      targetUsername="alice"
      locale="en"
      initialFollowing={false}
      isAuthenticated={isAuthenticated}
    />
  );
}

beforeEach(() => {
  vi.mocked(toggleFollow).mockReset();
  showToast.mockReset();
});

describe('FollowButton', () => {
  it('says nothing more when the follow went through', async () => {
    vi.mocked(toggleFollow).mockResolvedValue({ following: true });
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'follow' }));

    await waitFor(() => expect(screen.getByRole('button')).toBeEnabled());
    expect(toggleFollow).toHaveBeenCalledWith('alice', 'en');
    expect(showToast).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('says so and goes back to "follow" when the server refuses', async () => {
    vi.mocked(toggleFollow).mockResolvedValue({ error: 'rateLimited' });
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'follow' }));

    await waitFor(() => expect(showToast).toHaveBeenCalledWith('followError', 'error'));
    expect(await screen.findByRole('button', { name: 'follow' })).toBeEnabled();
  });

  it('says so instead of failing the page when the request never got through', async () => {
    vi.mocked(toggleFollow).mockRejectedValue(new Error('Failed to fetch'));
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: 'follow' }));

    await waitFor(() => expect(showToast).toHaveBeenCalledWith('followError', 'error'));
    expect(await screen.findByRole('button', { name: 'follow' })).toBeEnabled();
  });

  it.each(['signInRequired', 'profileRequired'])(
    'asks the viewer to sign in or finish registering when the server answers %s',
    async (error) => {
      vi.mocked(toggleFollow).mockResolvedValue({ error });
      renderButton();

      fireEvent.click(screen.getByRole('button', { name: 'follow' }));

      expect(await screen.findByRole('dialog')).toBeInTheDocument();
      expect(showToast).not.toHaveBeenCalled();
    }
  );

  it('asks a signed-out viewer to sign in without calling the server', () => {
    renderButton({ isAuthenticated: false });

    fireEvent.click(screen.getByRole('button', { name: 'follow' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(toggleFollow).not.toHaveBeenCalled();
  });
});
