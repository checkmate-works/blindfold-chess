import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  readStreakSettings,
  writeStreakDisplay,
  writeStreakReminder,
} from '@/lib/streak/preferences';

import { GET, POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/streak/preferences', () => ({
  readStreakSettings: vi.fn(),
  writeStreakDisplay: vi.fn(),
  writeStreakReminder: vi.fn(),
}));

const URL = 'https://example.test/api/mobile/v1/streak/settings';

function post(body: unknown): Request {
  return new Request(URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('/api/mobile/v1/streak/settings', () => {
  beforeEach(() => {
    vi.mocked(authorizeMobileRequest).mockResolvedValue({
      ok: true,
      user: { id: 'user-1' } as never,
    });
    vi.mocked(readStreakSettings).mockResolvedValue({
      displayEnabled: true,
      reminderEnabled: true,
      reminderTime: '20:00',
      timeZone: 'Asia/Tokyo',
    });
    vi.mocked(writeStreakReminder).mockResolvedValue({ ok: true });
  });

  it('GET answers the settings without the stored time zone', async () => {
    const response = await GET(new Request(URL, { headers: { Authorization: 'Bearer token' } }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      displayEnabled: true,
      reminderEnabled: true,
      reminderTime: '20:00',
    });
  });

  it('POST changes the display switch alone', async () => {
    const response = await POST(post({ displayEnabled: false }));

    expect(response.status).toBe(200);
    expect(writeStreakDisplay).toHaveBeenCalledWith('user-1', false);
    expect(writeStreakReminder).not.toHaveBeenCalled();
  });

  it('POST turns the reminder on with the time and zone the app sent', async () => {
    await POST(post({ reminder: { enabled: true, time: '07:30', timeZone: 'Asia/Tokyo' } }));

    expect(writeStreakReminder).toHaveBeenCalledWith('user-1', {
      enabled: true,
      time: '07:30',
      timeZone: 'Asia/Tokyo',
    });
  });

  it('POST refuses a bad reminder before writing the display switch', async () => {
    vi.mocked(writeStreakReminder).mockResolvedValue({ ok: false, error: 'invalid_time' });

    const response = await POST(
      post({ displayEnabled: false, reminder: { enabled: true, time: '07:20', timeZone: 'UTC' } })
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_time' });
    expect(writeStreakDisplay).not.toHaveBeenCalled();
  });

  it.each([
    {},
    { displayEnabled: 'no' },
    { reminder: { enabled: 'yes' } },
    { reminder: null },
    'x',
  ])('POST refuses %j as invalid_input', async (body) => {
    const response = await POST(post(body));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_input' });
    expect(writeStreakDisplay).not.toHaveBeenCalled();
    expect(writeStreakReminder).not.toHaveBeenCalled();
  });
});
