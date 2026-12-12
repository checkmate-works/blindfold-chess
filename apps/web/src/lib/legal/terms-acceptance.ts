import { and, eq } from 'drizzle-orm';
import 'server-only';

import { db, termsAcceptances } from '@/lib/db';
import type { DbTx } from '@/lib/db/types';
import type { SignupPlatform } from '@/lib/users/signup-platform';

import { CURRENT_TERMS_VERSION, TERMS_ACCEPTANCE_REQUIRED_ERROR } from './terms';

/**
 * Has the member accepted {@link CURRENT_TERMS_VERSION}? Acceptances of
 * earlier versions do not count.
 */
export async function hasAcceptedCurrentTerms(userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: termsAcceptances.id })
    .from(termsAcceptances)
    .where(
      and(
        eq(termsAcceptances.userId, userId),
        eq(termsAcceptances.termsVersion, CURRENT_TERMS_VERSION)
      )
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * Record that the member accepted the terms they were shown (`explicit`).
 *
 * @design The client sends the version it showed, and only that is recorded
 * `shownVersion` is the version the page or app screen displayed, sent back
 * with the acceptance. If it is not the current version — including when it
 * is not a string at all — nothing is written and the result is
 * `'versionMismatch'`, so the client reloads the terms and asks again. Taking
 * the server's current version instead would record an acceptance of a text
 * the member never saw whenever a new version is deployed between showing the
 * terms and accepting them (on mobile the GET and the POST can be far apart).
 *
 * Accepting the same version again is a no-op that still answers
 * `'recorded'`, so a double submission or a retry is harmless. Pass `tx` to
 * write inside the caller's transaction (registration records the acceptance
 * with the profile).
 */
export async function recordTermsAcceptance(
  userId: string,
  shownVersion: unknown,
  platform: SignupPlatform | null,
  tx?: DbTx
): Promise<'recorded' | 'versionMismatch'> {
  if (shownVersion !== CURRENT_TERMS_VERSION) return 'versionMismatch';
  await (tx ?? db)
    .insert(termsAcceptances)
    .values({ userId, termsVersion: CURRENT_TERMS_VERSION, platform, method: 'explicit' })
    .onConflictDoNothing();
  return 'recorded';
}

/**
 * Record that the member is bound by the current terms without having been
 * asked: the terms say using the service is agreement to them, and the app
 * links to them. For a registration from an app build whose form does not ask
 * yet (see `method` on `termsAcceptances`). Never call it for a member who
 * was shown an agreement and declined it.
 */
export async function recordDeemedTermsAcceptance(
  userId: string,
  platform: SignupPlatform | null,
  tx?: DbTx
): Promise<void> {
  await (tx ?? db)
    .insert(termsAcceptances)
    .values({ userId, termsVersion: CURRENT_TERMS_VERSION, platform, method: 'deemed' })
    .onConflictDoNothing();
}

/**
 * The server-side gate on publishing: an error when the member has not
 * accepted the current terms, `null` when they may proceed. Call it after
 * authentication and before any write.
 *
 * @design A safety net, since every member has an acceptance
 * Registration records one (`createProfileForUser`), and the members
 * registered before acceptances were recorded got a `deemed` one, so a
 * member normally never meets this refusal. It stays so that no path can put
 * text or images in front of others for an account that somehow has none,
 * and so that raising `CURRENT_TERMS_VERSION` cannot silently skip asking
 * (see its TSDoc). Editing is gated as well as creating, for the same reason.
 *
 * @design Which paths call it
 * Every server path that creates, changes or publishes text or images other
 * members can see:
 *  - topic posts and replies: create, edit, and attachments (image, PGN, FEN,
 *    video, game embed)
 *  - shared-game comments: create and edit
 *  - shared games: publishing, editing, and claiming a guest game; guest
 *    publication/edits instead validate the shown version and record it with
 *    acceptance time on the private game token in the same transaction
 *  - linking a chunk to a game or to a repertoire line
 *  - chunks, positions and repertoires: create, edit, publish (including a
 *    repertoire's lines and annotations, and an arrangement that creates or
 *    renames a chapter; one that only moves lines or deletes chapters is not
 *    gated)
 *  - edit requests on a chunk or a position, including owner approval
 *  - the profile and its avatar (including the onboarding profile step)
 *  - interview answers
 *
 * Deliberately not gated: deleting, reporting, blocking, likes, follows,
 * practice and game records, billing, and account operations (sign-in,
 * email and password changes, account deletion). None of them publishes text
 * or images. Reporting and blocking in particular are how a member protects
 * themselves, so they must work even before accepting. Gating inside the
 * shared auth guards instead was rejected: it would also stop practice
 * records and billing.
 *
 * When adding a write path, the rule is: if it creates, changes or publishes
 * text or images other members can see, call this; otherwise do not.
 */
export async function requireCurrentTermsAcceptance(
  userId: string
): Promise<{ error: typeof TERMS_ACCEPTANCE_REQUIRED_ERROR } | null> {
  return (await hasAcceptedCurrentTerms(userId))
    ? null
    : { error: TERMS_ACCEPTANCE_REQUIRED_ERROR };
}
