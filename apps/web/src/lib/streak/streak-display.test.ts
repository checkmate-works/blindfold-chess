import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getStreakDisplay } from './streak-display';

const mockReadStreakSettings = vi.fn();
const mockKnownTimeZone = vi.fn();
const mockDays = vi.fn();
const mockExecute = vi.fn();

vi.mock('./preferences', () => ({
  readStreakSettings: (...args: unknown[]) => mockReadStreakSettings(...args),
}));

vi.mock('./time-zone', () => ({
  knownTimeZone: (...args: unknown[]) => mockKnownTimeZone(...args),
}));

vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual<typeof import('@/lib/db/schema')>('@/lib/db/schema')),
  db: {
    select: () => ({ from: () => ({ where: async () => mockDays() }) }),
    execute: (...args: unknown[]) => mockExecute(...args),
  },
}));

const SHOWN = { displayEnabled: true, reminderEnabled: false, reminderTime: null, timeZone: null };

describe('getStreakDisplay', () => {
  beforeEach(() => {
    mockKnownTimeZone.mockImplementation(async (zone: unknown) =>
      typeof zone === 'string' && zone.includes('/') ? zone : null
    );
    mockExecute.mockResolvedValue([{ today: '2026-12-05' }]);
  });

  it('is null when the member turned the streak off, without reading any days', async () => {
    mockReadStreakSettings.mockResolvedValueOnce({ ...SHOWN, displayEnabled: false });

    expect(await getStreakDisplay('user-1', 'Asia/Tokyo')).toBeNull();
    expect(mockDays).not.toHaveBeenCalled();
  });

  it("counts the run up to the database's today", async () => {
    mockReadStreakSettings.mockResolvedValueOnce(SHOWN);
    mockDays.mockReturnValueOnce([
      { localDate: '2026-12-01' },
      { localDate: '2026-12-03' },
      { localDate: '2026-12-04' },
      { localDate: '2026-12-05' },
    ]);

    expect(await getStreakDisplay('user-1', 'Asia/Tokyo')).toEqual({ current: 3, longest: 3 });
  });

  it('reads today in the zone saved with the reminder when the request has none', async () => {
    mockReadStreakSettings.mockResolvedValueOnce({ ...SHOWN, timeZone: 'America/New_York' });
    mockDays.mockReturnValueOnce([]);

    await getStreakDisplay('user-1', null);

    expect(JSON.stringify(mockExecute.mock.calls[0])).toContain('America/New_York');
  });

  it('reads today in UTC when no zone is known', async () => {
    mockReadStreakSettings.mockResolvedValueOnce(SHOWN);
    mockDays.mockReturnValueOnce([]);

    await getStreakDisplay('user-1', 'JST');

    expect(JSON.stringify(mockExecute.mock.calls[0])).toContain('UTC');
  });
});
