import { useState } from "react";
import Ionicons from "@react-native-vector-icons/ionicons";
import { Image, StyleSheet, View } from "react-native";

import { useTheme } from "../theme";

/**
 * A member's round avatar: the picture at `url`, or the neutral person icon
 * on the muted circle when there is none or it fails to load (a deleted
 * file, no connection), so a member is never drawn with a broken image.
 *
 * `url` is whatever the caller was sent. For another member the server sends
 * one only for an avatar that passed its image check, so the placeholder is
 * also what an unchecked or flagged picture looks like here.
 *
 * Give it `key={url ?? ""}` so that a new picture gets another try after an
 * earlier one failed to load. `testID` names the two states
 * `<testID>-image` and `<testID>-placeholder`.
 */
export function MemberAvatar({
  url,
  size,
  testID,
}: {
  url: string | null | undefined;
  /** The circle's diameter. */
  size: number;
  testID?: string;
}) {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const shape = {
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: colors.muted,
  };
  if (url && !failed) {
    return (
      <Image
        source={{ uri: url }}
        style={[styles.avatar, shape]}
        onError={() => setFailed(true)}
        testID={testID && `${testID}-image`}
      />
    );
  }
  return (
    <View
      style={[styles.avatar, shape]}
      testID={testID && `${testID}-placeholder`}
    >
      <Ionicons
        name="person"
        size={size * 0.55}
        color={colors.mutedForeground}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
});
