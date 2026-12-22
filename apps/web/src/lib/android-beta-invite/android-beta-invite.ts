/**
 * Android early-access invitation: who is shown the modal, and how their
 * answer is remembered.
 *
 * ## Who sees it
 *
 * A browser whose User-Agent contains `Android`, the same test the app
 * install banner uses, and only once all of these hold:
 *
 * - The page is not one where a modal would cost the visitor something: a
 *   game or a practice session in progress (an overlay there interrupts play
 *   against a clock), the sign-in and password pages (they came to do one
 *   thing), and the early-access page itself (the modal only links to it).
 * - The consent banner has been answered. Two things asking for a decision at
 *   once on a first visit is the worst version of both.
 * - No other modal is open.
 * - The stored answer does not rule it out (below).
 *
 * The check runs in the browser after hydration, never on the server: the
 * `[locale]` tree is prerendered, and reading the User-Agent through
 * `headers()` would turn every route in it dynamic.
 *
 * ## How the answer is remembered
 *
 * One `localStorage` entry under `ANDROID_BETA_INVITE_KEY`, not a cookie: the
 * server never reads it. Its value is either `never`, or the time (epoch
 * milliseconds) before which the modal stays away.
 *
 * - "Don't show this again" ticked, or the link to the early-access page
 *   followed: `never`. Someone who went to read how to join has been told;
 *   the banner at the top of the page and the footer link remain for them.
 * - Closed any other way: `ANDROID_BETA_INVITE_SNOOZE_MS` from now. Without a
 *   snooze the modal would return on every page, and people would tick the
 *   box only to make it stop.
 *
 * Where `localStorage` throws (some private modes, blocked storage) the
 * modal is never shown: an answer that cannot be saved would bring it back on
 * every page, the same call the app install banner makes.
 *
 * Deleted with the rest of the early-access material when the app is released
 * publicly; the steps are on the Android constants in `@/config`.
 */
import { ANDROID_BETA_PATH } from '@/config';

import { localStorageAdapter } from '@/lib/persistent-settings/local-storage-adapter';

/** `localStorage` key holding `never` or the epoch-millisecond time to stay away until. */
export const ANDROID_BETA_INVITE_KEY = 'bfc_android_beta_invite';

const NEVER = 'never';

/** How long a plain close keeps the modal away. */
export const ANDROID_BETA_INVITE_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

/** First path segments (after the locale) of the sign-in and password pages. */
const SINGLE_PURPOSE_SECTIONS = new Set([
  ANDROID_BETA_PATH,
  'sign-in',
  'sign-up',
  'forgot-password',
  'reset-password',
  'email-link',
  'redirect',
  'banned',
]);

/**
 * Whether the modal may open over this path (locale prefix included, as
 * `usePathname` returns it).
 *
 * Under `/practice`, the list and each practice's own top page are fine; any
 * deeper path (`/practice/fen/session`, `…/challenge`, `…/result`) is a
 * session or its aftermath. Under `/games`, everything below `/games/play`
 * is a game.
 */
export function isAndroidBetaInvitePath(pathname: string): boolean {
  const [, , section, second, third] = pathname.split('/');
  if (section !== undefined && SINGLE_PURPOSE_SECTIONS.has(section)) return false;
  if (section === 'games' && second === 'play') return false;
  if (section === 'practice' && third !== undefined && third !== '') return false;
  return true;
}

/** Whether a stored answer keeps the modal away at `now`. Anything unreadable does not. */
export function isAndroidBetaInviteSilenced(stored: string | null, now: number): boolean {
  if (stored === null) return false;
  if (stored === NEVER) return true;
  const until = Number(stored);
  return Number.isFinite(until) && now < until;
}

type VisitorConditions = {
  userAgent: string;
  pathname: string;
  /** The raw stored answer, or `null` when there is none. */
  stored: string | null;
  now: number;
};

type InviteConditions = VisitorConditions & {
  consentAnswered: boolean;
  otherModalOpen: boolean;
};

/**
 * The part of the rule that holds for the whole visit to this page: the
 * device, the page and the visitor's earlier answer. When it fails the modal
 * cannot open here, so the modal's code and first screenshot are not fetched
 * in advance either; when it holds, they are, while the page settles. The
 * consent banner and other modals are left out because they come and go
 * within the visit.
 */
export function mayOfferAndroidBetaInvite(conditions: VisitorConditions): boolean {
  return (
    /Android/.test(conditions.userAgent) &&
    isAndroidBetaInvitePath(conditions.pathname) &&
    !isAndroidBetaInviteSilenced(conditions.stored, conditions.now)
  );
}

/** The whole rule, free of the browser so it can be tested as a table. */
export function shouldOfferAndroidBetaInvite(conditions: InviteConditions): boolean {
  return (
    mayOfferAndroidBetaInvite(conditions) &&
    conditions.consentAnswered &&
    !conditions.otherModalOpen
  );
}

/**
 * The stored answer, or `undefined` when storage cannot be read, which the
 * caller treats as "do not show".
 */
export function readAndroidBetaInviteAnswer(): string | null | undefined {
  try {
    return window.localStorage.getItem(ANDROID_BETA_INVITE_KEY);
  } catch {
    return undefined;
  }
}

function store(value: string): void {
  // A refused write is ignored: the modal still closes, unremembered.
  localStorageAdapter.set(ANDROID_BETA_INVITE_KEY, value);
}

/** Keep the modal away for good. */
export function silenceAndroidBetaInvite(): void {
  store(NEVER);
}

/** Keep the modal away for `ANDROID_BETA_INVITE_SNOOZE_MS` from `now`. */
export function snoozeAndroidBetaInvite(now: number): void {
  store(String(now + ANDROID_BETA_INVITE_SNOOZE_MS));
}
