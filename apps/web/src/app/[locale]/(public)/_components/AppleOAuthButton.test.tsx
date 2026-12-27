import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AppleOAuthButton } from './AppleOAuthButton';

const mockSignInWithOAuth = vi.fn().mockResolvedValue({ error: null });

vi.mock('@/i18n/use-safe-translations');

vi.mock('@/app/[locale]/_contexts/ToastContext', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      signInWithOAuth: mockSignInWithOAuth,
    },
  }),
}));

describe('AppleOAuthButton', () => {
  it('shows the Apple label and the loading label once pressed', () => {
    render(<AppleOAuthButton namespace="signUp" />);

    const button = screen.getByRole('button');
    expect(screen.getByText('appleOAuth')).toBeInTheDocument();
    fireEvent.click(button);

    expect(button).toBeDisabled();
    expect(screen.getByText('appleOAuthLoading')).toBeInTheDocument();
  });

  it('starts the Apple OAuth redirect asking for the email only, keeping `next`', () => {
    render(<AppleOAuthButton namespace="signIn" next="/en/practice" />);

    fireEvent.click(screen.getByRole('button'));

    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: 'apple',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=%2Fen%2Fpractice&provider=apple`,
        scopes: 'email',
      },
    });
  });
});
