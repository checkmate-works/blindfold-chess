import { headers } from 'next/headers';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';

const mockInsertValues = vi.fn();

vi.mock('next/headers', () => ({ headers: vi.fn() }));
vi.mock('@/lib/sentry/capture-error');

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    insert: () => ({
      values: mockInsertValues,
    }),
  },
}));

// Import after mocks are set up
const { logActivityEvent, recordActivityEvent } = await import('./activity-log');

beforeEach(() => {
  vi.mocked(captureError).mockReset();
  mockInsertValues.mockReset().mockResolvedValue(undefined);
  vi.mocked(headers).mockResolvedValue(new Headers() as never);
});

describe('recordActivityEvent', () => {
  it('inserts every field, adding the platform to the metadata', async () => {
    const metadata = { topicKey: 'e4', nested: { deep: { value: 42 } }, tags: ['chess'] };
    await recordActivityEvent({
      userId: 'user-123',
      action: 'create_post',
      targetType: 'topic_post',
      targetId: 'post-456',
      metadata,
    });

    expect(mockInsertValues).toHaveBeenCalledWith({
      userId: 'user-123',
      action: 'create_post',
      targetType: 'topic_post',
      targetId: 'post-456',
      metadata: { ...metadata, platform: 'web' },
    });
  });

  it('defaults the target to null', async () => {
    await recordActivityEvent({ userId: 'user-123', action: 'login' });

    expect(mockInsertValues).toHaveBeenCalledWith({
      userId: 'user-123',
      action: 'login',
      targetType: null,
      targetId: null,
      metadata: { platform: 'web' },
    });
  });

  it('records the app that sent the request', async () => {
    vi.mocked(headers).mockResolvedValue(new Headers({ 'X-App-Platform': 'android' }) as never);
    await recordActivityEvent({ userId: 'user-123', action: 'follow' });

    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: { platform: 'android' } })
    );
  });

  it('still records the event, without a platform, outside a request', async () => {
    vi.mocked(headers).mockRejectedValue(new Error('outside a request scope'));
    await recordActivityEvent({ userId: 'user-123', action: 'login' });

    expect(mockInsertValues).toHaveBeenCalledWith(expect.objectContaining({ metadata: {} }));
  });

  it('resolves and reports the failure when the insert fails', async () => {
    const dbError = new Error('DB connection lost');
    mockInsertValues.mockRejectedValue(dbError);

    await expect(
      recordActivityEvent({ userId: 'user-123', action: 'login' })
    ).resolves.toBeUndefined();
    expect(captureError).toHaveBeenCalledWith(dbError, '[logActivityEvent] failed to record login');
  });
});

describe('logActivityEvent', () => {
  it('returns at once and records every call', async () => {
    expect(logActivityEvent({ userId: 'u1', action: 'a1' })).toBeUndefined();
    logActivityEvent({ userId: 'u2', action: 'a2' });

    await vi.waitFor(() => expect(mockInsertValues).toHaveBeenCalledTimes(2));
  });

  it('reports a failed insert instead of throwing', async () => {
    mockInsertValues.mockRejectedValue(new Error('DB connection lost'));
    expect(() => logActivityEvent({ userId: 'u1', action: 'login' })).not.toThrow();

    await vi.waitFor(() => expect(captureError).toHaveBeenCalled());
  });
});
