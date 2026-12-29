import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { trackSignUp } from '@/lib/analytics/track-sign-up';
import { CURRENT_TERMS_VERSION } from '@/lib/legal/terms';

import { setUsername } from '../_actions/setUsername';
import { UsernameForm } from './UsernameForm';

vi.mock('@/i18n/use-safe-translations');

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));

vi.mock('@/lib/analytics/track-sign-up', () => ({ trackSignUp: vi.fn() }));

vi.mock('../_actions/setUsername', () => ({ setUsername: vi.fn() }));

function fillAndSubmit() {
  render(<UsernameForm locale="en" />);
  fireEvent.change(screen.getByLabelText(/usernameLabel/), {
    target: { value: 'chess_player1' },
  });
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: 'submit' }));
}

describe('UsernameForm registration tracking', () => {
  beforeEach(() => {
    mockPush.mockClear();
    vi.mocked(trackSignUp).mockClear();
  });

  it('reports one registration when the profile was created', async () => {
    vi.mocked(setUsername).mockResolvedValue({ success: true });

    fillAndSubmit();

    await waitFor(() => expect(mockPush).toHaveBeenCalled());
    expect(trackSignUp).toHaveBeenCalledOnce();
  });

  it('reports nothing when the registration was refused', async () => {
    vi.mocked(setUsername).mockResolvedValue({ error: 'username_taken' });

    fillAndSubmit();

    expect(await screen.findByText('validation.taken')).toBeInTheDocument();
    expect(trackSignUp).not.toHaveBeenCalled();
  });
});

describe('UsernameForm terms acceptance', () => {
  beforeEach(() => {
    mockPush.mockClear();
    vi.mocked(setUsername).mockResolvedValue({ success: true });
  });

  it('sends the terms version the page showed once the member ticks the agreement', async () => {
    fillAndSubmit();

    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/en/mypage/onboarding'));
    expect(setUsername).toHaveBeenCalledWith({
      username: 'chess_player1',
      displayName: undefined,
      acceptedTermsVersion: CURRENT_TERMS_VERSION,
    });
  });

  it('asks the member to reload when the terms changed while the page was open', async () => {
    vi.mocked(setUsername).mockResolvedValue({ error: 'terms_version_mismatch' });

    fillAndSubmit();

    expect(await screen.findByText('termsConsent.outdated')).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
