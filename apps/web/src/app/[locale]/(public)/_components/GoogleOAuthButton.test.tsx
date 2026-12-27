import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { GoogleOAuthButton } from './GoogleOAuthButton';

const mockSignInWithOAuth = vi.fn().mockResolvedValue({ error: null });

vi.mock('@/i18n/use-safe-translations');

const mockShowToast = vi.fn();
vi.mock('@/app/[locale]/_contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      signInWithOAuth: mockSignInWithOAuth,
    },
  }),
}));

describe('GoogleOAuthButton', () => {
  it('should render the button with OAuth text', () => {
    render(<GoogleOAuthButton namespace="signIn" />);

    expect(screen.getByRole('button')).toBeInTheDocument();
    expect(screen.getByText('googleOAuth')).toBeInTheDocument();
  });

  it('should not be disabled initially', () => {
    render(<GoogleOAuthButton namespace="signIn" />);

    expect(screen.getByRole('button')).not.toBeDisabled();
  });

  it('should show loading text and become disabled when clicked', async () => {
    render(<GoogleOAuthButton namespace="signUp" />);

    const button = screen.getByRole('button');
    fireEvent.click(button);

    expect(button).toBeDisabled();
    expect(screen.getByText('googleOAuthLoading')).toBeInTheDocument();
  });

  it('should call signInWithOAuth with google provider on click', () => {
    render(<GoogleOAuthButton namespace="signIn" />);

    fireEvent.click(screen.getByRole('button'));

    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
  });

  it('can be pressed again when Back restores the page from the back/forward cache', async () => {
    render(<GoogleOAuthButton namespace="signIn" />);
    const button = screen.getByRole('button');
    fireEvent.click(button);
    expect(button).toBeDisabled();

    fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }));

    expect(button).not.toBeDisabled();
    expect(screen.getByText('googleOAuth')).toBeInTheDocument();
  });

  it('says so and can be pressed again when the redirect cannot start', async () => {
    mockSignInWithOAuth.mockRejectedValueOnce(new Error('storage refused'));
    render(<GoogleOAuthButton namespace="signIn" />);

    fireEvent.click(screen.getByRole('button'));

    await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('authError', 'error'));
    expect(screen.getByRole('button')).not.toBeDisabled();
  });
});
