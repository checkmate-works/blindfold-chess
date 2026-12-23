import { useEffect, useRef, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Animated,
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { borderRadius, useTheme } from "../theme";
import { ListSection } from "./List";

/**
 * The pulse every skeleton on screen shares, so blocks drawn at different
 * moments still breathe together instead of flickering out of step. It runs
 * while at least one block is mounted and stops when the last one goes.
 */
const pulse = new Animated.Value(1);
let mounted = 0;
let loop: Animated.CompositeAnimation | undefined;

function startPulse() {
  mounted += 1;
  if (mounted > 1) return;
  void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
    // The last block may have gone, or another start won, while this read.
    if (reduce || mounted === 0 || loop) return;
    loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
  });
}

function stopPulse() {
  mounted -= 1;
  if (mounted > 0) return;
  loop?.stop();
  loop = undefined;
  pulse.setValue(1);
}

/**
 * A grey placeholder of the size the real content will take, drawn while it
 * loads so that the content arrives in place instead of pushing what is below
 * it down. It slowly pulses, unless the system asks for reduced motion.
 *
 * It is hidden from screen readers: the placeholder says nothing, and the
 * screen reader only needs to hear the content once it is there.
 */
export function SkeletonBlock({
  width = "100%",
  height,
  radius = borderRadius.sm,
  style,
}: {
  width?: DimensionValue;
  height: DimensionValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const started = useRef(false);

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      startPulse();
    }
    return () => {
      started.current = false;
      stopPulse();
    };
  }, []);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: colors.muted,
          opacity: pulse,
        },
        style,
      ]}
    />
  );
}

/**
 * One line of text as a skeleton: a block the height of the text's glyphs,
 * centred in the line's height, so a column of these takes the room the
 * lines will.
 */
export function SkeletonText({
  width,
  lineHeight,
  style,
}: {
  width: DimensionValue;
  /** The line height of the text it stands for. */
  lineHeight: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ height: lineHeight, justifyContent: "center" }, style]}>
      <SkeletonBlock width={width} height={Math.round(lineHeight * 0.6)} />
    </View>
  );
}

/** The title and subtitle widths of successive rows, so they do not all match. */
const ROW_WIDTHS: readonly (readonly [DimensionValue, DimensionValue])[] = [
  ["62%", "38%"],
  ["48%", "30%"],
  ["70%", "44%"],
  ["55%", "34%"],
];

/**
 * `ListRow`'s line heights: the 15pt title and the 13pt subtitle (line
 * height 18) with the row's 2pt gap, as React Native lays them out.
 */
const ROW_TITLE_LINE = 20;
const ROW_SUBTITLE_LINE = 18;

/** The line height of a `ListRow`'s `footnote`, and of its placeholder. */
export const LIST_FOOTNOTE_LINE = 18;

/**
 * One placeholder row for a `ListSection`: `ListRow`'s padding and minimum
 * height, a title bar, and optionally a subtitle bar, a footnote bar and a
 * leading square.
 * `index` varies the bars' widths from row to row.
 */
export function SkeletonListRow({
  index = 0,
  subtitle = false,
  footnote = false,
  leadingSize,
}: {
  index?: number;
  subtitle?: boolean;
  footnote?: boolean;
  leadingSize?: number;
}) {
  const [titleWidth, subtitleWidth] = ROW_WIDTHS[index % ROW_WIDTHS.length];
  return (
    <View style={styles.row}>
      {leadingSize !== undefined && (
        <SkeletonBlock
          width={leadingSize}
          height={leadingSize}
          radius={borderRadius.md}
        />
      )}
      <View style={styles.texts}>
        <SkeletonText width={titleWidth} lineHeight={ROW_TITLE_LINE} />
        {subtitle && (
          <SkeletonText width={subtitleWidth} lineHeight={ROW_SUBTITLE_LINE} />
        )}
        {footnote && (
          <SkeletonText width={72} lineHeight={LIST_FOOTNOTE_LINE} />
        )}
      </View>
    </View>
  );
}

/**
 * A `ListSection` of placeholder rows, the shape of the list it stands for:
 * the same panel, the same padding and minimum height as `ListRow`, a title
 * line, and optionally a subtitle line and a leading square (a board
 * thumbnail, an icon).
 *
 * `children` are real rows drawn after the placeholders: the ones that do
 * not wait on the content (a "View all" row), so they are in place already.
 */
export function SkeletonListSection({
  title,
  eyebrow,
  rows,
  subtitle = false,
  footnote = false,
  leadingSize,
  footer,
  collection,
  style,
  children,
}: {
  /** The section's real title: it is known before the rows are. */
  title?: string;
  /** The section's real eyebrow (`ListSection`'s), known like the title. */
  eyebrow?: string;
  rows: number;
  subtitle?: boolean;
  /** The rows have a `footnote` line. */
  footnote?: boolean;
  leadingSize?: number;
  /** The section's real footer, when it does not depend on the rows. */
  footer?: string;
  /** The real section's `collection`, so the placeholder has its columns. */
  collection?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  return (
    <ListSection
      title={title}
      eyebrow={eyebrow}
      footer={footer}
      collection={collection}
      style={style}
    >
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonListRow
          key={i}
          index={i}
          subtitle={subtitle}
          footnote={footnote}
          leadingSize={leadingSize}
        />
      ))}
      {children}
    </ListSection>
  );
}

const styles = StyleSheet.create({
  // ListRow's own row and text-column styles (components/List.tsx).
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 52,
  },
  texts: {
    flex: 1,
    gap: 2,
  },
});
