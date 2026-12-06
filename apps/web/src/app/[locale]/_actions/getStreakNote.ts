'use server';

import type { StreakDisplay } from '@blindfold-chess/features/streak';

import { getOptionalUser } from '@/lib/auth';
import { getStreakDisplay } from '@/lib/streak/streak-display';

/**
 * The signed-in viewer's streak, for the note on a result screen and the line
 * on My Page, or null for a guest or a member who turned the streak off.
 *
 * Called from the browser (on a result screen, after the result has been
 * saved), because "today" depends on the device's time zone (`timeZone`,
 * unvalidated here and checked by `getStreakDisplay`) and the server renders
 * every page in UTC.
 */
export async function getStreakNote(timeZone: string | null): Promise<StreakDisplay> {
  const user = await getOptionalUser();
  if (!user) return null;
  return getStreakDisplay(user.id, timeZone);
}
