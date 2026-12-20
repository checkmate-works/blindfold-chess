import { useTranslation } from "react-i18next";
import { formatTime } from "@blindfold-chess/features/common";

import type { LeaderboardEntry } from "./leaderboard-api";
import {
  RankedPlayerRow,
  RankedPlayerRowSkeleton,
  useEntryName,
} from "./RankedPlayerRow";

export { useEntryName };

type Props = {
  entry: LeaderboardEntry;
  /** Opens the report-or-block sheet for the row's member. */
  onActions: (player: { userId: string; name: string }) => void;
  /** The signed-in account's own avatar, for the viewer's own row. */
  selfAvatarUrl?: string | null;
};

/**
 * One row of a challenge leaderboard: `RankedPlayerRow` (which holds what
 * the row may show of another member, and why) with the wrong answers and
 * time under the name and the score at the end.
 */
export function LeaderboardRow({ entry, onActions, selfAvatarUrl }: Props) {
  const { t } = useTranslation();
  const details = `${t("leaderboard.incorrect", {
    count: entry.incorrectAnswers,
  })} · ${formatTime(Math.round(entry.timeTaken))}`;
  return (
    <RankedPlayerRow
      entry={entry}
      details={details}
      value={String(entry.score)}
      onActions={onActions}
      selfAvatarUrl={selfAvatarUrl}
    />
  );
}

/** A placeholder of `LeaderboardRow`'s shape and height. */
export const LeaderboardRowSkeleton = RankedPlayerRowSkeleton;
