// Auto-split from schema/tables.ts on 2026-05-27. Per-domain
// schema slice — auth.
//
// User identity layer: the `profiles` row that mirrors Supabase `auth.users`,
// the `app_role` enum, and per-user role assignments. The FK to `auth.users`
// is defined in Supabase-side SQL (not Drizzle) — that's why `userId` columns
// elsewhere are marked `.notNull()` without a `.references()` clause.
import { type SQL, isNotNull, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import type { SignupPlatform } from '@/lib/users/signup-platform';

import { createdAtOnly, softDeleteTimestamp, timestamps } from './columns';

/**
 * Profiles
 *
 * Note: email is intentionally omitted — it is managed by Supabase Auth
 * (auth.users) as the single source of truth. Do not duplicate it here
 * to avoid denormalization. Use a JOIN or the Admin API when needed.
 *
 * @design `updated_at` is refreshed automatically by a Supabase BEFORE UPDATE
 * trigger (`profiles_updated_at`). Because `profiles` can be updated through
 * internal Supabase paths that go via `auth.users` (e.g. auth hooks), the
 * update is centralized at the DB trigger layer instead of Drizzle's
 * `$onUpdateFn`.
 * See the `profiles_updated_at` trigger in apps/web/drizzle/supabase/rls_policies.sql.
 */
export const profiles = pgTable(
  'profiles',
  {
    id: uuid('id').primaryKey(), // references auth.users(id) — FK defined in custom SQL
    username: varchar('username', { length: 255 }).unique().notNull(),
    displayName: varchar('display_name', { length: 255 }),
    avatarUrl: varchar('avatar_url', { length: 1024 }),
    bio: text('bio'),
    country: varchar('country', { length: 2 }), // ISO 3166-1 alpha-2
    flair: varchar('flair', { length: 50 }),
    fideId: varchar('fide_id', { length: 50 }),
    chesscomUsername: varchar('chesscom_username', { length: 255 }),
    lichessUsername: varchar('lichess_username', { length: 255 }),
    xUsername: varchar('x_username', { length: 15 }),
    instagramUsername: varchar('instagram_username', { length: 30 }),
    youtubeHandle: varchar('youtube_handle', { length: 30 }),
    /**
     * Leaderboard opt-out (privacy setting, /preferences?tab=privacy).
     *
     * @design Scope: leaderboards only, deliberately
     * This started as a broader "Incognito" idea — hide the public profile AND
     * the leaderboard entry — and was narrowed on purpose. Hiding the profile
     * forces a decision about the author name and profile link already attached
     * to every published kata / game / topic the user has posted; the
     * leaderboard-only cut needs no such decision, so it ships independently.
     * Profile hiding came later as its own column, `profile_visibility`, which
     * answers that question by anonymising the author; the two stay separate
     * settings (a private member is still ranked, anonymously).
     *
     * @design Current value only, no history
     * List queries, own-rank lookups, `challenge_rank_update` feed creation, and
     * the monthly badge batch each read this flag at their own execution time —
     * there is no per-period record of who was hidden when. The consequence is
     * intentional: already-granted badges and feed cards posted while visible
     * stay visible. This is a "stop appearing from now on" switch, not history
     * scrubbing, and the settings copy says so.
     *
     * @design Filtered in the score-source layer
     * The exclusion is applied where the ranked score set is built
     * (`allTimeBestScoresSql` / `periodBestScoresSql` / the `bestPerUser`
     * subquery in challenge-queries.ts), never in the display queries alone.
     * Rank numbers are derived from row position over that set, so filtering
     * there keeps a visible user's own rank consistent with the public list —
     * and makes a hidden user's rank resolve to null, which is what suppresses
     * their home-feed rank cards.
     *
     * Not indexed: a low-selectivity boolean that is always evaluated alongside
     * an already-indexed menu_type / leaderboard_key lookup, never a lookup key
     * on its own.
     */
    hiddenFromLeaderboard: boolean('hidden_from_leaderboard').notNull().default(false),
    /**
     * Who may see this member's identity: `public` or `private`
     * (privacy setting, /preferences?tab=privacy). The meaning of each value,
     * and why the column is a varchar, is on `ProfileVisibility` in
     * `@/lib/users/profile-visibility`.
     */
    profileVisibility: varchar('profile_visibility', { length: 16 }).notNull().default('public'),
    /**
     * When this member first supported the site (a monthly subscription or
     * a one-time payment), or `null` if they never have. It is what lets a
     * member choose a supporter badge (サポーターバッジ): written by the
     * Stripe webhook on a completed Checkout and never cleared, so the
     * badge stays with someone who supported once, after a subscription
     * ends too. Written only once, so a later payment leaves the date of
     * the first.
     */
    supporterSince: timestamp('supporter_since', { withTimezone: true }),
    /**
     * The supporter badge shown beside this member's name: a shape
     * (`SUPPORTER_BADGE_SHAPES` in `@blindfold-chess/icons`) and a colour
     * (`SUPPORTER_BADGE_COLORS` in `@blindfold-chess/ui`), chosen freely
     * and independently on /support. Both `null` means no badge, which is
     * also every member's state until they pick one; the check keeps the
     * two set or unset together. Stored as names, so retuning a colour or
     * redrawing a shape changes nobody's choice.
     */
    supporterBadgeShape: varchar('supporter_badge_shape', { length: 16 }),
    supporterBadgeColor: varchar('supporter_badge_color', { length: 16 }),
    /**
     * The avatar URL that the content check last judged, and what it found
     * (`avatar_check_verdict`: `'passed'` or `'flagged'`). An avatar counts
     * as checked only when `avatar_check_verdict = 'passed' AND
     * avatar_check_url = avatar_url`; both `null` means never checked (an
     * upload made while the check was not configured, or an avatar older than
     * the check).
     *
     * @design The verdict is bound to the URL it was made for
     * Every path that rewrites `avatar_url` — a new upload, clearing it,
     * Reset profile, account deletion — can leave these two columns alone:
     * once the URL changes, the old verdict no longer matches it and the
     * avatar falls back to unchecked on its own. A single boolean would
     * instead have to be reset by each of those paths, and the first one that
     * forgot would let an unchecked image inherit a pass. Every upload
     * carries a fresh `?t=` cache-buster, so a new image never reuses the URL
     * a previous verdict was recorded against.
     */
    avatarCheckUrl: varchar('avatar_check_url', { length: 1024 }),
    avatarCheckVerdict: varchar('avatar_check_verdict', { length: 16 }),
    /**
     * The moderation labels the content check flagged the avatar for (label
     * names, e.g. `Explicit`), for the moderator who decides about it. Written
     * in the same UPDATE as the verdict, with a value only for `'flagged'`; a
     * `'passed'` verdict, a new upload and clearing the avatar set it to
     * `null`. Only the cron writes labels: an upload that is flagged is
     * refused and never becomes the avatar.
     *
     * Which image they were found in is what `avatar_check_url` says, for
     * them as for the verdict: they count only while it equals `avatar_url`.
     * That is why they are kept here and not in a table of their own, which
     * would have to repeat the binding.
     *
     * `null` on a flagged row means the reason was not recorded (a verdict
     * older than this column). The names are the classifier's output, not
     * something the member wrote, but they stay in the database: never in
     * notifications, emails or Sentry.
     */
    avatarCheckLabels: text('avatar_check_labels').array(),
    /**
     * The SHA-256 (lowercase hex) of the `bio` that the text content check
     * last judged, and what it found (`bio_check_verdict`: `'passed'` or
     * `'flagged'`). A bio counts as checked only when `bio_check_verdict =
     * 'passed' AND bio_check_hash = sha256(bio)` — `profileBioPassedSql()` is
     * that predicate, and only a bio it holds for is shown to other members
     * in the app. Both `null` means never checked (a bio older than the
     * check). The periodic job (`check-unchecked-bios.ts`) works through the
     * rows whose hash differs from their current bio's.
     *
     * @design The verdict is bound to the text it was made for
     * The same choice as `topic_posts.content_check_hash`: every path that
     * rewrites `bio` (the profile editor, onboarding, Reset profile, account
     * deletion) can leave these columns alone, because a changed bio no
     * longer matches the hash and falls back to unchecked on its own. The
     * hash is computed by Postgres, so the writer and the reader compare the
     * same bytes.
     */
    bioCheckHash: varchar('bio_check_hash', { length: 64 }),
    bioCheckVerdict: varchar('bio_check_verdict', { length: 16 }),
    /**
     * The categories the text check flagged the bio for (`TextCheckCategory`
     * names, e.g. `INSULTS`), for the moderator who decides about it. Written
     * in the same UPDATE as the verdict, with a value only for `'flagged'`; a
     * `'passed'` verdict sets it to `null`. They count only while
     * `bio_check_hash` is the current bio's hash, the same binding as the
     * verdict's, so a path that rewrites `bio` can leave them alone too.
     *
     * `null` on a flagged row means the reason was not recorded (a verdict
     * older than this column). The names are the classifier's output, not the
     * member's writing, but they stay in the database: never in
     * notifications, emails or Sentry.
     */
    bioCheckCategories: text('bio_check_categories').array(),
    /**
     * When the periodic text check last failed to judge this bio (the service
     * threw or timed out); `null` when it has not failed since its last
     * verdict. The job skips the row for
     * `TEXT_CHECK_RETRY_AFTER_HOURS` after a failure, as it does a post,
     * so a bio the service keeps rejecting cannot spend the daily budget on
     * every run.
     */
    bioCheckFailedAt: timestamp('bio_check_failed_at', { withTimezone: true }),
    bannedAt: timestamp('banned_at', { withTimezone: true }),
    ...softDeleteTimestamp,
    ...createdAtOnly,
    // updated_at is refreshed by the `profiles_updated_at` DB trigger (see the @design note above)
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    /**
     * Deleted profiles only — a few percent of the table, so this index is tiny
     * and stays cached.
     *
     * @design Why the index covers the rare side
     * Anything that must exclude deleted members used to express it as a join
     * on `deleted_at IS NULL`, which matches nearly every row. Postgres builds
     * a hash over that side, so a follower count — logically O(followers) —
     * became a full sequential scan of `profiles` as soon as the row estimate
     * was high enough for the planner to prefer a hash join. Measured at 300k
     * profiles: 8,134 shared buffers for one count.
     *
     * Inverting the test to `NOT EXISTS (... deleted_at IS NOT NULL)` lets it
     * probe this index instead. Same result, 84 buffers. Write the exclusion
     * that way — not as a join on the null side — wherever the row count can
     * grow; `profileNotDeleted()` (`src/lib/db/profile-not-deleted.ts`) is the
     * shared helper.
     */
    index('idx_profiles_deleted').on(table.id).where(isNotNull(table.deletedAt)),
    /**
     * Profiles whose identity is not shown to others: deleted or not public.
     * The rare side again, for the same reason as `idx_profiles_deleted` —
     * `profilePresentable()` (`src/lib/db/profile-not-deleted.ts`) probes it
     * as a `NOT EXISTS` instead of joining the common side.
     */
    index('idx_profiles_unpresentable')
      .on(table.id)
      .where(sql`${table.deletedAt} IS NOT NULL OR ${table.profileVisibility} <> 'public'`),
    check(
      'profiles_chk_profile_visibility',
      sql`${table.profileVisibility} IN ('public', 'private')`
    ),
    check(
      'profiles_chk_supporter_badge',
      sql`(${table.supporterBadgeShape} IS NULL) = (${table.supporterBadgeColor} IS NULL)`
    ),
    check(
      'profiles_chk_avatar_check_verdict',
      sql`${table.avatarCheckVerdict} IN ('passed', 'flagged')`
    ),
    check('profiles_chk_bio_check_verdict', sql`${table.bioCheckVerdict} IN ('passed', 'flagged')`),
  ]
);

/**
 * SQL: the SHA-256 (hex) of the row's current bio, as Postgres computes it
 * (`null` for no bio). Store this — not a hash computed in JavaScript — in
 * `bio_check_hash`, so that the value written and the value compared against
 * come from the same function over the same bytes.
 */
export const profileBioHashSql = (): SQL<string | null> =>
  sql<string | null>`encode(sha256(convert_to(${profiles.bio}, 'UTF8')), 'hex')`;

/**
 * SQL: the current bio was judged `passed`. False for no bio, a flagged bio,
 * a never-checked bio, and a bio edited since its check.
 */
export const profileBioPassedSql = (): SQL<boolean> =>
  sql<boolean>`(${profiles.bioCheckVerdict} = 'passed' and ${profiles.bioCheckHash} = ${profileBioHashSql()})`;

export type Profile = typeof profiles.$inferSelect;
export type NewProfile = typeof profiles.$inferInsert;

// App role enum
export const appRoleEnum = pgEnum('app_role', ['admin', 'user']);

// User roles table
export const userRoles = pgTable(
  'user_roles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(), // references auth.users
    role: appRoleEnum('role').notNull().default('user'),
    ...createdAtOnly,
  },
  (table) => [unique('uq_user_role').on(table.userId, table.role)]
);

export type UserRole = typeof userRoles.$inferSelect;
export type NewUserRole = typeof userRoles.$inferInsert;

/**
 * Apple refresh tokens, kept so that the app's access can be revoked at Apple
 * when the account is deleted.
 *
 * @design Why the token is kept at all
 *
 * Apple asks an app that offers Sign in with Apple to revoke the user's
 * tokens through its REST API (`/auth/revoke`) when the account is deleted,
 * which ends the "Sign in with Apple" link the user sees under Settings →
 * Apple Account. Supabase Auth does not keep a token it could revoke with, so
 * this table does: the refresh token is the long-lived one, and revoking it
 * also ends every access token issued from it. One row per Apple account and
 * client ID, because the same Apple account signs in through two clients —
 * the iOS app's bundle ID (native sheet) and the web's Services ID (browser
 * redirect) — and a token can only be revoked by the client that received it.
 *
 * @design How rows arrive and leave
 *
 * Written by `@/lib/apple/refresh-tokens` after a sign-in or a link, only
 * once Apple has confirmed that the token's subject is one of the user's
 * `apple` identities. Removed when the token is revoked: on unlinking that
 * identity, on account deletion, and again right before the purge hard-deletes
 * the auth user (`retireOwnedLeftovers`), which holds the purge back while a
 * revocation keeps failing, since the cascade below would otherwise drop the
 * only copy of a token Apple still honours.
 *
 * @design Stored in plain text, readable by no client role
 *
 * A refresh token is useless without a client secret, which only the server
 * can sign (with the Sign in with Apple key in its environment), so the column
 * is not encrypted. `authenticated` and `anon` have no grant on the table and
 * RLS has no policy (`drizzle/supabase/`); only the server's Drizzle
 * connection reads it. The FK to `auth.users` is `ON DELETE CASCADE`, defined
 * in that custom SQL like the other user tables.
 */
export const appleRefreshTokens = pgTable(
  'apple_refresh_tokens',
  {
    userId: uuid('user_id').notNull(), // references auth.users — FK defined in custom SQL
    /** Apple's `sub` for the account, the same as the `apple` identity's. */
    appleSub: varchar('apple_sub', { length: 255 }).notNull(),
    /** The client the token was issued to: the bundle ID or the Services ID. */
    clientId: varchar('client_id', { length: 255 }).notNull(),
    refreshToken: text('refresh_token').notNull(),
    ...timestamps,
  },
  (table) => [primaryKey({ columns: [table.userId, table.appleSub, table.clientId] })]
);

export type AppleRefreshToken = typeof appleRefreshTokens.$inferSelect;

/**
 * Signup platforms — where each member registered (web, iOS or Android), for
 * the admin user list and detail.
 *
 * @design Written with the profile, in the same transaction
 * `createProfileForUser` inserts this row with the `profiles` row, so a
 * member has one exactly when they registered after this table existed and
 * the client said where it was. See `@/lib/users/signup-platform` for why
 * profile creation, not auth-user creation, is the recorded moment.
 *
 * @design No row is "not recorded", never a guess
 * Members who registered before the table existed have no row, and none was
 * backfilled: TestFlight testers registered through the app before release,
 * so calling every earlier member `web` would be wrong for some of them. An
 * app build from before the platform header also writes none.
 *
 * @design Its own table, not a column on `profiles`
 * Everything on `profiles` is meant to be shown on the profile page, and
 * which device a member signed up on is not public. Like
 * `join_announcement_decisions`, only the server's Drizzle connection reads
 * it. varchar rather than pgEnum, like
 * `feed_items.entity_type`. The FK to `auth.users` is `ON DELETE CASCADE`,
 * defined in `drizzle/supabase/foreign_keys_and_grants.sql`.
 */
export const signupPlatforms = pgTable('signup_platforms', {
  userId: uuid('user_id').primaryKey(), // references auth.users — FK defined in custom SQL
  platform: varchar('platform', { length: 10 }).$type<SignupPlatform>().notNull(),
  ...createdAtOnly,
});

export type SignupPlatformRow = typeof signupPlatforms.$inferSelect;

/**
 * Terms acceptances (規約同意) — which version of the terms of service each
 * member accepted, and when. Append-only: a new version adds a row, nothing
 * is updated.
 *
 * @design One row per member and version
 * `uq_terms_acceptance_user_version` makes accepting the same version twice a
 * no-op (`onConflictDoNothing`), and the rows for earlier versions are the
 * history: which text the member agreed to at which time. "Has the member
 * accepted the current terms?" is the existence of the row for
 * `CURRENT_TERMS_VERSION` (`@/lib/legal/terms-acceptance`).
 *
 * @design Its own table, not a column on `profiles`
 * `profiles` is readable column-for-column by `anon` through PostgREST, and
 * whether a member accepted the terms is not public; a single column would
 * also keep only the latest version, losing the trail. Like
 * `signup_platforms`, this table has no client privileges; only the server's
 * Drizzle connection reads it. `platform` uses the `SignupPlatform`
 * vocabulary (where the acceptance was given; null when the client did not
 * say). The FK to `auth.users` is `ON DELETE CASCADE`, defined in
 * `drizzle/supabase/foreign_keys_and_grants.sql`: an acceptance means nothing
 * once the member is gone.
 *
 * @design How the member accepted (`method`)
 *  - `explicit`: the member ticked the agreement at registration (the web's
 *    form, and the app from the version that shows it), or accepted on a
 *    screen that showed this version.
 *  - `deemed`: no one asked. The terms say that using the service is
 *    agreement to them, and both the web and the app link to them, so a
 *    member who registered without being asked is bound by them all the same.
 *    Every member registered when acceptances began to be recorded got a
 *    `deemed` row for that version (migration
 *    `record_deemed_terms_acceptances`), and so does a member who registers
 *    from an app build that predates the agreement on its form.
 * The two are kept apart so the record never claims a tick that did not
 * happen: asked who explicitly agreed, the answer is the `explicit` rows.
 */
export const termsAcceptances = pgTable(
  'terms_acceptances',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(), // references auth.users ON DELETE CASCADE — FK defined in custom SQL
    /** The `CURRENT_TERMS_VERSION` the member was shown, `YYYY-MM-DD`. */
    termsVersion: varchar('terms_version', { length: 20 }).notNull(),
    platform: varchar('platform', { length: 10 }).$type<SignupPlatform>(),
    method: varchar('method', { length: 10 }).$type<TermsAcceptanceMethod>().notNull(),
    ...createdAtOnly,
  },
  (table) => [
    unique('uq_terms_acceptance_user_version').on(table.userId, table.termsVersion),
    check('terms_acceptances_chk_method', sql`${table.method} IN ('explicit', 'deemed')`),
  ]
);

/** How a member accepted a version of the terms; see {@link termsAcceptances}. */
export type TermsAcceptanceMethod = 'explicit' | 'deemed';

export type TermsAcceptanceRow = typeof termsAcceptances.$inferSelect;
