import { beforeEach, describe, expect, it, vi } from 'vitest';

import { beginChallengeAttempt } from '@/lib/challenge/attempts';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';

import { POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/challenge/attempts', () => ({ beginChallengeAttempt: vi.fn() }));
// The rate-limit module imports `@/lib/db`, which builds a database client
// on import.
vi.mock('@/lib/db', () => ({ db: {} }));

const ATTEMPT_ID = '00000000-0000-4000-8000-000000000001';

function request(body: unknown, platform?: string): Request {
  return new Request('https://example.test/api/mobile/v1/challenges', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer token',
      'Content-Type': 'application/json',
      ...(platform === undefined ? {} : { 'X-App-Platform': platform }),
    },
    body: JSON.stringify(body),
  });
}

describe('POST /api/mobile/v1/challenges', () => {
  beforeEach(() => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: true,
      user: { id: 'user-1' } as never,
    });
    vi.mocked(beginChallengeAttempt).mockResolvedValue({
      ok: true,
      attemptId: ATTEMPT_ID,
      first: { sequence: 0, question: 'e4' },
    });
  });

  it.each([
    ['ios', 'ios'],
    ['android', 'android'],
    // The react-native-web preview of the app, which is not the web app.
    ['web', 'app_unknown'],
    ['macos', 'app_unknown'],
  ])('starts the attempt with header %s as platform %s', async (header, platform) => {
    const response = await POST(request({ menuType: 'square_colors', settings: {} }, header));

    expect(response.status).toBe(200);
    expect(beginChallengeAttempt).toHaveBeenCalledWith({
      userId: 'user-1',
      menuType: 'square_colors',
      rawSettings: {},
      platform,
    });
  });

  it('starts the attempt as app_unknown when an older app sends no platform header', async () => {
    const response = await POST(request({ menuType: 'square_colors', settings: {} }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      attemptId: ATTEMPT_ID,
      first: { sequence: 0, question: 'e4' },
    });
    expect(beginChallengeAttempt).toHaveBeenCalledWith({
      userId: 'user-1',
      menuType: 'square_colors',
      rawSettings: {},
      platform: 'app_unknown',
    });
  });

  it('answers 422 with the reason the start was refused', async () => {
    vi.mocked(beginChallengeAttempt).mockResolvedValue({ ok: false, error: 'invalid_settings' });

    const response = await POST(request({ menuType: 'square_colors', settings: { a: 1 } }, 'ios'));

    expect(response.status).toBe(422);
  });
});
