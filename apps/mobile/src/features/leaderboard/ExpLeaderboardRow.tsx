import { useTranslation } from "react-i18next";

import type { ExpLeaderboardEntry } from "./exp-leaderboard-api";
import { RankedPlayerRow } from "./RankedPlayerRow";

type Props = {
  entry: ExpLeaderboardEntry;
  /** Opens the report-or-block sheet for the row's member. */
  onActions: (player: { userId: string; name: string }) => void;
  /** The signed-in account's own avatar, for the viewer's own row. */
  selfAvatarUrl?: string | null;
};

/**
 * One row of the Exp ranking: `RankedPlayerRow` (which holds what the row
 * may show of another member, and why) with the member's level under the
 * name and the Exp at the end, as a challenge board's row has the misses
 * under the name and the score at the end.
 */
export function ExpLeaderboardRow({ entry, onActions, selfAvatarUrl }: Props) {
  const { t, i18n } = useTranslation();
  return (
    <RankedPlayerRow
      entry={entry}
      details={t("expLeaderboard.level", { level: entry.level })}
      value={t("expLeaderboard.exp", {
        exp: entry.totalExp.toLocaleString(i18n.language),
      })}
      onActions={onActions}
      selfAvatarUrl={selfAvatarUrl}
    />
  );
}
