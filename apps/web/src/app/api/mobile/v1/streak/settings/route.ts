import type { MobileStreakSettingsResponse } from '@blindfold-chess/features/mobile-api';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import {
  type ReminderUpdate,
  readStreakSettings,
  writeStreakDisplay,
  writeStreakReminder,
} from '@/lib/streak/preferences';

export const dynamic = 'force-dynamic';

async function settingsResponse(userId: string) {
  const { timeZone: _timeZone, ...settings } = await readStreakSettings(userId);
  return mobileJson(settings satisfies MobileStreakSettingsResponse);
}

/** The member's streak settings: the display switch and the reminder. */
export async function GET(request: Request) {
  return withMobileErrors('streak-settings', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    return settingsResponse(auth.user.id);
  });
}

type ParsedUpdate = { displayEnabled?: boolean; reminder?: ReminderUpdate };

/** The body's parts, or null when it has neither or one is malformed. */
function parseUpdate(body: unknown): ParsedUpdate | null {
  if (typeof body !== 'object' || body === null) return null;
  const { displayEnabled, reminder } = body as Record<string, unknown>;
  const update: ParsedUpdate = {};

  if (displayEnabled !== undefined) {
    if (typeof displayEnabled !== 'boolean') return null;
    update.displayEnabled = displayEnabled;
  }
  if (reminder !== undefined) {
    if (typeof reminder !== 'object' || reminder === null) return null;
    const { enabled, time, timeZone } = reminder as Record<string, unknown>;
    if (enabled === false) update.reminder = { enabled: false };
    else if (enabled === true) update.reminder = { enabled: true, time, timeZone };
    else return null;
  }
  return update.displayEnabled === undefined && update.reminder === undefined ? null : update;
}

/**
 * Changes the display switch, the reminder, or both, and answers with the
 * settings as saved. The reminder is checked before anything is written, so
 * a refused request changes nothing.
 *
 * - 400 `invalid_input` — neither part, or a part of the wrong shape.
 * - 400 `invalid_time` — the time is not `HH:MM` on the 15-minute grid.
 * - 400 `invalid_time_zone` — a zone the server cannot read the clock in.
 */
export async function POST(request: Request) {
  return withMobileErrors('streak-settings', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const update = parseUpdate(await readJsonBody(request));
    if (!update) return mobileError('invalid_input', 400);

    if (update.reminder) {
      const result = await writeStreakReminder(auth.user.id, update.reminder);
      if (!result.ok) return mobileError(result.error, 400);
    }
    if (update.displayEnabled !== undefined) {
      await writeStreakDisplay(auth.user.id, update.displayEnabled);
    }
    return settingsResponse(auth.user.id);
  });
}

export const OPTIONS = mobilePreflight;
