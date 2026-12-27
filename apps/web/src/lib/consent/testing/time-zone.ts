import { vi } from 'vitest';

/**
 * Make the browser report `zone` as its time zone, which is what the consent
 * regime is derived from. Without it a test's regime is that of the machine
 * running it. `null` makes reading the zone throw. Undone by
 * `vi.restoreAllMocks()`.
 */
export function stubTimeZone(zone: string | null): void {
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(() => {
    if (zone === null) throw new Error('no time zone');
    return { timeZone: zone } as Intl.ResolvedDateTimeFormatOptions;
  });
}
