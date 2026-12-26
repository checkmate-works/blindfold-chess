import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { fontSize, spacing, useTheme } from "../theme";

/**
 * What a screen shows in the middle in place of its content: the one line
 * that says why there is none (the record is gone, it could not be read),
 * or, while `message` is null, the spinner of a first read.
 */
export function ScreenMessage({
  message,
  testID,
}: {
  message: string | null;
  /** On the line of text; the spinner has none. */
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.center}>
      {message === null ? (
        <ActivityIndicator size="large" color={colors.primary} />
      ) : (
        <Text
          style={[styles.message, { color: colors.foreground }]}
          testID={testID}
        >
          {message}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  message: {
    fontSize: fontSize.md,
    textAlign: "center",
  },
});
