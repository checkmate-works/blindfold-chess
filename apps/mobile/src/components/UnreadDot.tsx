import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "../theme";

/**
 * The app's one mark for "unread": a small dot in `colors.destructive`,
 * without a number. The OS's own mark for something unread (an app icon's
 * badge, Mail's unread dot) is red, and the web's notification bell is red
 * too. The dot is not read out: the caller's accessibility label says that
 * something is unread.
 *
 * `style` places the dot (the header bell pins it to the glyph's corner).
 */
export function UnreadDot({
  testID,
  style,
}: {
  readonly testID?: string;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      style={[styles.dot, { backgroundColor: colors.destructive }, style]}
    />
  );
}

const styles = StyleSheet.create({
  dot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
});
