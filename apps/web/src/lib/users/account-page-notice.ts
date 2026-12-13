/**
 * The query contract that carries a result back to the account page
 * (`/mypage/account`) from a flow that completes in another request.
 *
 * Adding a Google or Apple account (auth server → provider → `/auth/callback`) and
 * confirming an email change (link in the email → `/auth/callback`) both
 * finish in a request the page never started, so the in-page toast cannot
 * report them — the page does not even learn that they failed. Instead
 * `/auth/callback` appends a query to the account page URL.
 *
 * A plain completion ("Google account added", "email changed") goes through
 * the app-wide `?toast=` param (`ACCOUNT_PAGE_TOASTS`), like every other
 * completed save. A failure or a next step goes through `?notice=`
 * (`ACCOUNT_PAGE_NOTICES`) and is rendered inline from
 * `MypageAccount.notices.<key>`, because the toast disappears after three
 * seconds, and "open the link in the other email too" or "this Google account
 * is already linked elsewhere" must stay on screen until read.
 *
 * Operations that complete inside the page (unlink, sending an email) use
 * `showToast` and never go through here.
 */

export const ACCOUNT_PAGE_PATH = '/mypage/account';

const NOTICE_PARAM = 'notice';

export const ACCOUNT_PAGE_NOTICES = [
  /** The chosen Google / Apple account is already linked to this or another account */
  'linkDuplicate',
  /** The round-trip to the provider failed somewhere */
  'linkFailed',
  /** The first of the two email-change confirmation links was opened */
  'emailChangePending',
  /** The email-change link is invalid or expired */
  'emailChangeLinkInvalid',
] as const;

export type AccountPageNotice = (typeof ACCOUNT_PAGE_NOTICES)[number];

const noticeSet: ReadonlySet<string> = new Set(ACCOUNT_PAGE_NOTICES);

/** The locale-prefixed account page URL, with an optional notice. */
export function accountPageHref(locale: string, notice?: AccountPageNotice): string {
  const path = `/${locale}${ACCOUNT_PAGE_PATH}`;
  return notice === undefined ? path : `${path}?${NOTICE_PARAM}=${notice}`;
}

/**
 * `?toast=` keys for the completions above; each is an entry of the
 * ToastContainer's param table, which shows and strips it.
 */
export const ACCOUNT_PAGE_TOASTS = {
  /** A Google account was linked */
  googleLinked: 'google_linked',
  /** An Apple account was linked */
  appleLinked: 'apple_linked',
  /** The email change is complete */
  emailChanged: 'email_changed',
} as const;

export type AccountPageToast = (typeof ACCOUNT_PAGE_TOASTS)[keyof typeof ACCOUNT_PAGE_TOASTS];

/** The locale-prefixed account page URL that raises a completion toast. */
export function accountPageToastHref(locale: string, toast: AccountPageToast): string {
  return `/${locale}${ACCOUNT_PAGE_PATH}?toast=${toast}`;
}

/**
 * Read the notice from `searchParams`. Unknown values and arrays are
 * ignored, so an arbitrary string in the URL never reaches the dictionary.
 */
export function readAccountPageNotice(
  searchParams: Readonly<Record<string, string | readonly string[] | undefined>>
): AccountPageNotice | undefined {
  const value = searchParams[NOTICE_PARAM];
  return typeof value === 'string' && isAccountPageNotice(value) ? value : undefined;
}

function isAccountPageNotice(value: string): value is AccountPageNotice {
  return noticeSet.has(value);
}

/**
 * Query that tells `/auth/callback` it is the return leg of "Add a Google
 * account" / "Add an Apple account" (`linkIdentity`), not a sign-in, and
 * which provider it was.
 *
 * Attached to the `redirectTo` of `linkIdentity`; the auth server echoes it
 * back on success (`code`) and on failure (`error_code`) alike, so the
 * callback can send both outcomes to the account page instead of the
 * sign-in landing.
 */
export const LINK_RETURN_PARAM = 'link';
export const LINK_RETURN_PROVIDERS = ['google', 'apple'] as const;
export type LinkReturnProvider = (typeof LINK_RETURN_PROVIDERS)[number];

export function readLinkReturnProvider(value: string | null): LinkReturnProvider | undefined {
  return LINK_RETURN_PROVIDERS.find((provider) => provider === value);
}

/**
 * Query that tells `/auth/callback` a sign-in went through Apple. Supabase's
 * session does not say which provider a sign-in used, and only an Apple
 * sign-in hands back a refresh token worth keeping (account deletion revokes
 * it at Apple), so the Apple button marks its own return.
 */
export const SIGN_IN_PROVIDER_PARAM = 'provider';
export const SIGN_IN_PROVIDER_APPLE = 'apple';
