import { beforeEach, describe, expect, it, vi } from 'vitest';

import { acceptEditRequest } from './acceptEditRequest';
import { submitEditRequest } from './submitEditRequest';

// `after()` needs a request scope that a unit test does not have; collect the
// callbacks and run them by hand, as the framework does once the response is sent.
const afterCallbacks: (() => Promise<void>)[] = [];
vi.mock('next/server', async (importActual) => ({
  ...(await importActual<typeof import('next/server')>()),
  after: (callback: () => Promise<void>) => {
    afterCallbacks.push(callback);
  },
}));

const mocks = vi.hoisted(() => ({
  submitEditRequestEntry: vi.fn(),
  acceptEditRequestEntry: vi.fn(),
  checkChunkEditRequestTextNow: vi.fn(),
  checkChunkTextOfEditRequestNow: vi.fn(),
}));
vi.mock('@/lib/chunk-edit-requests/mutations', () => ({
  submitEditRequestEntry: mocks.submitEditRequestEntry,
  acceptEditRequestEntry: mocks.acceptEditRequestEntry,
}));
vi.mock('@/lib/content/check-unchecked-chunk-edit-request-texts', () => ({
  checkChunkEditRequestTextNow: mocks.checkChunkEditRequestTextNow,
}));
vi.mock('@/lib/content/check-unchecked-chunk-texts', () => ({
  checkChunkTextOfEditRequestNow: mocks.checkChunkTextOfEditRequestNow,
}));

beforeEach(() => {
  afterCallbacks.length = 0;
  for (const mock of Object.values(mocks)) mock.mockReset();
});

async function runAfterResponseWork(): Promise<void> {
  for (const callback of afterCallbacks.splice(0)) await callback();
}

describe('the text check after an edit request is written', () => {
  it('judges a submitted request after the response, not before it', async () => {
    mocks.submitEditRequestEntry.mockResolvedValue({ success: true, id: 'request-1' });

    expect(await submitEditRequest({ chunkId: 'chunk-1', comment: 'Rename it' })).toEqual({
      success: true,
      id: 'request-1',
    });
    expect(mocks.checkChunkEditRequestTextNow).not.toHaveBeenCalled();

    await runAfterResponseWork();
    expect(mocks.checkChunkEditRequestTextNow).toHaveBeenCalledExactlyOnceWith('request-1');
    expect(mocks.checkChunkTextOfEditRequestNow).not.toHaveBeenCalled();
  });

  it('judges the chunk again after a request is accepted into it', async () => {
    mocks.acceptEditRequestEntry.mockResolvedValue({ success: true });

    expect(await acceptEditRequest('request-1')).toEqual({ success: true });
    expect(mocks.checkChunkTextOfEditRequestNow).not.toHaveBeenCalled();

    await runAfterResponseWork();
    expect(mocks.checkChunkTextOfEditRequestNow).toHaveBeenCalledExactlyOnceWith('request-1');
    expect(mocks.checkChunkEditRequestTextNow).not.toHaveBeenCalled();
  });

  it('schedules nothing when the write was refused', async () => {
    mocks.submitEditRequestEntry.mockResolvedValue({ error: 'noChanges' });
    mocks.acceptEditRequestEntry.mockResolvedValue({ error: 'notFound' });

    expect(await submitEditRequest({ chunkId: 'chunk-1' })).toEqual({ error: 'noChanges' });
    expect(await acceptEditRequest('request-1')).toEqual({ error: 'notFound' });

    expect(afterCallbacks).toHaveLength(0);
  });
});
