import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getAuthenticatedUser as mockGetAuthenticatedUser } from '@/lib/__mocks__/auth';

/**
 * The mypage pages that need a finished registration: a member without a
 * profile row (no username yet) is sent to finish it instead.
 */

vi.mock('@/lib/auth');
vi.mock('next/navigation');
vi.mock('@/lib/users/viewer-profile', () => ({ getViewerProfile: vi.fn() }));

const { redirect } = await import('next/navigation');
const { getViewerProfile } = await import('@/lib/users/viewer-profile');
const { default: ConfirmedLayout } = await import('./layout');

function renderLayout() {
  return ConfirmedLayout({
    children: <p>member only</p>,
    params: Promise.resolve({ locale: 'ja' }),
  });
}

beforeEach(() => {
  mockGetAuthenticatedUser.mockReset().mockResolvedValue({ id: 'u1' });
  vi.mocked(getViewerProfile).mockResolvedValue({ username: 'alice' } as never);
});

afterEach(() => {
  cleanup();
});

describe('ConfirmedLayout', () => {
  it('renders nothing for a guest and reads no profile', async () => {
    // What `getAuthenticatedUser` does for a guest: it redirects, which throws.
    mockGetAuthenticatedUser.mockRejectedValue(new Error('NEXT_REDIRECT'));

    await expect(renderLayout()).rejects.toThrow('NEXT_REDIRECT');
    expect(getViewerProfile).not.toHaveBeenCalled();
  });

  it('sends a member without a profile to choose a username', async () => {
    vi.mocked(getViewerProfile).mockResolvedValue(null as never);

    await expect(renderLayout()).rejects.toThrow('NEXT_REDIRECT');
    expect(getViewerProfile).toHaveBeenCalledWith('u1');
    expect(redirect).toHaveBeenCalledWith('/ja/mypage/setup-username');
  });

  it('renders the page for a member with a profile', async () => {
    render(await renderLayout());

    expect(screen.getByText('member only')).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
  });
});
