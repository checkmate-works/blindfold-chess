import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type AlertButton,
} from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import { useTranslation } from "react-i18next";

import { refreshAccount } from "../../auth/use-auth";
import { useTheme } from "../../theme";
import { pickAndUploadAvatar, removeAvatar } from "./avatar";

const SIZE = 64;

/** Server and client error codes → `mypage.avatar.errors.*`. */
const ERROR_KEYS: Record<string, string> = {
  offline: "offline",
  rateLimited: "rateLimited",
  file_too_large: "tooLarge",
  invalid_file_type: "invalidFile",
  banned: "banned",
  image_rejected: "rejected",
  check_unavailable: "checkUnavailable",
};

/**
 * The account's avatar at the head of mypage, and the way to change it: a
 * tap offers choosing a photo, and removing the current one when there is
 * one.
 *
 * Other members see the photo: on the web, and in the app on the challenge
 * leaderboards (`LeaderboardRow`). The server checks every upload with an
 * image-moderation service and refuses a photo it flags (`image_rejected`)
 * or could not check (`check_unavailable`, a request worth repeating later);
 * only a photo that passed is sent to the app for another member's row. So
 * every tap first says, in the alert's message (`mypage.avatar.notice`),
 * that the photo is shown to other members and that an inappropriate one
 * cannot be used, before the photo library opens: the app used to show the
 * photo to its owner only, and a player choosing one here would otherwise
 * not know it becomes public. The alert is shown even with no avatar set,
 * where it offers only choosing and cancelling, for the same reason.
 *
 * `avatarUrl` is the account's; a change is saved straight away and the
 * account re-read, so the picture shown is always the stored one.
 */
export function AvatarPicker({
  avatarUrl,
}: {
  avatarUrl: string | null | undefined;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);

  const showError = (code: string) => {
    // mypage.avatar.errors.{offline,rateLimited,tooLarge,invalidFile,banned,rejected,checkUnavailable,generic}
    Alert.alert(t(`mypage.avatar.errors.${ERROR_KEYS[code] ?? "generic"}`));
  };

  const run = async (action: () => Promise<string | null>) => {
    setBusy(true);
    try {
      const code = await action();
      if (code === null) await refreshAccount();
      else if (code !== "cancelled") showError(code);
    } catch {
      // The picker or the re-encode failed on the device (an unreadable
      // photo, an iCloud original that would not download).
      showError("invalid_file_type");
    } finally {
      setBusy(false);
    }
  };

  const choose = () =>
    void run(async () => {
      const result = await pickAndUploadAvatar();
      return "error" in result ? result.error : null;
    });

  const remove = () => void run(removeAvatar);

  const handlePress = () => {
    if (busy) return;
    const chooseButton: AlertButton = {
      text: t("mypage.avatar.choose"),
      onPress: choose,
    };
    const removeButtons: AlertButton[] = avatarUrl
      ? [
          {
            text: t("mypage.avatar.remove"),
            style: "destructive",
            // Choosing the destructive row of this alert is the
            // confirmation: a second alert asking the same thing would be
            // a double check.
            onPress: remove,
          },
        ]
      : [];
    const cancelButton: AlertButton = {
      text: t("common.cancel"),
      style: "cancel",
    };
    // Android's alert places buttons by their position in the array, not
    // by `style`: the last is the positive (rightmost) button, the one
    // before it the negative, and with three the first goes to the far
    // left as the neutral one. Listed as on iOS, Cancel would land where
    // Android puts the confirming action, so Android gets remove (if any),
    // cancel, choose. iOS reads `style: "cancel"` and places that button
    // itself, so its order stays as written. A bottom sheet of choices
    // instead of an alert was not taken: it would change how the remove
    // row confirms itself (above), which is beyond a button order fix.
    const buttons =
      Platform.OS === "android"
        ? [...removeButtons, cancelButton, chooseButton]
        : [chooseButton, ...removeButtons, cancelButton];
    Alert.alert(t("mypage.avatar.title"), t("mypage.avatar.notice"), buttons);
  };

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={t(
        avatarUrl ? "mypage.avatar.change" : "mypage.avatar.add",
      )}
      accessibilityState={{ busy }}
      testID="mypage-avatar"
    >
      {({ pressed }) => (
        <View
          style={[
            styles.circle,
            { backgroundColor: pressed ? colors.muted : colors.background },
          ]}
        >
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={styles.image} />
          ) : (
            <Ionicons
              name="person"
              size={SIZE * 0.55}
              color={colors.mutedForeground}
            />
          )}
          {busy ? (
            <View style={[styles.overlay, { backgroundColor: colors.page }]}>
              <ActivityIndicator />
            </View>
          ) : (
            <View
              style={[
                styles.badge,
                { backgroundColor: colors.primary, borderColor: colors.page },
              ]}
            >
              <Ionicons
                name={avatarUrl ? "pencil" : "add"}
                size={12}
                color={colors.primaryForeground}
              />
            </View>
          )}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circle: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  image: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    opacity: 0.7,
  },
  badge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
