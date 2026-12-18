import { StyleSheet, View } from "react-native";

import { useTheme } from "../theme";

type PageDotsProps = {
  /** How many pages there are; one dot each. */
  count: number;
  /** The page shown, from 0. */
  index: number;
  /**
   * What a screen reader says for the row ("2 of 4"). Without it the dots
   * are hidden from accessibility services: a row next to a title that
   * already changes with the page says nothing new.
   */
  accessibilityLabel?: string;
  testID?: string;
};

/**
 * Where the reader is in a short run of pages (the introduction's slides, a
 * help sheet's pages): one dot per page, the current one filled in
 * `primary` and the rest in the border grey.
 *
 * @description
 * Dots rather than "2 / 4" in text: the count is small and fixed, the dots
 * show it at a glance without being read, and the row takes the same
 * height on every page in every language.
 *
 * Dots go only under pages a sideways swipe turns. Every app's pager draws
 * them, so players read them as "swipe me", and the introduction teaches
 * that first; dots over pages that only buttons turn promise a gesture that
 * does nothing. Pages that cannot be swiped count in text instead (the rank
 * guides' "3 / 8"). So does a run of more than about ten, even when a swipe
 * turns it (the move-input practice's "3 / 11"): Apple's HIG on page
 * controls notes that more than about 10 dots are hard to count at a
 * glance.
 */
export function PageDots({
  count,
  index,
  accessibilityLabel,
  testID,
}: PageDotsProps) {
  const { colors } = useTheme();
  const labelled = accessibilityLabel !== undefined;
  return (
    <View
      testID={testID}
      accessible={labelled}
      accessibilityRole={labelled ? "progressbar" : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={!labelled}
      importantForAccessibility={labelled ? "yes" : "no-hide-descendants"}
      style={styles.dots}
    >
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={[
            styles.dot,
            { backgroundColor: i === index ? colors.primary : colors.border },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
});
