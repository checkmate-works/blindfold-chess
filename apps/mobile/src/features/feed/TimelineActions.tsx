import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { LikePill } from "../likes/LikePill";

type Heart = {
  readonly liked: boolean;
  readonly likeCount: number;
  readonly onPress: () => void;
  readonly testID: string;
};

/** The heart of a timeline item, wherever the item puts it. */
export function TimelineHeart(props: Heart) {
  return (
    <LikePill {...props} style={styles.action} countStyle={styles.count} />
  );
}

/**
 * The line that ends a timeline item: the heart and, where the content takes
 * them, the comments, which open its page. Each is a full touch target by its
 * own size, so no hitSlop reaches into a neighbour.
 *
 * Without `onPress` the comments are a figure and no button: a problem's are
 * written and read on the web only, and a button would promise them here.
 */
export function TimelineActions({
  heart,
  comments,
}: {
  readonly heart: Heart;
  readonly comments?: {
    readonly count: number;
    readonly accessibilityLabel: string;
    readonly onPress?: () => void;
    readonly testID: string;
  };
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.actions}>
      <TimelineHeart {...heart} />
      {comments ? (
        <Pressable
          onPress={comments.onPress}
          disabled={!comments.onPress}
          accessibilityRole={comments.onPress ? "button" : "text"}
          accessibilityLabel={comments.accessibilityLabel}
          testID={comments.testID}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: pressed ? colors.muted : "transparent" },
          ]}
        >
          <Ionicons
            name="chatbubble-outline"
            size={18}
            color={colors.mutedForeground}
          />
          <Text style={[styles.count, { color: colors.mutedForeground }]}>
            {comments.count}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Pulled out by the buttons' own padding, so that the heart's glyph, not
  // its unseen box, starts where the text above it does.
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    marginLeft: -spacing.sm,
    marginTop: spacing.xs,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    minHeight: touchTarget.actionSize,
    minWidth: touchTarget.actionSize,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.full,
  },
  count: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    fontVariant: ["tabular-nums"],
  },
});
