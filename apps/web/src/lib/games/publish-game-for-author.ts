/**
 * Publishing a shared game, the part every entry point runs: the web's
 * `publishGameAction` and the mobile API's `POST /games/shared` both call
 * {@link publishGameForAuthor}, so the checks on who may publish what — ban,
 * terms acceptance, the block list on the title and description, the
 * snapshot's validity — cannot drift apart between them (the same shape as
 * `publishPositionDraftForUser` for position drafts).
 *
 * What stays at the entry point: how the author is identified (the web's
 * cookie session and its per-IP rate limit, the app's bearer token and its
 * per-user one), whether a profile is required, and the account-less
 * author's acceptance of the displayed terms version. Only the web accepts
 * account-less authors (it passes `authorId: null` and the accepted
 * version, which is stored with the manage token); the app publishes for
 * registered members only.
 */
import type { FinalGameOutcome, Side } from '@blindfold-chess/types';
import 'server-only';

import { containsObjectionableText } from '@/lib/content/objectionable-text';
import type { GrantedRank } from '@/lib/db/data/ranks';
import { publishGame } from '@/lib/db/games-write';
import { evaluateRanksAfterCreate } from '@/lib/db/rank-evaluation';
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
import { OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';

import type { PerGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

/** The publish payload as the client sends it; every field is re-checked here. */
export type PublishGameInput = {
  title: string;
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

export type PublishGameForAuthorResult =
  | {
      ok: true;
      id: string;
      /** Only for an account-less author: their one handle to the game. */
      manageToken?: string;
      /** Ranks this publication granted, lowest first; empty when none. */
      grantedRanks: GrantedRank[];
    }
  | { ok: false; error: string };

/**
 * The game's public text — its title and its description — checked against
 * the block list that conversation bodies use. Answers
 * `OBJECTIONABLE_CONTENT_ERROR` (a dotted message key) or null. Exported so
 * the owner's edit of the same two fields applies the same rule.
 */
export function findObjectionableGameText(fields: {
  title: string;
  description?: string | null;
}): typeof OBJECTIONABLE_CONTENT_ERROR | null {
  if (containsObjectionableText(fields.title)) return OBJECTIONABLE_CONTENT_ERROR;
  if (fields.description && containsObjectionableText(fields.description)) {
    return OBJECTIONABLE_CONTENT_ERROR;
  }
  return null;
}

/**
 * Publish `input` as a shared game by `authorId`, or account-lessly when it
 * is null.
 *
 * In order, each refusing before anything is written:
 * - a banned author: `forbidden`. A ban lives on the profile, so an
 *   account-less author has nothing to check.
 * - terms: a member must have accepted the current terms (the terms error).
 *   For an account-less author the entry point has already compared the
 *   version the form displayed; it is checked once more here
 *   (`termsVersionMismatch`) because this function is what stores it with
 *   the manage token, and it must never store anything but the current one.
 * - the snapshot (`validatePublishSnapshot`): the field errors and
 *   `illegal_moves`. Move legality is re-verified and every denormalized
 *   column recomputed from it, never taken from the client.
 * - the block list on the trimmed title and description: the title and
 *   description go into the public catalog. Checked after the snapshot so
 *   an empty or oversized title keeps its own error.
 *
 * After the write, a member's followers are notified (fire-and-forget) and
 * the member's ranks re-evaluated: a published win is still graded for the
 * 1kyu / 1dan game requirements — the way for a win that was never reported
 * (played signed out, or before reports carried the evidence). It runs after
 * `publishGame`'s transaction so the row just written counts. An account-less
 * author has no user to grant a rank to; their game starts counting when they
 * claim it with the manage token (`claimSharedGameAction` re-evaluates).
 */
export async function publishGameForAuthor(params: {
  authorId: string | null;
  acceptedTermsVersion?: string;
  input: PublishGameInput;
}): Promise<PublishGameForAuthorResult> {
  const { authorId, input } = params;

  if (authorId && (await isUserBanned(authorId))) {
    return { ok: false, error: 'forbidden' };
  }

  if (authorId) {
    const termsError = await requireCurrentTermsAcceptance(authorId);
    if (termsError) return { ok: false, error: termsError.error };
  } else if (params.acceptedTermsVersion !== CURRENT_TERMS_VERSION) {
    return { ok: false, error: TERMS_VERSION_MISMATCH_ERROR };
  }

  const validated = validatePublishSnapshot(input);
  if (!validated.ok) {
    return { ok: false, error: validated.error };
  }

  const objectionable = findObjectionableGameText(validated.game);
  if (objectionable) {
    return { ok: false, error: objectionable };
  }

  const columns = deriveGameColumns(validated.game);
  const { id, manageToken } = await publishGame({
    authorId,
    acceptedTermsVersion: authorId ? undefined : CURRENT_TERMS_VERSION,
    game: validated.game,
    columns,
  });

  // The feed item and the followers are keyed by a registered author.
  if (authorId) {
    notifyFollowersOfNewGame({ actorId: authorId, gameId: id });
  }

  const grantedRanks = authorId ? await evaluateRanksAfterCreate(authorId, 'game publish') : [];

  return { ok: true, id, manageToken, grantedRanks };
}
