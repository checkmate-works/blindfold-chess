import { STREAK_PREFERENCE_DEFAULTS } from '@blindfold-chess/features/streak';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readStreakSettings, writeStreakDisplay, writeStreakReminder } from './preferences';

const mockKnownTimeZone = vi.fn();
const mockSelectRows = vi.fn();
const mockValues = vi.fn();
const mockOnConflictDoUpdate = vi.fn();

vi.mock('./time-zone', () => ({
  knownTimeZone: (...args: unknown[]) => mockKnownTimeZone(...args),
}));

vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual<typeof import('@/lib/db/schema')>('@/lib/db/schema')),
  db: {
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => mockSelectRows() }) }),
    }),
    insert: () => ({
      values: (values: unknown) => {
        mockValues(values);
        return {
          onConflictDoUpdate: async (config: unknown) => mockOnConflictDoUpdate(config),
        };
      },
    }),
  },
}));

/** The `set` of the last upsert. */
function lastUpsertSet(): Record<string, unknown> {
  const config = mockOnConflictDoUpdate.mock.calls.at(-1)?.[0] as { set: Record<string, unknown> };
  return config.set;
}

describe('readStreakSettings', () => {
  it('returns the defaults for a member who never saved settings', async () => {
    mockSelectRows.mockReturnValueOnce([]);

    expect(await readStreakSettings('user-1')).toEqual({
      ...STREAK_PREFERENCE_DEFAULTS,
      reminderTime: null,
      timeZone: null,
    });
  });

  it('reads the reminder time as HH:MM', async () => {
    mockSelectRows.mockReturnValueOnce([
      {
        displayEnabled: false,
        reminderEnabled: true,
        reminderLocalTime: '20:15:00',
        timeZone: 'Asia/Tokyo',
      },
    ]);

    expect(await readStreakSettings('user-1')).toEqual({
      displayEnabled: false,
      reminderEnabled: true,
      reminderTime: '20:15',
      timeZone: 'Asia/Tokyo',
    });
  });
});

describe('writeStreakDisplay', () => {
  it('changes only the display switch', async () => {
    await writeStreakDisplay('user-1', false);

    expect(mockValues).toHaveBeenCalledWith({ userId: 'user-1', displayEnabled: false });
    expect(Object.keys(lastUpsertSet()).sort()).toEqual(['displayEnabled', 'updatedAt']);
  });
});

describe('writeStreakReminder', () => {
  beforeEach(() => {
    mockKnownTimeZone.mockImplementation(async (zone: unknown) =>
      zone === 'Asia/Tokyo' ? zone : null
    );
  });

  it('turns the reminder on with a time on the grid and a known zone', async () => {
    const result = await writeStreakReminder('user-1', {
      enabled: true,
      time: '07:30',
      timeZone: 'Asia/Tokyo',
    });

    expect(result).toEqual({ ok: true });
    expect(lastUpsertSet()).toMatchObject({
      reminderEnabled: true,
      reminderLocalTime: '07:30',
      timeZone: 'Asia/Tokyo',
    });
  });

  it('refuses a time off the 15-minute grid without writing', async () => {
    const result = await writeStreakReminder('user-1', {
      enabled: true,
      time: '07:20',
      timeZone: 'Asia/Tokyo',
    });

    expect(result).toEqual({ ok: false, error: 'invalid_time' });
    expect(mockValues).not.toHaveBeenCalled();
  });

  it('refuses a zone Postgres does not know without writing', async () => {
    const result = await writeStreakReminder('user-1', {
      enabled: true,
      time: '07:30',
      timeZone: 'JST',
    });

    expect(result).toEqual({ ok: false, error: 'invalid_time_zone' });
    expect(mockValues).not.toHaveBeenCalled();
  });

  it('turning it off keeps the time and zone for next time', async () => {
    const result = await writeStreakReminder('user-1', { enabled: false });

    expect(result).toEqual({ ok: true });
    expect(Object.keys(lastUpsertSet()).sort()).toEqual(['reminderEnabled', 'updatedAt']);
  });

  it("never writes the job's last_reminded_on", async () => {
    await writeStreakReminder('user-1', { enabled: true, time: '07:30', timeZone: 'Asia/Tokyo' });
    await writeStreakReminder('user-1', { enabled: false });

    for (const [config] of mockOnConflictDoUpdate.mock.calls) {
      expect((config as { set: object }).set).not.toHaveProperty('lastRemindedOn');
    }
    for (const [values] of mockValues.mock.calls) {
      expect(values).not.toHaveProperty('lastRemindedOn');
    }
  });
});
