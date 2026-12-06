import { useTranslation } from "react-i18next";
import type {
  GamePlaySettings,
  PlaySettingsChangeEntry,
} from "@blindfold-chess/features/game-record";

import { ListRow, ListSection } from "../../components";
import { settingChangePoints, settingLines } from "./review-settings";

/**
 * The display settings a game started under and, when the player changed
 * any mid-game, each change under the move it came after. These are what
 * the 1kyu / 1dan requirements grade, so the review shows the record they
 * are graded from. A change opens the board at the position it was made
 * at (`onShowPly`).
 *
 * A game saved before the start-of-game settings were kept (or whose record
 * could not be read) says so in one row; its changes are not listed, since
 * there is nothing to read them against.
 */
export function PlaySettingsRecord({
  playSettings,
  playSettingsLog,
  startingFen,
  onShowPly,
}: {
  playSettings: GamePlaySettings | undefined;
  playSettingsLog: PlaySettingsChangeEntry[] | undefined;
  startingFen: string | undefined;
  onShowPly: (ply: number) => void;
}) {
  const { t } = useTranslation();
  const title = t("gameHistory.review.settingsTitle");

  if (!playSettings) {
    return (
      <ListSection title={title}>
        <ListRow title={t("gameHistory.review.notRecorded")} />
      </ListSection>
    );
  }

  const changes = settingChangePoints(
    playSettings,
    playSettingsLog,
    startingFen,
  );

  return (
    <>
      <ListSection
        title={title}
        footer={
          changes.length === 0 ? t("gameHistory.review.noChanges") : undefined
        }
      >
        {settingLines(playSettings).map((line) => (
          <ListRow
            key={line.id}
            title={t(line.labelKey)}
            value={t(line.valueKey)}
          />
        ))}
      </ListSection>

      {changes.length > 0 && (
        <ListSection
          title={t("gameHistory.review.changesTitle")}
          footer={t("gameHistory.review.changesHint")}
        >
          {changes.map((point) => (
            <ListRow
              key={point.atMoveIndex}
              title={
                point.moveLabel
                  ? t("gameHistory.review.changeAfter", {
                      move: point.moveLabel,
                    })
                  : t("gameHistory.review.changeAtStart")
              }
              subtitle={point.changes
                .map((change) =>
                  t("gameHistory.review.changeLine", {
                    setting: t(change.labelKey),
                    from: t(change.fromKey),
                    to: t(change.toKey),
                  }),
                )
                .join("\n")}
              accessory="none"
              onPress={() => onShowPly(point.atMoveIndex)}
            />
          ))}
        </ListSection>
      )}
    </>
  );
}
