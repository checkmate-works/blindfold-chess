import { beforeEach, describe, expect, it, vi } from 'vitest';

import { POST } from './route';

vi.mock('server-only', () => ({}));

const authorizeMobileRequest = vi.fn();
vi.mock('@/lib/mobile-api/auth', () => ({
  authorizeMobileRequest: (...args: unknown[]) => authorizeMobileRequest(...args),
}));
vi.mock('@/lib/security/rate-limit', () => ({ RATE_LIMITS: { savePracticeResult: {} } }));

const isMobileMemoryPosition = vi.fn();
vi.mock('@/lib/mobile-api/memory-positions', () => ({
  isMobileMemoryPosition: (...args: unknown[]) => isMobileMemoryPosition(...args),
}));

const savePositionMemoryResultForUser = vi.fn();
vi.mock('@/lib/positions/position-memory-result', () => ({
  savePositionMemoryResultForUser: (...args: unknown[]) => savePositionMemoryResultForUser(...args),
}));

const ID = '11111111-1111-4111-8111-111111111111';
const request = (body: unknown) =>
  new Request('http://localhost/api/mobile/v1/position-memory/results', {
    method: 'POST',
    headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/mobile/v1/position-memory/results', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    isMobileMemoryPosition.mockReset().mockResolvedValue(true);
    savePositionMemoryResultForUser.mockReset().mockResolvedValue({ expEventId: 'e1' });
  });

  it('records the counts for a featured position', async () => {
    const response = await POST(request({ positionId: ID, correctCount: 12, mistakes: 2 }));

    expect(response.status).toBe(200);
    expect(isMobileMemoryPosition).toHaveBeenCalledWith(ID);
    expect(savePositionMemoryResultForUser).toHaveBeenCalledWith('u1', {
      correctCount: 12,
      mistakes: 2,
    });
  });

  it('records nothing for a position the app does not offer', async () => {
    isMobileMemoryPosition.mockResolvedValue(false);
    const response = await POST(request({ positionId: ID, correctCount: 12, mistakes: 0 }));

    expect(response.status).toBe(404);
    expect(savePositionMemoryResultForUser).not.toHaveBeenCalled();
  });

  it('records nothing without a position id', async () => {
    isMobileMemoryPosition.mockResolvedValue(false);
    const response = await POST(request({ correctCount: 12, mistakes: 0 }));

    expect(response.status).toBe(404);
    expect(isMobileMemoryPosition).toHaveBeenCalledWith('');
    expect(savePositionMemoryResultForUser).not.toHaveBeenCalled();
  });

  it('passes an auth failure through', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: new Response(null, { status: 401 }),
    });

    expect((await POST(request({ positionId: ID }))).status).toBe(401);
    expect(savePositionMemoryResultForUser).not.toHaveBeenCalled();
  });
});
