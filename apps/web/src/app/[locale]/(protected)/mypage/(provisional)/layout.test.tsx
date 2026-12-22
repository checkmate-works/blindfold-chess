import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getAuthenticatedUser as mockGetAuthenticatedUser } from '@/lib/__mocks__/auth';
import { whereThenLimit } from '@/lib/db/__test-support__/query-chain';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

/**
 * The registration step for a member who has signed in but has no profile row
 * yet. A member who already has one is sent on to mypage.
 */

const mockSelectFromWhere = vi.fn();

vi.mock('@/lib/auth');
vi.mock('next/navigation');
vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({
      from: () => ({
        where: whereThenLimit(mockSelectFromWhere),
      }),
    }),
  },
}));

const { redirect } = await import('next/navigation');
const { default: ProvisionalLayout } = await import('./layout');

function renderLayout() {
  return ProvisionalLayout({
    children: <p>choose a username</p>,
    params: Promise.resolve({ locale: 'ja' }),
  });
}

beforeEach(() => {
  mockGetAuthenticatedUser.mockReset().mockResolvedValue({ id: 'u1' });
  mockSelectFromWhere.mockReset().mockReturnValue([]);
});

afterEach(() => {
  cleanup();
});

describe('ProvisionalLayout', () => {
  it('renders nothing for a guest and reads no profile', async () => {
    // What `getAuthenticatedUser` does for a guest: it redirects, which throws.
    mockGetAuthenticatedUser.mockRejectedValue(new Error('NEXT_REDIRECT'));

    await expect(renderLayout()).rejects.toThrow('NEXT_REDIRECT');
    expect(mockSelectFromWhere).not.toHaveBeenCalled();
  });

  it('sends a member who already has a profile on to mypage', async () => {
    mockSelectFromWhere.mockReturnValue([{ username: 'alice' }]);

    await expect(renderLayout()).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/ja/mypage');
  });

  it('renders the registration step for a member without a profile', async () => {
    render(await renderLayout());

    expect(screen.getByText('choose a username')).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
  });
});
