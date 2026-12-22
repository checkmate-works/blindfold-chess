import { type ReactElement, type ReactNode, isValidElement } from 'react';

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getOptionalUser as mockGetOptionalUser } from '@/lib/__mocks__/auth';

/**
 * The gate of the whole protected area (mypage): a guest goes to sign-in, a
 * banned member to the banned page, and only then are the children rendered.
 *
 * The proxy turns a guest away from `/mypage` first, by a list of paths; this
 * gate is what still holds when that list stops covering a protected route.
 */

vi.mock('@/lib/auth');
vi.mock('next/navigation');
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-pathname': '/en/mypage/challenges' }),
}));
vi.mock('@/lib/moderation/ban', () => ({ isUserBanned: vi.fn() }));
vi.mock('@/lib/current-return-target', () => ({ getCurrentReturnTarget: vi.fn() }));
// Neither is rendered below; stubbed so the test does not load every skeleton
// and the message catalogues.
vi.mock('./_lib/resolveLoadingFallback', () => ({ resolveLoadingFallback: () => null }));
vi.mock('@/app/_layouts/scoped-intl-layout', () => ({
  ScopedIntlProvider: ({ children }: { children: ReactNode }) => children,
}));

const { redirect } = await import('next/navigation');
const { isUserBanned } = await import('@/lib/moderation/ban');
const { getCurrentReturnTarget } = await import('@/lib/current-return-target');
const { default: ProtectedLayout } = await import('./layout');

type GateElement = ReactElement<Record<string, unknown>, (props: unknown) => Promise<ReactNode>>;

/** The `<ProtectedGate>` element inside the tree the layout returns. */
function findGate(node: unknown): GateElement | null {
  if (!isValidElement<{ children?: unknown }>(node)) return null;
  if (typeof node.type === 'function' && node.type.name === 'ProtectedGate') {
    return node as GateElement;
  }
  return findGate(node.props.children);
}

/**
 * What the gate renders for the current visitor. The layout only places the
 * gate under a Suspense boundary; React would call it during the render, so
 * the test calls it the same way.
 */
async function renderGate(): Promise<ReactNode> {
  const params = Promise.resolve({ locale: 'en' });
  const layout = await ProtectedLayout({ children: <p>member only</p>, params });
  const gate = findGate(layout);
  if (!gate) throw new Error('the layout no longer renders ProtectedGate');
  return gate.type(gate.props);
}

beforeEach(() => {
  mockGetOptionalUser.mockReset().mockResolvedValue({ id: 'u1' });
  vi.mocked(isUserBanned).mockResolvedValue(false);
  vi.mocked(getCurrentReturnTarget).mockResolvedValue('/en/mypage/challenges');
});

afterEach(() => {
  cleanup();
});

describe('ProtectedLayout', () => {
  it('sends a guest to sign-in, remembering the page, and renders nothing', async () => {
    mockGetOptionalUser.mockResolvedValue(null);

    await expect(renderGate()).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith(
      '/en/sign-in?toast=sign_in_required&next=%2Fen%2Fmypage%2Fchallenges'
    );
    expect(isUserBanned).not.toHaveBeenCalled();
  });

  it('sends a banned member to the banned page and renders nothing', async () => {
    vi.mocked(isUserBanned).mockResolvedValue(true);

    await expect(renderGate()).rejects.toThrow('NEXT_REDIRECT');
    expect(isUserBanned).toHaveBeenCalledWith('u1');
    expect(redirect).toHaveBeenCalledWith('/en/banned');
  });

  it('renders the page for a signed-in member in good standing', async () => {
    render(await renderGate());

    expect(screen.getByText('member only')).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
  });
});
