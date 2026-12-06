import { afterEach, describe, expect, it, vi } from 'vitest';

import { EXPO_MAX_MESSAGES_PER_REQUEST, type PushMessage, sendExpoPush } from './expo';

vi.mock('@sentry/nextjs');

function message(index: number): PushMessage {
  return { to: `ExponentPushToken[device-${index}]`, title: 't', body: 'b' };
}

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

describe('sendExpoPush', () => {
  const originalToken = process.env.EXPO_ACCESS_TOKEN;
  afterEach(() => {
    if (originalToken === undefined) delete process.env.EXPO_ACCESS_TOKEN;
    else process.env.EXPO_ACCESS_TOKEN = originalToken;
  });

  it('counts accepted messages and collects tokens Expo no longer knows', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      answer(200, {
        data: [
          { status: 'ok', id: 'a' },
          { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } },
          { status: 'error', message: 'too big', details: { error: 'MessageTooBig' } },
        ],
      })
    );

    const report = await sendExpoPush([message(0), message(1), message(2)], fetchImpl);

    expect(report).toEqual({
      sent: 1,
      failed: 2,
      unregisteredTokens: ['ExponentPushToken[device-1]'],
    });
  });

  it(`splits the messages into requests of ${EXPO_MAX_MESSAGES_PER_REQUEST}`, async () => {
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const sent = JSON.parse(String(init?.body)) as unknown[];
      return answer(200, { data: sent.map(() => ({ status: 'ok', id: 'x' })) });
    });

    const report = await sendExpoPush(
      Array.from({ length: EXPO_MAX_MESSAGES_PER_REQUEST + 1 }, (_, i) => message(i)),
      fetchImpl as typeof fetch
    );

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(report.sent).toBe(EXPO_MAX_MESSAGES_PER_REQUEST + 1);
  });

  it('sends the access token when one is configured', async () => {
    process.env.EXPO_ACCESS_TOKEN = 'expo-secret';
    const fetchImpl = vi.fn().mockResolvedValue(answer(200, { data: [{ status: 'ok', id: 'a' }] }));

    await sendExpoPush([message(0)], fetchImpl);

    const headers = fetchImpl.mock.calls[0][1].headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer expo-secret');
  });

  it('counts a failed request as failed messages and carries on with the next', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(answer(401, { errors: [{ code: 'UNAUTHORIZED' }] }))
      .mockResolvedValueOnce(answer(200, { data: [{ status: 'ok', id: 'b' }] }));

    const report = await sendExpoPush(
      Array.from({ length: EXPO_MAX_MESSAGES_PER_REQUEST + 1 }, (_, i) => message(i)),
      fetchImpl
    );

    expect(report).toEqual({
      sent: 1,
      failed: EXPO_MAX_MESSAGES_PER_REQUEST,
      unregisteredTokens: [],
    });
    errorSpy.mockRestore();
  });
});
