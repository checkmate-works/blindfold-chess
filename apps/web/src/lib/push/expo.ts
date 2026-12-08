import 'server-only';

import { createFetchWithTimeout } from '@/lib/http/fetch-with-timeout';
import { captureError } from '@/lib/sentry/capture-error';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/** Expo accepts at most this many messages in one request. */
export const EXPO_MAX_MESSAGES_PER_REQUEST = 100;

/** Abort one send to Expo after this long, so a hung request cannot stall the rest. */
const EXPO_PUSH_TIMEOUT_MS = 15_000;

export type PushMessage = {
  to: string;
  title: string;
  body: string;
  /** Read by the app when the notification is tapped. */
  data?: Record<string, string>;
};

export type PushSendReport = {
  /** Messages Expo accepted for delivery. */
  sent: number;
  /** Messages refused, or lost with a request that failed as a whole. */
  failed: number;
  /** Tokens Expo says no longer reach a device; the caller deletes them. */
  unregisteredTokens: string[];
};

type ExpoTicket =
  | { status: 'ok'; id: string }
  | { status: 'error'; message?: string; details?: { error?: string } };

function isTicketList(value: unknown): value is ExpoTicket[] {
  return (
    Array.isArray(value) &&
    value.every(
      (ticket) =>
        typeof ticket === 'object' &&
        ticket !== null &&
        ((ticket as { status?: unknown }).status === 'ok' ||
          (ticket as { status?: unknown }).status === 'error')
    )
  );
}

/**
 * Sends pushes through Expo's push service, in requests of at most
 * {@link EXPO_MAX_MESSAGES_PER_REQUEST}.
 *
 * @design Tickets only, no receipts
 *
 * Expo answers each message with a ticket at once and, a few minutes later,
 * a receipt saying whether Apple or Google took it. This reads the tickets
 * only: a ticket already carries `DeviceNotRegistered` for a token Expo knows
 * is dead, which is what keeps the table clean. A token only Apple or Google
 * has given up on shows in the receipt instead; it stays until the next
 * ticket names it or the 90-day stale-token cleanup removes it, and costs one
 * wasted message a day meanwhile.
 *
 * @design The access token is optional
 *
 * With "enhanced push security" turned on for the Expo project, Expo refuses
 * a send without the project's access token (`EXPO_ACCESS_TOKEN`), so a
 * leaked device token cannot be used to push to that device. Without it set
 * the request goes out unauthenticated, which Expo accepts only while that
 * setting is off.
 *
 * A request that fails as a whole (Expo down, a bad token) is reported to
 * Sentry and its messages counted as failed; the other requests still go.
 */
export async function sendExpoPush(
  messages: readonly PushMessage[],
  fetchImpl: typeof fetch = fetch
): Promise<PushSendReport> {
  const report: PushSendReport = { sent: 0, failed: 0, unregisteredTokens: [] };
  const accessToken = process.env.EXPO_ACCESS_TOKEN;
  const fetchWithTimeout = createFetchWithTimeout(EXPO_PUSH_TIMEOUT_MS, fetchImpl);

  for (let start = 0; start < messages.length; start += EXPO_MAX_MESSAGES_PER_REQUEST) {
    const chunk = messages.slice(start, start + EXPO_MAX_MESSAGES_PER_REQUEST);
    try {
      const response = await fetchWithTimeout(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(chunk.map((message) => ({ ...message, sound: 'default' }))),
      });
      const body: unknown = await response.json().catch(() => null);
      const tickets = (body as { data?: unknown } | null)?.data;
      if (!response.ok || !isTicketList(tickets) || tickets.length !== chunk.length) {
        throw new Error(`Expo push request failed with ${response.status}`);
      }
      tickets.forEach((ticket, index) => {
        if (ticket.status === 'ok') {
          report.sent += 1;
          return;
        }
        report.failed += 1;
        if (ticket.details?.error === 'DeviceNotRegistered') {
          report.unregisteredTokens.push(chunk[index].to);
        }
      });
    } catch (error) {
      report.failed += chunk.length;
      captureError(error, '[sendExpoPush] request failed', {
        extra: { messages: chunk.length },
      });
    }
  }
  return report;
}
