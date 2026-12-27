import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { ChallengeMenuType } from "@blindfold-chess/features/practice-registry";

import { submitLeaderboardHidden } from "../../auth/account";
import { patchAccount } from "../../auth/use-auth";
import { ListSection, SwitchRow } from "../../components";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { fontSize, spacing, useTheme } from "../../theme";
import { boardTitle } from "../leaderboard/leaderboard-route";
import { LeaderboardPreviewSection } from "../leaderboard/LeaderboardPreviewSection";
import { useLeaderboardPreview } from "../leaderboard/use-leaderboard-preview";

/**
 * The half modal behind the setup screen's "Your score will be recorded on
 * the leaderboard" row: the top three of the board this challenge lands on,
 * the way to the whole of it, and the switch that shows or hides the player
 * on the public leaderboards.
 *
 * @description
 * Titled with the board's name ("Legal Moves · Knight"), since a practice
 * with a piece or an orientation has a board for each. The board comes first
 * and the setting after it: what there is to beat is what a player wants just
 * before a challenge, while the setting is changed once, if ever. The row
 * under the podium opens this board, not the list of all of them, which My
 * Page has.
 *
 * The switch is the web's privacy setting, stored on the account
 * (`profiles.hidden_from_leaderboard`), so the two always agree. It moves at
 * once: the change is applied to the account on screen (`patchAccount`)
 * before the request, and put back with a message if the server refuses or
 * cannot be reached. Presses while a request is out are ignored, so a failure
 * can only ever revert the one change it belongs to. Once saved, the podium
 * is read again, as the player's own row may join or leave it. Hiding never
 * stops a score from being recorded, which the help text says, so the player
 * does not read the switch as "stop recording".
 *
 * Whatever opens a screen from here closes the sheet first and then goes
 * through `useOpenRootScreen`, as `RankUpSheet` does: the setup screens that
 * draw this sheet sit on the root stack, where that is a plain push, and
 * should one ever be drawn in the session modal, a push from there would
 * open under the modal, out of sight.
 */
export function ChallengeLeaderboardSheet({
  module,
  boardKey,
  visible,
  hidden,
  onClose,
}: {
  /** The challenge's registry menu (`legal_moves`, …). */
  readonly module: ChallengeMenuType;
  /** Its board for the settings on screen (`default`, `white`, `knight`, …). */
  readonly boardKey: string;
  readonly visible: boolean;
  /** The account's current value (`hiddenFromLeaderboard`). */
  readonly hidden: boolean;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);
  const preview = useLeaderboardPreview(module, boardKey, visible);

  const change = (show: boolean) => {
    if (saving.current) return;
    const next = !show;
    if (next === hidden) return;
    saving.current = true;
    setFailed(false);
    patchAccount({ hiddenFromLeaderboard: next });
    void submitLeaderboardHidden(next)
      .then((error) => {
        if (error === null) {
          preview.reload();
          return;
        }
        patchAccount({ hiddenFromLeaderboard: !next });
        setFailed(true);
      })
      .finally(() => {
        saving.current = false;
      });
  };

  const close = () => {
    setFailed(false);
    onClose();
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={close}
      title={boardTitle(t, module, boardKey)}
      footer={
        <Button
          title={t("common.close")}
          variant="ghost"
          fullWidth
          onPress={close}
        />
      }
    >
      <View style={styles.body}>
        <LeaderboardPreviewSection
          module={module}
          boardKey={boardKey}
          state={preview.state}
          onLeave={close}
        />
        <View style={styles.setting}>
          <ListSection>
            <SwitchRow
              label={t("challenge.leaderboardVisibility.show")}
              value={!hidden}
              onChange={change}
              testID="leaderboard-visibility-switch"
            />
          </ListSection>
          <View style={styles.notes}>
            <Text style={[styles.note, { color: colors.mutedForeground }]}>
              {t("challenge.leaderboardVisibility.help")}
            </Text>
            {failed ? (
              <Text
                accessibilityRole="alert"
                style={[styles.note, { color: colors.destructive }]}
              >
                {t("challenge.leaderboardVisibility.failed")}
              </Text>
            ) : null}
          </View>
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
  setting: { gap: spacing.sm },
  notes: { gap: spacing.sm, paddingHorizontal: spacing.xs },
  note: { fontSize: fontSize.sm, lineHeight: 20 },
});
