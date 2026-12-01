import { useEffect, useRef, useState } from "react";
import {
  computeGameStats,
  type MoveOperationLog,
} from "@blindfold-chess/features/game-record";

import { refreshAccount, useAuth } from "../../../auth/use-auth";
import { syncDojoProgress } from "../../dojo/progress-sync";
import { type AiGameResultGrant, saveAiGameResult } from "../game-result-api";
import type { RankEvidenceReport } from "../lib/rank-evidence";
import type { PlayerResult, SkillLevel } from "../lib/types";

type UseAiGameExpGrantProps = {
  gameId: string;
  /** The player's result once the game is over; null while it is played. */
  result: PlayerResult | null;
  skillLevel: SkillLevel;
  operationLogs: MoveOperationLog[];
  /**
   * A won game's evidence for the 1kyu / 1dan requirements
   * (`buildRankEvidence`), read as the game ends; undefined for none.
   */
  rankEvidence: RankEvidenceReport | undefined;
};

/**
 * Reports a finished AI game of a signed-in player for its Exp, as the web
 * does, and returns the server's answer once it comes: the Exp, and the
 * ranks the game granted.
 *
 * Sent once, as soon as the game ends, whatever the player does next: the
 * finish sheet makes every next step optional, so the report cannot wait
 * for one of them. The server grants once per game id, so a repeat would
 * only return the same grant. A game in which the player made no move of
 * their own earns nothing and is not sent.
 *
 * A win goes with its rank evidence, which the server grades for the 1kyu
 * and 1dan game requirements. A requirement it records is a step of the
 * dojo's journey and a rank it grants is the account's, so once a win with
 * evidence is answered both are read again — the dojo record
 * (`syncDojoProgress`) and, for a rank, the account (`refreshAccount`) —
 * as an exam's verdict does, and the dojo tab shows them without waiting
 * for its next sync.
 */
export function useAiGameExpGrant({
  gameId,
  result,
  skillLevel,
  operationLogs,
  rankEvidence,
}: UseAiGameExpGrantProps): AiGameResultGrant | null {
  const auth = useAuth();
  const userId = auth.account?.userId;
  const [grant, setGrant] = useState<AiGameResultGrant | null>(null);
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current || !result || auth.status !== "signedIn") return;
    const stats = computeGameStats(operationLogs);
    if (stats.totalMoves <= 0) return;
    sent.current = true;
    void saveAiGameResult({
      gameId,
      result,
      skillLevel,
      playerMoveCount: stats.totalMoves,
      aidedMoveCount: stats.aidedMoves,
      ...(rankEvidence ? { rankEvidence } : {}),
    }).then((answer) => {
      setGrant(answer);
      if (!answer || !rankEvidence) return;
      if (answer.grantedRanks.length > 0) void refreshAccount();
      if (userId !== undefined) void syncDojoProgress(userId);
    });
  }, [
    auth.status,
    userId,
    gameId,
    result,
    skillLevel,
    operationLogs,
    rankEvidence,
  ]);

  return grant;
}
