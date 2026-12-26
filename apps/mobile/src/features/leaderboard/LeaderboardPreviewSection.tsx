import { useTranslation } from "react-i18next";

import { viewerAvatarUrl } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import { ListRow, ListSection } from "../../components";
import { useOpenRootScreen } from "../../navigation/use-open-root-screen";
import { LeaderboardRow } from "./LeaderboardRow";
import { RankedPlayerRowSkeleton } from "./RankedPlayerRow";
import {
  PREVIEW_ROWS,
  type LeaderboardPreviewState,
} from "./use-leaderboard-preview";

/**
 * The top three of one challenge board with the way to the whole board
 * under them, the app's counterpart of the web's `LeaderboardPreview`.
 *
 * The heading names the period the rows are of, in the words of the board
 * screen's own period chips, and the row under them opens that screen on the
 * same period, so the three are the first three there. Until the period is
 * known, and when the read failed, the board opens on all time.
 *
 * For a member with a username who is not suspended only, as the board is.
 * Another member's row opens their profile, where Report and Block are.
 */
export function LeaderboardPreviewSection({
  module,
  boardKey,
  state,
  onLeave,
}: {
  /** Registry module (`square_colors`, …). */
  readonly module: string;
  /** The board within the module (`default`, `white`, `knight`, …). */
  readonly boardKey: string;
  readonly state: LeaderboardPreviewState;
  /** Called just before a row opens a screen: the sheet closes itself. */
  readonly onLeave: () => void;
}) {
  const { t } = useTranslation();
  const selfAvatarUrl = viewerAvatarUrl(useAuth());
  const openRootScreen = useOpenRootScreen();
  const period = state.status === "loaded" ? state.period : undefined;

  return (
    <ListSection
      title={
        period
          ? // ownRanks.periods.{all-time,weekly}
            t("challenge.recordCard.placement", {
              period: t(`ownRanks.periods.${period}`),
            })
          : t("leaderboard.title")
      }
    >
      {rows()}
      <ListRow
        title={t("leaderboard.viewAll")}
        onPress={() => {
          onLeave();
          openRootScreen({
            pathname: "/leaderboard/[module]/[key]",
            params: { module, key: boardKey, period: period ?? "all-time" },
          });
        }}
        testID="leaderboard-preview-view-all"
      />
    </ListSection>
  );

  function rows() {
    if (state.status === "loading") {
      return Array.from({ length: PREVIEW_ROWS }, (_, i) => (
        <RankedPlayerRowSkeleton key={i} index={i} />
      ));
    }
    if (state.status === "failed") {
      return <ListRow title={t("leaderboard.loadFailed")} />;
    }
    if (state.entries.length === 0) {
      return <ListRow title={t("leaderboard.empty")} />;
    }
    return state.entries.map((entry, index) => (
      <LeaderboardRow
        key={entry.player?.userId ?? (entry.self ? "self" : index)}
        entry={entry}
        selfAvatarUrl={selfAvatarUrl}
        onOpenMember={onLeave}
      />
    ));
  }
}
