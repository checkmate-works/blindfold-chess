import type { TFunction } from "i18next";

import type { VoiceNotice } from "./useVoiceMoveInput";

/**
 * What the player is told for each way speaking did not produce a move, or
 * produced one the screen did not take.
 */
export function voiceNoticeMessage(t: TFunction, notice: VoiceNotice): string {
  switch (notice.kind) {
    case "not-recognized":
      return t("voiceInput.notice.notRecognized", { heard: notice.heard });
    case "illegal-move":
      return t("voiceInput.notice.illegalMove", { heard: notice.heard });
    case "ambiguous":
      return t("voiceInput.notice.ambiguous", {
        moves: notice.candidates.join(", "),
      });
    case "incorrect-move":
      return t("voiceInput.notice.incorrectMove", { move: notice.move });
    case "not-heard":
      return t("voiceInput.notice.notHeard");
    case "unavailable":
      return t("voiceInput.notice.unavailable");
    case "failed":
      return t("voiceInput.notice.failed");
    case "permission-denied":
      return t("voiceInput.notice.permissionDenied");
    case "model-missing":
      return t("voiceInput.notice.modelMissing");
  }
}
