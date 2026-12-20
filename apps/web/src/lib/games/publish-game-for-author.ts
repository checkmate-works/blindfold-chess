/**
 * Publishing a shared game, the part every entry point (the web's Server
 * Action, the mobile API) runs, so the checks on who may publish what cannot
 * drift apart between them.
 *
 * How the author is identified and rate limited, and whether a profile is
 * required, stay at the entry point. Only the web accepts account-less
 * authors: it passes `authorId: null` and the terms version its form
 * displayed, which is stored with the manage token. The app publishes for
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
 * The game's public text checked against the block list that conversation
 * bodies use: `OBJECTIONABLE_CONTENT_ERROR` (a dotted message key) or null.
 * The owner's later edit of the same fields applies the same rule.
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
 * is null. Every refusal comes before anything is written. Move legality is
 * re-verified and every denormalized column recomputed from the moves, never
 * taken from the client. After the write, a member's followers are notified
 * (fire-and-forget) and their ranks re-evaluated.
 */
export async function publishGameForAuthor(params: {
  authorId: string | null;
  acceptedTermsVersion?: string;
  input: PublishGameInput;
}): Promise<PublishGameForAuthorResult> {
  const { authorId, input } = params;

  // A ban lives on the profile, so an account-less author has nothing to check.
  if (authorId && (await isUserBanned(authorId))) {
    return { ok: false, error: 'forbidden' };
  }

  if (authorId) {
    const termsError = await requireCurrentTermsAcceptance(authorId);
    if (termsError) return { ok: false, error: termsError.error };
  } else if (params.acceptedTermsVersion !== CURRENT_TERMS_VERSION) {
    // The entry point has compared the version its form displayed already;
    // checked again because this function stores it with the manage token,
    // which must never hold anything but the current one.
    return { ok: false, error: TERMS_VERSION_MISMATCH_ERROR };
  }

  const validated = validatePublishSnapshot(input);
  if (!validated.ok) {
    return { ok: false, error: validated.error };
  }

  // After the snapshot, so an empty or oversized title keeps its own error.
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

  // A published win is still graded for the ranks' game requirements — the
  // way for a win that was never reported (played signed out, or before
  // reports carried the evidence). After `publishGame`'s transaction, so the
  // row just written counts. An account-less author's game starts counting
  // when they claim it with the manage token.
  const grantedRanks = authorId ? await evaluateRanksAfterCreate(authorId, 'game publish') : [];

  return { ok: true, id, manageToken, grantedRanks };
}
