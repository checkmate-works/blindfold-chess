/**
 * PostgreSQL-based rate limiting — trailing-window event count.
 *
 * @description
 * Provides a simple, database-backed rate limiter for user actions. Each action
 * has a configured maximum number of attempts within a time window. Events are
 * recorded in the `rate_limit_events` table and counted per (userId, action)
 * pair within the window.
 *
 * @design PostgreSQL instead of Redis (ref: Issue #18)
 *
 * This project uses PostgreSQL (Supabase) with no Redis dependency. Adding Redis
 * solely for rate limiting would increase infrastructure complexity disproportionately
 * to the expected traffic level. PostgreSQL with a composite index on
 * (user_id, action, created_at) handles the COUNT + INSERT pattern efficiently.
 *
 * @design Trailing window over an event log
 *
 * Each call counts the events newer than `NOW() - windowMs`, so the window
 * slides with the clock rather than resetting at aligned boundaries: there is
 * no instant at which a whole budget refills at once, and a full bucket frees
 * one slot each time its oldest event ages out.
 *
 * The count and the insert are separate statements with no lock, so callers
 * racing on the same (userId, action) can overshoot `maxAttempts` by the
 * number in flight. That is acceptable for an abuse backstop; nothing here is
 * a hard quota.
 */
import { and, eq, gt, sql } from 'drizzle-orm';
import 'server-only';

import { countRows } from '@/lib/db/list-query';

import { db, rateLimitEvents } from '../db';

export type RateLimitConfig = {
  action: string;
  maxAttempts: number;
  windowMs: number;
};

export const RATE_LIMITS = {
  createPost: { action: 'create_post', maxAttempts: 10, windowMs: 3_600_000 },
  /**
   * Per-user limit for posts that include a chess game attachment. Stricter
   * than `createPost` because the attachment path can trigger an outbound
   * Lichess fetch and writes additional rows. Apply IN ADDITION to the
   * standard `createPost` limit so the user's overall create-post budget
   * is not bypassed.
   */
  createPostWithAttachment: {
    action: 'create_post_with_attachment',
    maxAttempts: 5,
    windowMs: 3_600_000,
  },
  createReply: { action: 'create_reply', maxAttempts: 20, windowMs: 3_600_000 },
  toggleLike: { action: 'toggle_like', maxAttempts: 50, windowMs: 86_400_000 },
  toggleFollow: { action: 'toggle_follow', maxAttempts: 100, windowMs: 86_400_000 },
  toggleBlock: { action: 'toggle_block', maxAttempts: 100, windowMs: 86_400_000 },
  deletePost: { action: 'delete_post', maxAttempts: 10, windowMs: 3_600_000 },
  editPost: { action: 'edit_post', maxAttempts: 30, windowMs: 3_600_000 },
  /**
   * Per-user limit for removing an attachment from one of the author's own
   * topic_posts (PGN / FEN / image / video / embed). 30 / hour matches
   * `editPost`: removing the wrong attachment is the kind of correction a
   * legitimate author may iterate on, so the budget is intentionally
   * looser than `deletePost`. Storage-touching kinds (image) still consume
   * the same budget — overwriting that limit per kind would let a sustained
   * abuser burn out the cap on a cheap kind (embed) and fall back on
   * image-removal as a side channel.
   */
  removePostAttachment: { action: 'remove_post_attachment', maxAttempts: 30, windowMs: 3_600_000 },
  /**
   * Per-user limit for attaching a PGN to an existing topic_post via the
   * edit flow. Aligned with `attachPostFen` (1:0..1 invariant already caps
   * successful inserts at one per post, so this guards against spam
   * attempts that hit the validator / Lichess fetcher). The legacy
   * create-flow `createPostWithAttachment` budget stays separate so a
   * stuck edit loop cannot starve a user out of creating new posts.
   */
  attachPostPgn: { action: 'attach_post_pgn', maxAttempts: 10, windowMs: 3_600_000 },
  setupUsername: { action: 'setup_username', maxAttempts: 5, windowMs: 600_000 },
  updateProfile: { action: 'update_profile', maxAttempts: 5, windowMs: 600_000 },
  uploadAvatar: { action: 'upload_avatar', maxAttempts: 5, windowMs: 600_000 },
  /**
   * Per-user limit for clearing the avatar. Its own bucket rather than a
   * share of `uploadAvatar`: a user who has just burned the upload budget
   * on a picture they regret must still be able to take it down, and a
   * removal costs one small DELETE against a folder that holds a single
   * object, so it does not need the tighter budget an upload does.
   */
  deleteAvatar: { action: 'delete_avatar', maxAttempts: 10, windowMs: 600_000 },
  /**
   * Per-user limit on avatar content checks, taken just before the image is
   * sent to the paid image-moderation service (`checkAvatarImage`).
   *
   * @design Three tiers on a pay-per-image call
   * Each check is billed per image, so it is capped three ways:
   * (a) `uploadAvatar` (5 / 10 min per member) at the route entrance;
   * (b) this one, 20 / 24 h per member, right before the check;
   * (c) a site-wide 24-hour budget (`AVATAR_CHECK_DAILY_BUDGET` in
   * `@/lib/users/avatar-check`) that counts these same `check_avatar` events
   * across every member with `countActionEventsInWindow`.
   * (a) alone still allows 720 checks a day per account, and nothing bounds
   * an attacker who registers many accounts; (c) is what makes the worst
   * case a fixed daily cost. The events live in `rate_limit_events` like
   * every other limit, so no table of its own is needed.
   */
  checkAvatar: { action: 'check_avatar', maxAttempts: 20, windowMs: 86_400_000 },
  uploadArticleImage: { action: 'upload_article_image', maxAttempts: 20, windowMs: 600_000 },
  /**
   * Per-user limit for post image uploads. Same window as
   * `uploadArticleImage` (10 minutes) but lower max because post images
   * are user-generated content (vs admin-only articles) and the per-post
   * cap is 3 — a user creating a fresh post needs at most 3 uploads, so
   * 15 / 10 min covers ~5 fresh posts before the limit kicks in.
   */
  uploadPostImage: { action: 'upload_post_image', maxAttempts: 15, windowMs: 600_000 },
  /**
   * Per-user limit for image uploads into a member article. The same budget
   * as `uploadArticleImage`; an article holds at most
   * `MAX_IMAGES_PER_MEMBER_ARTICLE` (20) images, so this lets one article be
   * filled in a sitting and no faster.
   */
  uploadMemberArticleImage: {
    action: 'upload_member_article_image',
    maxAttempts: 20,
    windowMs: 600_000,
  },
  /**
   * Per-user limit for attaching a FEN to a post. The 1:0..1 invariant
   * already caps successful inserts at one per post; this limit guards
   * against spam attempts that hit the validator. 10 / hour matches
   * `createPost` so a user who creates a post and immediately attaches a
   * FEN does not run into a tighter ceiling for the second action.
   */
  attachPostFen: { action: 'attach_post_fen', maxAttempts: 10, windowMs: 3_600_000 },
  /**
   * Per-user limit for attaching a video (YouTube) to a post. Mirrors
   * `attachPostFen`'s shape: the 1:0..1 invariant caps successful
   * inserts at one per post, so this limit guards against spam attempts
   * that hit the URL validator. 10 / hour aligns with `createPost`.
   */
  attachPostVideo: { action: 'attach_post_video', maxAttempts: 10, windowMs: 3_600_000 },
  // Account page (login methods). An unlink is one deliberate click, two or
  // three when re-pointing a Google login. The two email senders also sit
  // behind the auth server's own send interval (60s).
  unlinkLoginIdentity: { action: 'unlink_login_identity', maxAttempts: 10, windowMs: 600_000 },
  /** The app reports its Apple sign-in once per sign-in; each report costs a call to Apple. */
  rememberAppleToken: { action: 'remember_apple_token', maxAttempts: 10, windowMs: 600_000 },
  /** The app reports each sign-in and sign-out for the activity log. */
  reportSessionEvent: { action: 'report_session_event', maxAttempts: 20, windowMs: 600_000 },
  requestEmailChange: { action: 'request_email_change', maxAttempts: 5, windowMs: 600_000 },
  requestPasswordSetup: { action: 'request_password_setup', maxAttempts: 3, windowMs: 300_000 },
  deleteAccount: { action: 'delete_account', maxAttempts: 3, windowMs: 3_600_000 },
  savePracticeResult: { action: 'save_practice_result', maxAttempts: 60, windowMs: 3_600_000 },
  /**
   * Starting a server-run challenge inserts an attempt row with its whole
   * question list; the cap stops a script from filling the table.
   *
   * 240 per hour, one start every 15 seconds. Every start counts, not only
   * the runs that end up recorded: a run abandoned or reloaded, and a run
   * that ends on its third mistake a few seconds in, each used one. A
   * beginner retrying after quick failures starts a run every 15 to 20
   * seconds, and a player at the cap cannot play at all, so the cap has to
   * sit above that pace. (It was 60 at first, sized for full-minute runs,
   * which such a player would reach in about 20 minutes.)
   */
  beginChallengeAttempt: {
    action: 'begin_challenge_attempt',
    maxAttempts: 240,
    windowMs: 3_600_000,
  },
  /**
   * Finishing a challenge. Four times the start budget because a finish sent
   * before the attempt is over answers `pending` and the client asks again
   * when the clock runs out, so one challenge can take a few finish calls.
   * Answering is deliberately not rate limited: the attempt row already
   * bounds how often and how many times a player can answer, and a database
   * round trip per answer would be charged to the player's thinking time.
   */
  finishChallengeAttempt: {
    action: 'finish_challenge_attempt',
    maxAttempts: 960,
    windowMs: 3_600_000,
  },
  /**
   * Per-user limit for granting Exp on a completed AI game. Generous (60/hour)
   * — a normal player finishes far fewer games than this; the cap is a backstop
   * against scripted loops hammering the grant transaction. The real
   * farming guard is the per-day Exp cap inside `grantGameExp`, not this.
   */
  saveGameResult: { action: 'save_game_result', maxAttempts: 60, windowMs: 3_600_000 },
  /**
   * Reporting read guide pages from the app (`POST /api/mobile/v1/dojo/steps`).
   * The app batches the pages read since its last sync into one request (at
   * most `DOJO_STEPS_MAX` keys), so a reader sends a handful per session; 120
   * per hour only stops a script from hammering the insert.
   */
  dojoStep: { action: 'dojo_step', maxAttempts: 120, windowMs: 3_600_000 },
  /**
   * Submitting an exam answer for grading. Retrying is part of the design (a
   * failed answer can be tried again at once), so the cap sits well above a
   * player's pace — one memory attempt takes at least its 30-second look —
   * and only bounds how fast a script can probe for the answer.
   */
  dojoExam: { action: 'dojo_exam', maxAttempts: 60, windowMs: 3_600_000 },
  /** Per-user limit for posting advice comments on a shared game. Matches createReply. */
  createGameComment: { action: 'create_game_comment', maxAttempts: 20, windowMs: 3_600_000 },
  /** Per-user limit for editing one's own shared-game comment. Matches editPost. */
  editGameComment: { action: 'edit_game_comment', maxAttempts: 30, windowMs: 3_600_000 },
  /** Per-user limit for linking a chunk to a shared game's move. */
  linkGameChunk: { action: 'link_game_chunk', maxAttempts: 30, windowMs: 3_600_000 },
  /** Per-user limit for linking a chunk to a repertoire position. */
  linkRepertoireChunk: { action: 'link_repertoire_chunk', maxAttempts: 30, windowMs: 3_600_000 },
  /**
   * Opening post limit is keyed per topicKey — use `createOpeningPostAction(slug)` to
   * build the action string (e.g., 'create_opening_post:french-defense').
   */
  createOpeningPost: { action: 'create_opening_post', maxAttempts: 1, windowMs: 86_400_000 },
  createCheckoutSession: { action: 'create_checkout_session', maxAttempts: 5, windowMs: 600_000 },
  /**
   * The Checkout `success_url` landing. One hit per completed checkout in
   * normal use; the limit exists because each hit is a Stripe API call driven
   * by a URL parameter, and it is set above `createCheckoutSession` so a user
   * who legitimately reloads the landing page is not the first one refused.
   */
  checkoutReturn: { action: 'checkout_return', maxAttempts: 10, windowMs: 600_000 },
  createPortalSession: { action: 'create_portal_session', maxAttempts: 5, windowMs: 600_000 },
  saveInterviewAnswer: { action: 'save_interview_answer', maxAttempts: 10, windowMs: 3_600_000 },
  deleteInterviewAnswer: {
    action: 'delete_interview_answer',
    maxAttempts: 10,
    windowMs: 3_600_000,
  },
  createPosition: { action: 'create_position', maxAttempts: 10, windowMs: 3_600_000 },
  deletePosition: { action: 'delete_position', maxAttempts: 10, windowMs: 3_600_000 },
  updatePosition: { action: 'update_position', maxAttempts: 20, windowMs: 3_600_000 },
  createPuzzle: { action: 'create_puzzle', maxAttempts: 10, windowMs: 3_600_000 },
  updatePuzzle: { action: 'update_puzzle', maxAttempts: 20, windowMs: 3_600_000 },
  deletePuzzle: { action: 'delete_puzzle', maxAttempts: 10, windowMs: 3_600_000 },
  /**
   * Starting a private position draft (puzzle / position-memory). Looser than
   * `createPosition` because a draft is private scratch space, not a post;
   * the per-user row cap on drafts is the real bound on how many exist.
   */
  createPositionDraft: {
    action: 'create_position_draft',
    maxAttempts: 30,
    windowMs: 3_600_000,
  },
  /**
   * Saving a position draft. Far looser than the create limits for the same
   * reason as `saveRepertoireShapes`: the editor autosaves (debounced) while
   * the author works, so one sitting on one draft legitimately costs dozens
   * of writes, and refusing them would lose work silently.
   */
  savePositionDraft: {
    action: 'save_position_draft',
    maxAttempts: 300,
    windowMs: 3_600_000,
  },
  /** Discarding a position draft from the list or the editor. */
  deletePositionDraft: {
    action: 'delete_position_draft',
    maxAttempts: 60,
    windowMs: 3_600_000,
  },
  createChunk: { action: 'create_chunk', maxAttempts: 10, windowMs: 3_600_000 },
  updateChunk: { action: 'update_chunk', maxAttempts: 20, windowMs: 3_600_000 },
  deleteChunk: { action: 'delete_chunk', maxAttempts: 10, windowMs: 3_600_000 },
  /** Starting a new member article (a draft row). */
  createMemberArticle: { action: 'create_member_article', maxAttempts: 5, windowMs: 3_600_000 },
  /**
   * Saving, publishing or unpublishing a member article. Looser than the
   * create limit because the editor saves the same draft many times while it
   * is being written.
   */
  updateMemberArticle: { action: 'update_member_article', maxAttempts: 60, windowMs: 3_600_000 },
  deleteMemberArticle: { action: 'delete_member_article', maxAttempts: 20, windowMs: 3_600_000 },
  createRepertoire: { action: 'create_repertoire', maxAttempts: 20, windowMs: 3_600_000 },
  deleteRepertoire: { action: 'delete_repertoire', maxAttempts: 20, windowMs: 3_600_000 },
  updateRepertoireLine: { action: 'update_repertoire_line', maxAttempts: 20, windowMs: 3_600_000 },
  addRepertoireLine: { action: 'add_repertoire_line', maxAttempts: 20, windowMs: 3_600_000 },
  deleteRepertoireLine: { action: 'delete_repertoire_line', maxAttempts: 20, windowMs: 3_600_000 },
  /**
   * Reordering a repertoire's lines. Aligned with the other line limits rather
   * than the drawing-surface ones: the arrange page buffers the whole
   * rearrangement and writes once, on Save, so a session of dragging costs one
   * attempt no matter how many rows moved.
   */
  reorderRepertoireLines: {
    action: 'reorder_repertoire_lines',
    maxAttempts: 20,
    windowMs: 3_600_000,
  },
  updateRepertoire: { action: 'update_repertoire', maxAttempts: 20, windowMs: 3_600_000 },
  publishRepertoire: { action: 'publish_repertoire', maxAttempts: 20, windowMs: 3_600_000 },
  changeRepertoireVisibility: {
    action: 'change_repertoire_visibility',
    maxAttempts: 20,
    windowMs: 3_600_000,
  },
  saveRepertoireAnnotation: {
    action: 'save_repertoire_annotation',
    maxAttempts: 30,
    windowMs: 3_600_000,
  },
  deleteRepertoireAnnotation: {
    action: 'delete_repertoire_annotation',
    maxAttempts: 20,
    windowMs: 3_600_000,
  },
  /**
   * Board markup (arrows / circles) on a repertoire position. Far looser than
   * the note limits because this is a drawing surface, not a form: each stroke
   * saves (debounced), and annotating one line's worth of positions with a few
   * arrows each legitimately costs dozens of writes in a sitting.
   */
  saveRepertoireShapes: {
    action: 'save_repertoire_shapes',
    maxAttempts: 300,
    windowMs: 3_600_000,
  },
  /**
   * Per-user limit for submitting Qiita-style edit requests on a draft
   * chunk. Aligned with `createPost` (10/hour) — a sustained submitter
   * hitting this either has 10 genuinely good ideas in the same hour
   * (rare) or is spamming the chunk owner (the case we care to throttle).
   * The legitimate "I want to refine my own suggestion" path goes through
   * Withdraw → re-submit; both consume budget.
   */
  submitChunkEditRequest: {
    action: 'submit_chunk_edit_request',
    maxAttempts: 10,
    windowMs: 3_600_000,
  },
  /**
   * Per-user limit for the owner's accept/reject and the proposer's
   * withdraw. 30/hour matches `editPost` — a moderator-style action by
   * the chunk owner that may legitimately fire in bursts after a
   * batch of suggestions lands.
   */
  resolveChunkEditRequest: {
    action: 'resolve_chunk_edit_request',
    maxAttempts: 30,
    windowMs: 3_600_000,
  },
  /**
   * Per-user limit for submitting Qiita-style chunk-link edit requests on
   * a position (memory / puzzle). Mirrors `submitChunkEditRequest` (10/hour)
   * — the same spam-vs-genuine-ideas trade-off applies.
   */
  submitPositionEditRequest: {
    action: 'submit_position_edit_request',
    maxAttempts: 10,
    windowMs: 3_600_000,
  },
  /**
   * Every content-report submission, counted before anything else is checked
   * — invalid targets, duplicates and over-quota attempts included.
   *
   * This is NOT the report quota. The promise of at most 20 new reports per
   * member per 24 hours (`REPORTS_PER_DAY`) is counted by the report
   * submission itself, under a per-reporter lock in the same transaction as
   * the insert, because this limiter counts and records in separate
   * statements and concurrent calls can overshoot it. This one exists for the
   * paths that quota never counts: a request for a target that does not
   * exist, or one already reported, still reads the target, and without a
   * limit those reads could be repeated at will.
   */
  submitContentReportRequest: {
    action: 'submit_content_report_request',
    maxAttempts: 60,
    windowMs: 3_600_000,
  },
  /** Accepting the current terms of service, from the consent prompt or the mobile API. */
  acceptTerms: { action: 'accept_terms', maxAttempts: 10, windowMs: 3_600_000 },
  /**
   * Per-user limit for the position owner's accept/reject and the
   * proposer's withdraw. Mirrors `resolveChunkEditRequest` (30/hour).
   */
  resolvePositionEditRequest: {
    action: 'resolve_position_edit_request',
    maxAttempts: 30,
    windowMs: 3_600_000,
  },
  /**
   * Per-user limit for claiming an anonymously published game. A user can
   * hold at most a handful of unclaimed games in localStorage, so 10/hour
   * covers any honest batch; the cap bounds token-guessing loops (the
   * 256-bit manage token already makes guessing hopeless — this is layered
   * defense, not the security boundary).
   */
  claimSharedGame: { action: 'claim_shared_game', maxAttempts: 10, windowMs: 3_600_000 },
  /**
   * Per-user limit for publishing a shared game from the app. The web's
   * publish is open to account-less authors and is limited per IP
   * (`IP_RATE_LIMITS.publishGame`); this is the same budget per signed-in
   * member, so the app is no way around it.
   */
  publishGame: { action: 'publish_game', maxAttempts: 5, windowMs: 600_000 },
} as const;

/**
 * Build a per-opening rate limit config by appending the slug to the action name.
 * This allows 1 post per day per opening.
 */
export function createOpeningPostRateLimit(slug: string): RateLimitConfig {
  return {
    ...RATE_LIMITS.createOpeningPost,
    action: `${RATE_LIMITS.createOpeningPost.action}:${slug}`,
  };
}

function windowStartSql(windowMs: number) {
  return sql`now() - ${windowMs / 1000.0}::double precision * interval '1 second'`;
}

async function countEventsInWindow(userId: string, config: RateLimitConfig): Promise<number> {
  const windowStart = windowStartSql(config.windowMs);

  return countRows(
    rateLimitEvents,
    and(
      eq(rateLimitEvents.userId, userId),
      eq(rateLimitEvents.action, config.action),
      gt(rateLimitEvents.createdAt, windowStart)
    )
  );
}

/**
 * Counts every member's events for `config.action` within `config.windowMs`
 * — a site-wide total, for a budget shared by all members (the avatar
 * check's daily cap). Read-only: it records nothing, and `maxAttempts` is
 * ignored because the caller compares the total against its own budget.
 *
 * The lookup index leads with `user_id`, so this count cannot seek on it and
 * scans `rate_limit_events` instead. That is acceptable only on a path that
 * runs rarely, as an avatar upload does (itself capped per member); do not
 * call it on a hot path without first adding an index on
 * `(action, created_at)`.
 */
export async function countActionEventsInWindow(config: RateLimitConfig): Promise<number> {
  return countRows(
    rateLimitEvents,
    and(
      eq(rateLimitEvents.action, config.action),
      gt(rateLimitEvents.createdAt, windowStartSql(config.windowMs))
    )
  );
}

/**
 * Read-only rate limit check — returns true if the user has reached the limit.
 * Does NOT insert an event. Use this for UI gating (e.g. hiding a button).
 */
export async function isRateLimited(userId: string, config: RateLimitConfig): Promise<boolean> {
  return (await countEventsInWindow(userId, config)) >= config.maxAttempts;
}

/**
 * Check whether a user has exceeded the rate limit for a given action.
 *
 * If under the limit, a new event is inserted and `{ success: true }` is returned.
 * If at or over the limit, no event is inserted and `{ error: 'rateLimited' }` is returned.
 */
export async function checkRateLimit(
  userId: string,
  config: RateLimitConfig
): Promise<{ success: true } | { error: 'rateLimited' }> {
  if ((await countEventsInWindow(userId, config)) >= config.maxAttempts) {
    return { error: 'rateLimited' };
  }

  await db.insert(rateLimitEvents).values({
    userId,
    action: config.action,
  });

  return { success: true };
}
