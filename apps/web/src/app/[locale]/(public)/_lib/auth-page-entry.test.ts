import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
}));

vi.mock('@/lib/auth', () => ({ getOptionalUser: vi.fn() }));

const { getOptionalUser } = await import('@/lib/auth');
const { resolveAuthPageEntry } = await import('./auth-page-entry');

function entry(query: Record<string, string | string[] | undefined>) {
  return resolveAuthPageEntry({
    params: Promise.resolve({ locale: 'es' }),
    searchParams: Promise.resolve(query),
  });
}

describe('resolveAuthPageEntry', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://localhost:54321');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    vi.mocked(getOptionalUser).mockResolvedValue(null);
  });

  it('passes a single valid next and error through', async () => {
    await expect(entry({ next: '/es/report?type=user', error: 'oauth' })).resolves.toEqual({
      locale: 'es',
      error: 'oauth',
      next: '/es/report?type=user',
    });
  });

  it('renders without a return path when next is repeated in the URL', async () => {
    // The shape seen in production: a rewritten `?next=` whose inner `&`
    // was decoded, so the outer query carries `next` twice.
    await expect(
      entry({
        next: ['/es/report?id=8918d205-2c6d-4f6b-8316-f0ae38f29158', '%2Fes%2Fu%2Fsomeone'],
        type: 'user',
      })
    ).resolves.toEqual({ locale: 'es', error: undefined, next: null });
  });

  it('ignores a repeated error code', async () => {
    await expect(entry({ error: ['a', 'b'] })).resolves.toMatchObject({ error: undefined });
  });

  it('sends a signed-in visitor to the account page when next is repeated', async () => {
    vi.mocked(getOptionalUser).mockResolvedValue({ id: 'u' } as never);
    await expect(entry({ next: ['/es/a', '/es/b'] })).rejects.toThrow(
      'NEXT_REDIRECT:/es/mypage?toast=already_logged_in'
    );
  });
});
