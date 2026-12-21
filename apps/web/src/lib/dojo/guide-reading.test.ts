import { beforeEach, describe, expect, it, vi } from 'vitest';

import { markGuidePageRead } from './guide-reading';

const mockUser = vi.fn<() => Promise<{ id: string } | null>>();
vi.mock('@/lib/auth', () => ({ getOptionalUser: () => mockUser() }));

const mockRateLimit = vi.fn();
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { dojoStep: { action: 'dojo_step', maxAttempts: 120, windowMs: 3_600_000 } },
  checkRateLimit: (...args: unknown[]) => mockRateLimit(...args),
}));

const mockRecord = vi.fn();
vi.mock('./step-completions', () => ({
  recordGuideSteps: (...args: unknown[]) => mockRecord(...args),
}));

vi.mock('./journey-input', () => ({ GUIDE_PAGE_COUNTS: { '5kyu': 4, mukyu: 2 } }));

beforeEach(() => {
  vi.clearAllMocks();
  mockUser.mockResolvedValue({ id: 'user-1' });
  mockRateLimit.mockResolvedValue({ success: true });
  mockRecord.mockResolvedValue({ completed: [], rejected: [] });
});

describe('markGuidePageRead', () => {
  it("records the page as the signed-in viewer's guide step key", async () => {
    expect(await markGuidePageRead('5kyu', 3)).toEqual({ status: 'recorded' });
    expect(mockRecord).toHaveBeenCalledWith('user-1', ['guide:5kyu:3']);
  });

  it('records the last page of a guide', async () => {
    expect(await markGuidePageRead('mukyu', 2)).toEqual({ status: 'recorded' });
    expect(mockRecord).toHaveBeenCalledWith('user-1', ['guide:mukyu:2']);
  });

  it('keeps nothing for a signed-out visitor', async () => {
    mockUser.mockResolvedValue(null);

    expect(await markGuidePageRead('5kyu', 1)).toEqual({ status: 'signedOut' });
    expect(mockRateLimit).not.toHaveBeenCalled();
    expect(mockRecord).not.toHaveBeenCalled();
  });

  it.each([
    ['a rank that is not a rank', '9kyu', 1],
    ['a rank with no guide', '1dan', 1],
    ['page 0', '5kyu', 0],
    ['a page past the end of the guide', '5kyu', 5],
    ['a fractional page', '5kyu', 1.5],
    ['a page sent as a string', '5kyu', '2'],
    ['a rank that is not a string', 5, 1],
  ])('refuses %s without reading the viewer', async (_label, rank, page) => {
    expect(await markGuidePageRead(rank, page)).toEqual({ status: 'invalid' });
    expect(mockUser).not.toHaveBeenCalled();
    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("shares the app's rate limit and records nothing past it", async () => {
    mockRateLimit.mockResolvedValue({ error: 'rateLimited' });

    expect(await markGuidePageRead('5kyu', 1)).toEqual({ status: 'rateLimited' });
    expect(mockRateLimit).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ action: 'dojo_step' })
    );
    expect(mockRecord).not.toHaveBeenCalled();
  });
});
