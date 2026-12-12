import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { submitLeaderboardHidden } from "../../auth/account";
import { patchAccount } from "../../auth/use-auth";
import { ListRow, ListSection, SwitchRow } from "../../components";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { useOpenRootScreen } from "../../navigation/use-open-root-screen";
import { fontSize, spacing, useTheme } from "../../theme";

/**
 * The half modal behind the setup screen's "Your score will be recorded on
 * the leaderboard" row: one switch that shows or hides the player on the
 * public leaderboards — the web's privacy setting, stored on the account
 * (`profiles.hidden_from_leaderboard`), so the two always agree.
 *
 * @description
 * The switch moves at once: the change is applied to the account on screen
 * (`patchAccount`) before the request, and put back with a message if the
 * server refuses or cannot be reached. Presses while a request is out are
 * ignored, so a failure can only ever revert the one change it belongs to.
 * Hiding never stops a score from being recorded, which the help text says,
 * so the player does not read the switch as "stop recording".
 *
 * Under it, a row opens the app's own leaderboards (`/ranks`, the list
 * mypage opens), where the player sees the setting take effect. They are
 * the one place the app shows other members — by name only, with Report and
 * Block on each row — so they need no trip to the website. The row is
 * labelled as mypage's is ("Leaderboards"). It closes the sheet first and
 * then opens the screen through `useOpenRootScreen`, as `RankUpSheet` does:
 * the setup screens that draw this sheet sit on the root stack, where that
 * is a plain push, and should one ever be drawn in the session modal, a
 * push from there would open under the modal, out of sight.
 *
 * The body is spaced as blocks: the switch with its explanation, then the
 * link, `spacing.lg` apart and below the title, so the parts do not run
 * into each other the way they did when the sheet's own 8pt gap was all
 * that separated them.
 */
export function LeaderboardVisibilitySheet({
  visible,
  hidden,
  onClose,
}: {
  readonly visible: boolean;
  /** The account's current value (`hiddenFromLeaderboard`). */
  readonly hidden: boolean;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);
  const openRootScreen = useOpenRootScreen();

  const change = (show: boolean) => {
    if (saving.current) return;
    const next = !show;
    if (next === hidden) return;
    saving.current = true;
    setFailed(false);
    patchAccount({ hiddenFromLeaderboard: next });
    void submitLeaderboardHidden(next)
      .then((error) => {
        if (error === null) return;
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
      title={t("challenge.leaderboardVisibility.title")}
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
        <ListSection>
          <ListRow
            title={t("leaderboard.title")}
            onPress={() => {
              close();
              openRootScreen("/ranks");
            }}
            testID="leaderboard-visibility-ranks"
          />
        </ListSection>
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
