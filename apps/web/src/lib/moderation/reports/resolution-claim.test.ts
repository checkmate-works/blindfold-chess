import { beforeEach, expect, it, vi } from 'vitest';

import { withReportResolutionClaim } from './resolution-claim';

let held = false;
const release = vi.fn(async () => {
  held = false;
});
vi.mock('@/lib/db', async () => {
  const { actualDbSchema } = await import('@/lib/db/__test-support__/schema-actual');
  return {
    ...(await actualDbSchema()),
    db: {
      insert: () => ({
        values: () => ({
          onConflictDoNothing: () => ({
            returning: async () => {
              if (held) return [];
              held = true;
              return [{ token: 'claim' }];
            },
          }),
        }),
      }),
      delete: () => ({ where: release }),
    },
  };
});
beforeEach(() => {
  held = false;
  vi.clearAllMocks();
});
it('keeps the target claimed for the whole operation and releases it afterwards', async () => {
  let finish!: () => void;
  const barrier = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const started = Promise.withResolvers<void>();
  const first = withReportResolutionClaim('topic_post:id', async () => {
    started.resolve();
    await barrier;
    return 'done';
  });
  await started.promise;
  const secondWork = vi.fn();
  expect(await withReportResolutionClaim('topic_post:id', secondWork)).toEqual({
    error: 'reportResolutionBusy',
  });
  expect(secondWork).not.toHaveBeenCalled();
  finish();
  expect(await first).toBe('done');
  expect(release).toHaveBeenCalledTimes(1);
});
it('releases the claim when the operation throws', async () => {
  await expect(
    withReportResolutionClaim('key', async () => {
      throw new Error('failed');
    })
  ).rejects.toThrow('failed');
  expect(held).toBe(false);
});
