import Ionicons from "@react-native-vector-icons/ionicons";
import type { ReactNode } from "react";
import { StyleSheet, Text } from "react-native";
import type { StyleProp, TextStyle } from "react-native";

import { useTheme } from "../theme";
import { EXTERNAL_LINK_ICON } from "./external-link-icon";

/**
 * A link inside running text that opens a web page: the words in
 * `primary`, underlined, followed by {@link EXTERNAL_LINK_ICON} at the
 * text's size. Nest it in a `Text` (or give it to `Trans` as a component);
 * the words come in as `children`.
 *
 * @description
 * The mark is a nested text in the icon font, so it wraps with the last
 * word instead of sitting on a line of its own, and it is left out of the
 * underline. It is decorative: a screen reader already hears "link".
 */
export function ExternalTextLink({
  children,
  onPress,
  fontSize,
  style,
}: {
  children?: ReactNode;
  onPress: () => void;
  /** The surrounding text's size, so the mark matches it. */
  fontSize: number;
  style?: StyleProp<TextStyle>;
}) {
  const { colors } = useTheme();
  return (
    <Text
      style={[{ color: colors.linkPrimary }, style]}
      onPress={onPress}
      accessibilityRole="link"
    >
      <Text style={styles.words}>{children}</Text>
      {" "}
      <Ionicons
        name={EXTERNAL_LINK_ICON}
        size={fontSize}
        color={colors.linkPrimary}
        accessible={false}
        importantForAccessibility="no"
      />
    </Text>
  );
}

const styles = StyleSheet.create({
  words: {
    textDecorationLine: "underline",
  },
});
