import { useEffect } from "react";
import {
  AccessibilityInfo,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { useTheme, borderRadius, spacing } from "../theme";

type Props = {
  message: string;
  testID?: string;
};

/**
 * A form's error that no one field owns: a wrong email-and-password pair,
 * a rate limit, a failed request. Drawn above the form's submit button as
 * a soft red box with an icon, the way native apps set such an error apart
 * from the form, instead of a bare line of red text, which reads as a web
 * page. An error about one field goes under that field instead
 * (`TextField`'s `error` and `hint`), and the caller moves focus there.
 *
 * Neither a snackbar nor an alert: a snackbar sits at the bottom of the
 * screen, under the keyboard the user is typing with, and leaves before the
 * mistake is fixed; an alert has to be dismissed before the field can be
 * touched. The box stays until the user edits the form or submits again.
 *
 * Mount it only while there is an error, and unmount it when a new attempt
 * starts: the message is announced when the box appears, so the same error
 * from a second attempt is announced again. Android reads it through the
 * live region; iOS has no live regions, so VoiceOver is told directly.
 */
export function FormError({ message, testID }: Props) {
  const { colors } = useTheme();

  useEffect(() => {
    if (Platform.OS === "ios") {
      AccessibilityInfo.announceForAccessibility(message);
    }
  }, [message]);

  return (
    <View
      accessible
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      testID={testID}
      style={[styles.box, { backgroundColor: colors.destructiveSoft }]}
    >
      <Ionicons
        name="alert-circle"
        size={20}
        color={colors.destructiveSoftForeground}
      />
      <Text style={[styles.text, { color: colors.destructiveSoftForeground }]}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    borderRadius: borderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  // The 20pt icon sits on the first 20pt line of the text.
  text: {
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 20,
  },
});
