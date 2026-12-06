import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userActivityDays } from '@/lib/db/schema';

import { recordActivityDay } from './activity-days';

const mockKnownTimeZone = vi.fn();

vi.mock('./time-zone', () => ({
  knownTimeZone: (...args: unknown[]) => mockKnownTimeZone(...args),
}));

/** The values handed to `insert(...).values(...)`, and the saved-zone row. */
function createTx(savedTimeZone: string | null) {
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
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => (savedTimeZone === null ? [] : [{ timeZone: savedTimeZone }]),
        }),
      }),
    }),
  };
  return { tx, inserted, onConflictDoNothing };
}

describe('recordActivityDay', () => {
  beforeEach(() => {
    mockKnownTimeZone.mockImplementation(async (zone: unknown) =>
      zone === 'Asia/Tokyo' || zone === 'America/New_York' ? zone : null
    );
  });

  it("dates the day in the request's zone when Postgres knows it", async () => {
    const { tx, inserted, onConflictDoNothing } = createTx('America/New_York');

    await recordActivityDay(tx as never, 'user-1', 'Asia/Tokyo');

    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ userId: 'user-1', timeZone: 'Asia/Tokyo' });
    expect(onConflictDoNothing).toHaveBeenCalled();
  });

  it("validates the zone on the caller's transaction", async () => {
    const { tx } = createTx(null);

    await recordActivityDay(tx as never, 'user-1', 'Asia/Tokyo');

    expect(mockKnownTimeZone).toHaveBeenCalledWith('Asia/Tokyo', tx);
  });

  it('falls back to the zone saved with the reminder when the request has none', async () => {
    const { tx, inserted } = createTx('America/New_York');

    await recordActivityDay(tx as never, 'user-1', null);

    expect(inserted[0]).toMatchObject({ timeZone: 'America/New_York' });
  });

  it('falls back to UTC when neither the request nor the settings name a zone', async () => {
    const { tx, inserted } = createTx(null);

    await recordActivityDay(tx as never, 'user-1', 'Mars/Olympus_Mons');

    expect(inserted[0]).toMatchObject({ timeZone: 'UTC' });
  });

  it('takes the date from the database clock, never from the caller', async () => {
    const { tx, inserted } = createTx(null);

    await recordActivityDay(tx as never, 'user-1', 'Asia/Tokyo');

    expect(typeof inserted[0].localDate).not.toBe('string');
  });
});
