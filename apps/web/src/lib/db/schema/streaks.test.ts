import { STREAK_PREFERENCE_DEFAULTS } from '@blindfold-chess/features/streak';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import { userStreakPreferences } from './streaks';

describe('user_streak_preferences column defaults', () => {
  it('match STREAK_PREFERENCE_DEFAULTS, which a member with no row gets', () => {
    const columns = Object.fromEntries(
      getTableConfig(userStreakPreferences).columns.map((column) => [column.name, column.default])
    );
    // A member without a row is read as STREAK_PREFERENCE_DEFAULTS, and the
    // row created on their first change starts from these column defaults.
    // Change both together, or the first saved setting flips the other one.
    expect(columns.display_enabled).toBe(STREAK_PREFERENCE_DEFAULTS.displayEnabled);
    expect(columns.reminder_enabled).toBe(STREAK_PREFERENCE_DEFAULTS.reminderEnabled);
  });
});
