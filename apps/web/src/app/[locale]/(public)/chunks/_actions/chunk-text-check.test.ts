import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createChunk } from './createChunk';
import { updateChunk } from './updateChunk';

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
  createChunkEntry: vi.fn(),
  updateChunkEntry: vi.fn(),
  checkChunkTextNow: vi.fn(),
}));
vi.mock('@/lib/chunks/user-chunk-mutations', () => ({
  createChunkEntry: mocks.createChunkEntry,
  updateChunkEntry: mocks.updateChunkEntry,
}));
vi.mock('@/lib/content/check-unchecked-chunk-texts', () => ({
  checkChunkTextNow: mocks.checkChunkTextNow,
}));

beforeEach(() => {
  afterCallbacks.length = 0;
  for (const mock of Object.values(mocks)) mock.mockReset();
});

async function runAfterResponseWork(): Promise<void> {
  for (const callback of afterCallbacks.splice(0)) await callback();
}

const INPUT = {
  representativeFen: '8/8/8/8/8/8/8/8 w - - 0 1',
  title: 'Greek gift',
  slug: 'greek-gift',
  description: 'Bxh7+',
};

describe('the text check after a chunk is written', () => {
  it('judges a created chunk after the response, not before it', async () => {
    mocks.createChunkEntry.mockResolvedValue({ success: true, id: 'chunk-1', slug: 'greek-gift' });

    expect(await createChunk(INPUT)).toEqual({ success: true, id: 'chunk-1', slug: 'greek-gift' });
    expect(mocks.checkChunkTextNow).not.toHaveBeenCalled();

    await runAfterResponseWork();
    expect(mocks.checkChunkTextNow).toHaveBeenCalledExactlyOnceWith('chunk-1');
  });

  it('judges an updated chunk after the response', async () => {
    mocks.updateChunkEntry.mockResolvedValue({ success: true });

    expect(await updateChunk('chunk-1', INPUT)).toEqual({ success: true });
    expect(mocks.checkChunkTextNow).not.toHaveBeenCalled();

    await runAfterResponseWork();
    expect(mocks.checkChunkTextNow).toHaveBeenCalledExactlyOnceWith('chunk-1');
  });

  it('schedules nothing when the write was refused', async () => {
    mocks.createChunkEntry.mockResolvedValue({ error: 'slugTaken' });
    mocks.updateChunkEntry.mockResolvedValue({ error: 'cannotEditPublished' });

    expect(await createChunk(INPUT)).toEqual({ error: 'slugTaken' });
    expect(await updateChunk('chunk-1', INPUT)).toEqual({ error: 'cannotEditPublished' });
    expect(await createChunk({ ...INPUT, feedbackTopics: ['nope' as never] })).toEqual({
      error: 'invalidFeedbackTopic',
    });

    expect(afterCallbacks).toHaveLength(0);
  });
});
