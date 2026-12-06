import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userActivityDays } from '@/lib/db/schema';

import { recordActivityDay } from './activity-days';

const mockKnownTimeZone = vi.fn();

vi.mock('./time-zone', () => ({
  knownTimeZone: (...args: unknown[]) => mockKnownTimeZone(...args),
}));

/** The values handed to `insert(...).values(...)`. */
function createTx() {
  const inserted: Record<string, unknown>[] = [];
  const onConflictDoNothing = vi.fn().mockResolvedValue(undefined);
  const tx = {
    insert: vi.fn((table: unknown) => {
      expect(table).toBe(userActivityDays);
      return {
        values: (values: Record<string, unknown>) => {
          inserted.push(values);
          return { onConflictDoNothing };
        },
      };
    }),

  };
  return { tx, inserted, onConflictDoNothing };
}

describe('recordActivityDay', () => {
  beforeEach(() => {
    mockKnownTimeZone.mockImplementation(async (zone: unknown) =>
      zone === 'Asia/Tokyo' || zone === 'UTC' ? zone : null
    );
  });

  it("dates the day in the request's zone when Postgres knows it", async () => {
    const { tx, inserted, onConflictDoNothing } = createTx();

    await recordActivityDay(tx as never, 'user-1', 'Asia/Tokyo');

    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ userId: 'user-1', timeZone: 'Asia/Tokyo' });
    expect(onConflictDoNothing).toHaveBeenCalled();
  });

  it("validates the zone on the caller's transaction", async () => {
    const { tx } = createTx();

    await recordActivityDay(tx as never, 'user-1', 'Asia/Tokyo');

    expect(mockKnownTimeZone).toHaveBeenCalledWith('Asia/Tokyo', tx);
  });

  it.each([null, '', 'Mars/Olympus_Mons'])('does not record an unknown zone: %s', async (zone) => {
    const { tx, inserted } = createTx();
    await recordActivityDay(tx as never, 'user-1', zone);
    expect(inserted).toEqual([]);
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it('records an explicitly reported UTC zone', async () => {
    const { tx, inserted } = createTx();
    await recordActivityDay(tx as never, 'user-1', 'UTC');
    expect(inserted[0]).toMatchObject({ timeZone: 'UTC' });
  });

  it('takes the date from the database clock, never from the caller', async () => {
    const { tx, inserted } = createTx();

    await recordActivityDay(tx as never, 'user-1', 'Asia/Tokyo');

    expect(typeof inserted[0].localDate).not.toBe('string');
  });
});
