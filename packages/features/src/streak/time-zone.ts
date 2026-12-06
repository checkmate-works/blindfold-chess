/**
 * The request header the app sends its device time zone in, read by the
 * mobile API routes that record a practice day.
 */
export const TIME_ZONE_HEADER = "X-Time-Zone";

/**
 * The IANA time zone the runtime is set to (`Asia/Tokyo`), or null when the
 * runtime does not report one.
 *
 * @design Sent by the client, used for the date only
 *
 * The server records a practice day as the date of its own clock in this
 * zone; it never accepts a date or a time from the client. A client can still
 * claim any zone, and the zones span 26 hours, so a member could count one
 * sitting on two dates or fill a missed day early the next morning. That is
 * accepted because the streak feeds nothing else: no ranking, achievement,
 * rank, grant or public profile reads it. Making it feed one of those means
 * revisiting this first.
 */
export function currentTimeZone(): string | null {
  try {
    const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === "string" && zone.length > 0 ? zone : null;
  } catch {
    return null;
  }
}
