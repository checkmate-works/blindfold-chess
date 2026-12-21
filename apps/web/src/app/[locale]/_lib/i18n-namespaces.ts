/**
 * i18n namespace classification.
 *
 * Every top-level namespace in `src/messages/<locale>.json` must be classified
 * as either `'server'` (used only by Server Components via `getTranslations()`)
 * or `'client'` (needed by `useTranslations()` in Client Components, and
 * therefore included in the client-side dictionary payload).
 *
 * This list is the single source of truth consumed by:
 *   - `src/app/[locale]/layout.tsx` — filters `'server'` namespaces out of the
 *     client dictionary at request time to keep the payload small.
 *   - `scripts/check-i18n-namespaces.ts` — a guard script that cross-checks
 *     this classification against the actual message files and fails if any
 *     namespace is missing from here (inclusive-by-default was the historical
 *     behavior that let the client bundle silently grow; this file flips it
 *     to explicit-classification-required).
 *
 * When you add a new namespace to the messages JSON, you MUST add it here too.
 * The check script will fail otherwise.
 */
export type NamespaceClassification = 'server' | 'client';

export const NAMESPACE_CLASSIFICATION = {
  // --- Server-only (excluded from client payload) -------------------------
  metadata: 'server',
  Header: 'server',
  faq: 'server',
  glossary: 'server',
  manual: 'server',
  gettingStarted: 'server',
  privacy: 'server',
  // The consent banner is a Server Component in every root layout; its
  // client half receives the copy as props, so nothing here reaches a
  // `useTranslations` call and the sitewide dictionary stays as it was.
  consent: 'server',
  terms: 'server',
  company: 'server',
  landing: 'server',
  licenses: 'server',
  // Read only by getTranslations in a Server Component: the App Store panel
  // (`AppDownloadPanel`), the app install banner, and the email-link landing
  // page, which hands its form the button labels as props. The banner's
  // client half (its close button) receives its copy as props from the
  // banner's Server Component, as the consent banner does, so the sitewide
  // client dictionary does not grow.
  appDownload: 'server',
  // Temporary namespace for the Android testers page (`/android-beta`), read
  // only by that page through getTranslations. Kept separate so that page
  // and its copy are deleted as one piece when the app is released publicly.
  androidBeta: 'server',
  emailLink: 'server',
  // Mypage sub-pages rendered as Server Components (getTranslations only).
  MypageProblems: 'server',
  MypageProblemsIndex: 'server',
  MypagePuzzles: 'server',
  // The drafts list reads it on the server and hands its client list the
  // resolved labels as props, so the mypage scope does not have to ship this
  // namespace, nor the whole `practice` dictionary its delete wording lives in.
  MypageDrafts: 'server',
  // Chunk post rendering (server-rendered post bodies).
  postVideoAttachmentRender: 'server',
  // Admin: the /admin tree lives OUTSIDE the [locale] tree (no
  // NextIntlClientProvider is mounted there) and reads this namespace only
  // via server-side getTranslations in its own layout/pages. Classifying it
  // 'client' shipped ~16.6 KB of admin-only strings in the RSC payload of
  // every public page for nothing — verified 2026-08-15: zero
  // useTranslations('Admin') call sites exist anywhere in src/.
  Admin: 'server',
  // The eight below were audited 2026-08-15 (import-graph reachability over
  // all client entry points): each is read exclusively through server-side
  // getTranslations — Footer/affiliateDisclosure by the server-rendered
  // Footer, the rest by their own Server Component pages. No client file
  // reaches any of them.
  Footer: 'server',
  MypageChallenges: 'server',
  MypageLikes: 'server',
  MypagePosts: 'server',
  affiliateDisclosure: 'server',
  // announcements: the members-only lock chip was the last client reader.
  // It stopped consulting `useAuth` (the chip marks the announcement, not
  // the viewer) and became a Server Component, so nothing renders these
  // strings outside `getTranslations` any more.
  announcements: 'server',
  // announcementLike: the heart under an announcement body. Split from the
  // server-only `announcements` so only its two strings reach the client.
  announcementLike: 'client',
  articles: 'server',
  banned: 'server',
  gamesPage: 'server',
  // report: the copy of the report page (target labels, reasons, form,
  // completion screen, errors). The page is a Server Component that resolves
  // these strings with `getTranslations` and hands its client form only the
  // strings it renders as props, so no client file calls
  // `useTranslations('report')` and the sitewide dictionary does not carry a
  // page that few visitors open. The "Report" entry links and the collapsed
  // "you reported this" notices in threads use `topics.*` and
  // `sharedGames.comments.*`, which already reach the client.
  report: 'server',

  // The practice reminder push, written by the reminder job on the server in
  // each device's language; no screen shows it.
  StreakReminder: 'server',

  // --- Client-allowed (included in client payload) ------------------------
  // learn: the `learn/[category]/[slug]` loading skeleton is a Client
  // Component (a server-side locale read there would force the whole static
  // route dynamic — see `@/i18n/get-locale-from-pathname-header`), and it
  // renders three section titles from this namespace. ~0.7 KB.
  learn: 'client',
  Achievements: 'client',
  AuthStatusDisplay: 'client',
  // Common: anonymousUser (feed/comment cards) and pagination
  // (LeaderboardDetailContent) are read via useTranslations in Client
  // Components.
  Common: 'client',
  // Repertoires: Delete/Import/LineViewer client components read it via
  // useTranslations.
  Repertoires: 'client',
  MobileTabBar: 'client',
  Mypage: 'client',
  MypageChallengeResults: 'client',
  MypageFollowing: 'client',
  MypageNotifications: 'client',
  MypageSubscription: 'client',
  MypageAccount: 'client',
  Preferences: 'client',
  // Streak: the note beside Exp on result screens (`StreakNote`) and the line
  // on My Page's activity card (`StreakSummaryLine`) are Client Components,
  // because "today" depends on the device's time zone.
  Streak: 'client',
  attachment: 'client',
  authPrompt: 'client',
  bulkDelete: 'client',
  buttonInput: 'client',
  chunks: 'client',
  contact: 'client',
  deleteAccount: 'client',
  dojo: 'client',
  dojoExam: 'client',
  // The embeddable game replay's own strings. Client-side because the widget
  // is one interactive component (`EmbedGameReplay`); its page hands it just
  // this namespace plus `Common`, never the full dictionary.
  embed: 'client',
  error: 'client',
  expLeaderboard: 'client',
  forgotPassword: 'client',
  guides: 'client',
  home: 'client',
  interview: 'client',
  largeDownloadConsent: 'client',
  leaderboard: 'client',
  // moderation: every write choke point that a block bars returns the error
  // CODE 'moderation.blocked' (`assertNotBlocked`); the topic forms resolve it
  // against the global translator in `resolvePostFormError`, so the namespace
  // must reach the client dictionary. ~50 bytes.
  // memberJoinedCard: the arrival-announcement feed card. Its own namespace
  // rather than under `home.feed` because the onboarding step (mypage scope)
  // previews the same card, and shipping all of `home` there to reach it
  // would be paid on every mypage view.
  // The moves panels' / puzzle result's "Analyze on Lichess" control
  // (LichessAnalysisControl). Its own namespace rather than `play`, so the
  // practice scopes that render it do not ship the whole play dictionary.
  lichessAnalysis: 'client',
  memberJoinedCard: 'client',
  // memberArticles: the member's own article list and editor. Rendered by
  // Client Components (editor form, status badges, delete dialog).
  memberArticles: 'client',
  moderation: 'client',
  navigation: 'client',
  newGame: 'client',
  onboardingProfile: 'client',
  onboardingWizard: 'client',
  openingSearch: 'client',
  pgnDiagnosis: 'client',
  pgnInput: 'client',
  play: 'client',
  playError: 'client',
  postFenAttachment: 'client',
  postVideoAttachment: 'client',
  recall: 'client',
  practice: 'client',
  profile: 'client',
  publicProfile: 'client',
  rankAchievement: 'client',
  ranks: 'client',
  redirect: 'client',
  resetPassword: 'client',
  setupUsername: 'client',
  sharedGames: 'client',
  signIn: 'client',
  signUp: 'client',
  support: 'client',
  supporterBadge: 'client',
  toast: 'client',
  topics: 'client',
  unsavedChanges: 'client',
  validation: 'client',
  verifyEmail: 'client',
} as const satisfies Record<string, NamespaceClassification>;

type KnownNamespace = keyof typeof NAMESPACE_CLASSIFICATION;

/**
 * The set of namespaces used only by Server Components. These are removed from
 * the messages object passed to the client-side `NextIntlClientProvider`.
 */
const SERVER_ONLY_NAMESPACES: readonly KnownNamespace[] = Object.entries(NAMESPACE_CLASSIFICATION)
  .filter(([, kind]) => kind === 'server')
  .map(([name]) => name as KnownNamespace);

const SERVER_ONLY_SET = new Set<string>(SERVER_ONLY_NAMESPACES);

/** True if the namespace is classified as server-only. */
export function isServerOnlyNamespace(name: string): boolean {
  return SERVER_ONLY_SET.has(name);
}
