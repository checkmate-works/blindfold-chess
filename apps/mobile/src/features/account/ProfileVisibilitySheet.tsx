import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  submitProfileVisibility,
  type ProfileVisibility,
} from "../../auth/account";
import { patchAccount } from "../../auth/use-auth";
import { ListSection, SwitchRow } from "../../components";
import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { fontSize, spacing, useTheme } from "../../theme";

/**
 * The half modal behind mypage's "Profile visibility" row: one switch that
 * makes the player's web profile private or public — the web's privacy
 * setting, stored on the account (`profiles.profile_visibility`), so the two
 * always agree.
 *
 * @description
 * The setting is the account's, so it reaches the app too: a private
 * profile answers no one else in the app either (the member profile screen
 * returns not found), the player shows as anonymous on the app's
 * leaderboards, and their comments and authorship are left out of it. The row sits in the profile
 * card, beside the link to the web profile, because that is what it hides
 * first.
 *
 * The switch moves at once, as `LeaderboardVisibilitySheet`'s does: the
 * change is applied to the account on screen (`patchAccount`) before the
 * request and put back with a message if the server refuses or cannot be
 * reached, and presses while a request is out are ignored, so a failure can
 * only ever revert the one change it belongs to. The help text is the web
 * setting's, so the player reads the same consequences in both places.
 */
export function ProfileVisibilitySheet({
  visible,
  visibility,
  onClose,
}: {
  readonly visible: boolean;
  /** The account's current value (`profileVisibility`). */
  readonly visibility: ProfileVisibility;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);

  const change = (makePrivate: boolean) => {
    if (saving.current) return;
    const next: ProfileVisibility = makePrivate ? "private" : "public";
    if (next === visibility) return;
    saving.current = true;
    setFailed(false);
    patchAccount({ profileVisibility: next });
    void submitProfileVisibility(next)
      .then((error) => {
        if (error === null) return;
        patchAccount({ profileVisibility: visibility });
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
      title={t("mypage.profileVisibility.title")}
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
        <ListSection>
          <SwitchRow
            label={t("mypage.profileVisibility.makePrivate")}
            value={visibility === "private"}
            onChange={change}
            testID="profile-visibility-switch"
          />
        </ListSection>
        <View style={styles.notes}>
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            {t("mypage.profileVisibility.help")}
          </Text>
          {failed ? (
            <Text
              accessibilityRole="alert"
              style={[styles.note, { color: colors.destructive }]}
            >
              {t("mypage.profileVisibility.failed")}
            </Text>
          ) : null}
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.sm,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
  notes: { gap: spacing.sm, paddingHorizontal: spacing.xs },
  note: { fontSize: fontSize.sm, lineHeight: 20 },
});
