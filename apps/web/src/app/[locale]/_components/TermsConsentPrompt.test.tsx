import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CURRENT_TERMS_VERSION } from '@/lib/legal/terms';

import { acceptTerms } from '../_actions/acceptTerms';
import { TermsConsentPrompt, isTermsConsentExemptPath } from './TermsConsentPrompt';

vi.mock('@/i18n/use-safe-translations');
vi.mock('@/i18n/use-safe-locale', () => ({ useSafeLocale: () => 'en' }));

let mockPathname = '/en';
vi.mock('next/navigation', () => ({ usePathname: () => mockPathname }));

vi.mock('../_actions/acceptTerms', () => ({ acceptTerms: vi.fn() }));

type AuthState = {
  user: { id: string } | null;
  isLoading: boolean;
  termsAcceptanceRequired: boolean;
  refreshUser: () => Promise<void>;
  signOut: () => Promise<void>;
};
let auth: AuthState;
vi.mock('../_contexts/AuthContext', () => ({ useAuth: () => auth }));

function renderPrompt() {
  return render(<TermsConsentPrompt />);
}

describe('TermsConsentPrompt', () => {
  beforeEach(() => {
    mockPathname = '/en';
    auth = {
      user: { id: 'u1' },
      isLoading: false,
      termsAcceptanceRequired: true,
      refreshUser: vi.fn(async () => {
        auth = { ...auth, termsAcceptanceRequired: false };
      }),
      signOut: vi.fn(async () => {}),
    };
    vi.mocked(acceptTerms).mockResolvedValue({ success: true });
  });

  it('asks a signed-in member who has not accepted the current terms', () => {
    renderPrompt();

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('termsConsent.title')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'termsConsent.termsLink' })).toHaveAttribute(
      'href',
      '/en/terms'
    );
    expect(screen.getByRole('link', { name: 'termsConsent.termsLink' })).toHaveAttribute(
      'target',
      '_blank'
    );
  });

  it.each([
    ['still loading the session', { isLoading: true }],
    ['signed out', { user: null }],
    ['already accepted', { termsAcceptanceRequired: false }],
  ])('stays hidden when %s', (_label, override) => {
    auth = { ...auth, ...override };
    renderPrompt();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('offers no close button, and Escape and the backdrop leave it open', () => {
    renderPrompt();

    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'termsConsent.signOut',
      'termsConsent.agree',
    ]);
    fireEvent.keyDown(document, { key: 'Escape' });
    const container = screen.getByRole('dialog').parentElement!;
    fireEvent.click(container);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('keeps focus inside the dialog so the page behind cannot be used', () => {
    renderPrompt();

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('records the version it shows and disappears once accepted', async () => {
    const { rerender } = renderPrompt();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'termsConsent.agree' }));
    });

    expect(acceptTerms).toHaveBeenCalledWith(CURRENT_TERMS_VERSION);
    expect(auth.refreshUser).toHaveBeenCalled();
    rerender(<TermsConsentPrompt />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks to reload when the terms changed while the page was open', async () => {
    vi.mocked(acceptTerms).mockResolvedValue({ error: 'termsVersionMismatch' });
    renderPrompt();

    fireEvent.click(screen.getByRole('button', { name: 'termsConsent.agree' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('termsConsent.outdated')
    );
    expect(auth.refreshUser).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('shows the generic error when the acceptance could not be saved', async () => {
    vi.mocked(acceptTerms).mockResolvedValue({ error: 'rateLimited' });
    renderPrompt();

    fireEvent.click(screen.getByRole('button', { name: 'termsConsent.agree' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('termsConsent.error'));
  });

  it('signs the member out when they decline', () => {
    renderPrompt();

    fireEvent.click(screen.getByRole('button', { name: 'termsConsent.signOut' }));

    expect(auth.signOut).toHaveBeenCalled();
    expect(acceptTerms).not.toHaveBeenCalled();
  });

  it.each(['/en/report', '/ja/report', '/en/u/someone/block'])(
    'does not show on the report and block confirmation pages (%s)',
    (path) => {
      mockPathname = path;
      renderPrompt();

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    }
  );
});

describe('isTermsConsentExemptPath', () => {
  it.each([
    '/en/terms',
    '/pt-BR/privacy',
    '/es/contact',
    '/es/contact/thanks',
    '/ja/mypage/delete-account',
    '/en/banned',
    '/en/report',
    '/en/u/someone/block',
  ])('exempts %s', (path) => {
    expect(isTermsConsentExemptPath(path)).toBe(true);
  });

  it.each([
    '/en',
    '/en/topics',
    '/en/terms-of-something',
    '/en/reports',
    '/en/u/someone',
    '/en/u/someone/posts',
    '/en/mypage',
  ])('prompts on %s', (path) => {
    expect(isTermsConsentExemptPath(path)).toBe(false);
  });
});
