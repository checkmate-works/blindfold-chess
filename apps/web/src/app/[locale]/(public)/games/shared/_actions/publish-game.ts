'use server';

import type { FinalGameOutcome, Side } from '@blindfold-chess/types';

import { getOptionalUser, userHasProfile } from '@/lib/auth';
import type { GrantedRank } from '@/lib/db/data/ranks';
import { publishGame } from '@/lib/db/games-write';
import { evaluateRanksAndRefreshEntitlements } from '@/lib/db/rank-grant-flow';
import type { EngineConfig } from '@/lib/engines';
import { deriveGameColumns, validatePublishSnapshot } from '@/lib/games/publish-game';
import type {
  MoveOperationLog,
  OperationTotals,
  PreferenceChangeLogEntry,
  UndoneMoveLog,
} from '@/lib/games/saved-game-types';
import { CURRENT_TERMS_VERSION, TERMS_VERSION_MISMATCH_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { isUserBanned } from '@/lib/moderation/ban';
import { notifyFollowersOfNewGame } from '@/lib/notifications/notification';
import { guardByIpRateLimit } from '@/lib/security/rate-limit-ip';
import { handleServerActionError } from '@/lib/server-action-error';

import type { PerGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

export type PublishGameActionInput = {
  title: string;
  acceptedTermsVersion?: string;
  description?: string | null;
  moves: string[];
  startingFen?: string | null;
  /** Seeded setup-prefix length; validated to [1, moves.length] on the server. */
  setupPlies?: number | null;
  playerColor: Side;
  engineConfig: EngineConfig;
  result: FinalGameOutcome;
  operationLogs?: MoveOperationLog[] | null;
  /** Monotonic lifetime aid counters (undo-proof); validated on the server. */
  operationTotals?: OperationTotals | null;
  /** Archived undo/restart discards; validated + re-bounded on the server. */
  undoneLogs?: UndoneMoveLog[] | null;
  /** Per-game blindfold settings snapshot; validated + subset on the server. */
  playSettings?: PerGamePreferences | null;
  /**
   * Mid-game per-game-preference edits (the full change log). The server
   * validates this down to the display-relevant subset (board visibility +
   * piece visibility/shape/color) so the replay can show what the player saw at
   * each position, not just at game start.
   */
  playSettingsLog?: PreferenceChangeLogEntry[] | null;
};

export type PublishGameResponse =
  | { success: true; id: string; manageToken?: string; grantedRanks?: GrantedRank[] }
  | { success: false; error: string };

/**
 * Server Action: publish a blindfold game to the public catalog.
 *
 * Open to account-less authors (the many sign-in-free players), so it gates on
 * IP rate limit rather than requiring auth. A signed-in author owns the game
 * via `author_id`; an account-less author gets a manage token returned for
 * client-side storage (their only handle to later unpublish / delete / claim).
 *
 * Anti-tamper: the snapshot is self-reported but move legality is re-verified
 * and all denormalized columns are recomputed server-side (see
 * {@link validatePublishSnapshot} / {@link deriveGameColumns}).
 */
export async function publishGameAction(
  input: PublishGameActionInput
): Promise<PublishGameResponse> {
  try {
    const limited = await guardByIpRateLimit('publishGame');
    if (limited) {
      return { success: false, error: limited.error };
    }

    const user = await getOptionalUser();

    if (user && (await isUserBanned(user.id))) {
      return { success: false, error: 'forbidden' };
    }

    // A provisional author (signed in but no profile / username yet) is treated
    // as anonymous: publishing is open to account-less players anyway, and an
    // unprofiled author id would only render as "(deleted user)" on the shared
    // page. They get a manage token like any account-less author instead.
    const authorId = user && (await userHasProfile(user.id)) ? user.id : null;

    // The title and description go into the public catalog, so a member must
    // have accepted the current terms. Account-less authors explicitly accept the displayed version;
    // the private manage-token row records it with the publication.
    if (authorId) {
      const termsError = await requireCurrentTermsAcceptance(authorId);
      if (termsError) return { success: false, ...termsError };
    } else if (input.acceptedTermsVersion !== CURRENT_TERMS_VERSION) {
      return { success: false, error: TERMS_VERSION_MISMATCH_ERROR };
    }

    const validated = validatePublishSnapshot(input);
    if (!validated.ok) {
      return { success: false, error: validated.error };
    }

    const columns = deriveGameColumns(validated.game);
    const { id, manageToken } = await publishGame({
      authorId,
      acceptedTermsVersion: authorId ? undefined : CURRENT_TERMS_VERSION,
      game: validated.game,
      columns,
    });

    // Notify followers (registered authors only — the feed item + followers
    // are actor-keyed). Fire-and-forget inside the helper.
    if (authorId) {
      notifyFollowersOfNewGame({ actorId: authorId, gameId: id });
    }

    // A published win is still graded for the 1kyu / 1dan game requirements —
    // no longer the only way (a signed-in win is graded from its result
    // report), but the way for a win that was never reported: one played
    // signed out, or before reports carried the evidence. Runs after
    // `publishGame`'s transaction so the row just written counts, and only for
    // a real author: an account-less (or provisional) publisher has no user to
    // grant a rank to. Such a game starts counting once its author claims it
    // via the manage token — `claimSharedGameAction` re-evaluates on claim.
    const grantedRanks = authorId
      ? await evaluateRanksAndRefreshEntitlements(authorId, 'game publish')
      : [];

    return {
      success: true,
      id,
      manageToken,
      ...(grantedRanks.length > 0 ? { grantedRanks } : {}),
    };
  } catch (error) {
    return handleServerActionError(error, '[publishGameAction]');
  }
}
