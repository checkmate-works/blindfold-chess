import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type ReturnKeyTypeOptions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import { useTranslation } from "react-i18next";

import { spacing, touchTarget, useTheme } from "../theme";

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  /** What a screen reader calls the field; the placeholder when absent. */
  accessibilityLabel?: string;
  returnKeyType?: ReturnKeyTypeOptions;
  testID?: string;
  /**
   * The field's own box as the screen draws it: fill, border, corner
   * radius, padding and text size. Margins are moved to the wrapper so that
   * the Android clear button spans exactly the drawn box.
   */
  style?: StyleProp<TextStyle>;
};

/** Margin keys, the only part of `style` that lays the field out among its siblings. */
const MARGIN_KEYS = [
  "margin",
  "marginTop",
  "marginBottom",
  "marginLeft",
  "marginRight",
  "marginStart",
  "marginEnd",
  "marginVertical",
  "marginHorizontal",
] as const;

/** The clear button's width; the field's text keeps clear of it on the right. */
const CLEAR_BUTTON_WIDTH = touchTarget.actionSize;
const CLEAR_ICON_SIZE = 20;
/**
 * How far the clear button's touch area reaches above and below the field.
 * The shortest search box (16pt text, 10pt padding above and below) is about
 * 40dp tall, so this brings the touch area past the 48dp minimum; nothing
 * else is tappable right above or below a search box.
 */
const CLEAR_BUTTON_VERTICAL_SLOP = spacing.sm;

function splitMargins(style: StyleProp<TextStyle>): {
  margins: ViewStyle;
  box: TextStyle;
} {
  const flat: TextStyle = { ...StyleSheet.flatten(style) };
  const margins: Record<string, unknown> = {};
  for (const key of MARGIN_KEYS) {
    if (flat[key] !== undefined) {
      margins[key] = flat[key];
      delete flat[key];
    }
  }
  return { margins: margins as ViewStyle, box: flat };
}

/**
 * Search Field (検索欄)
 *
 * The one search box of the app (the glossary, the licences, the country
 * picker), with a way to empty it on both platforms.
 *
 * iOS draws its own clear button inside a text field when asked through
 * `clearButtonMode`, and the app uses it: where the platform has a part,
 * the app takes the platform's part rather than drawing a look-alike, and
 * a second, hand-drawn × beside it would show two. Android has no such
 * button and ignores `clearButtonMode`, so there the field draws one: a
 * `close-circle` at the right end, shown only while there is text, that
 * empties the field when pressed. It is as wide as the 48dp touch target and
 * reaches past the field's top and bottom edges (`hitSlop`) to make up the
 * height of the shorter boxes.
 *
 * Each screen keeps its own look of the box (fill, border, padding, text
 * size), passed in `style`, because the boxes sit on different surfaces: a
 * page's sunken fill in the glossary and the licences, a bordered field in
 * the country sheet. The part owns what every search box shares: no
 * capitalisation or autocorrection (names and terms, not sentences), the
 * text and placeholder colours, and no Android underline.
 *
 * Written by hand at each screen, the box came out iOS-only three times,
 * which is why `clearButtonMode` is banned outside this file
 * (`ban/one-platform-props`).
 */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  returnKeyType = "search",
  testID,
  style,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { margins, box } = splitMargins(style);
  const drawsClearButton = Platform.OS === "android" && value !== "";

  return (
    <View style={[styles.wrapper, margins]}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.mutedForeground}
        accessibilityLabel={accessibilityLabel ?? placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType={returnKeyType}
        underlineColorAndroid="transparent"
        testID={testID}
        style={[
          { color: colors.foreground },
          box,
          drawsClearButton && { paddingRight: CLEAR_BUTTON_WIDTH },
        ]}
      />
      {drawsClearButton ? (
        <Pressable
          onPress={() => onChangeText("")}
          accessibilityRole="button"
          accessibilityLabel={t("common.clearText")}
          hitSlop={{
            top: CLEAR_BUTTON_VERTICAL_SLOP,
            bottom: CLEAR_BUTTON_VERTICAL_SLOP,
          }}
          testID={testID ? `${testID}-clear` : undefined}
          style={styles.clearButton}
        >
          <Ionicons
            name="close-circle"
            size={CLEAR_ICON_SIZE}
            color={colors.mutedForeground}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    justifyContent: "center",
  },
  clearButton: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    width: CLEAR_BUTTON_WIDTH,
    alignItems: "center",
    justifyContent: "center",
  },
});
