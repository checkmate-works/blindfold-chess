import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";

import {
  borderRadius,
  fontSize,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { LikePill } from "../likes/LikePill";
import { ACTIVITY_GLYPH } from "./ActivityCard";

/**
 * The footer of a timeline item, as on the web: the heart and, where the
 * content takes them, the comments, which open its page; a count is drawn
 * only when there is something to count. Each is a full touch target by its
 * own size, so the two stand a little further apart than on the web and no
 * hitSlop reaches into a neighbour.
 */
export function TimelineActions({
  heart,
  comments,
}: {
  readonly heart: {
    readonly liked: boolean;
    readonly likeCount: number;
    readonly onPress: () => void;
    readonly testID: string;
  };
  readonly comments?: {
    readonly count: number;
    readonly accessibilityLabel: string;
    readonly onPress: () => void;
    readonly testID: string;
  };
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.actions} pointerEvents="box-none">
      <LikePill
        {...heart}
        appearance="plain"
        style={styles.action}
        countStyle={styles.count}
      />
      {comments ? (
        <Pressable
          onPress={comments.onPress}
          accessibilityRole="button"
          accessibilityLabel={comments.accessibilityLabel}
          testID={comments.testID}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: pressed ? colors.muted : "transparent" },
          ]}
        >
          <Ionicons
            name="chatbubble-outline"
            size={ACTIVITY_GLYPH}
            color={colors.mutedForeground}
          />
          {comments.count > 0 ? (
            <Text style={[styles.count, { color: colors.mutedForeground }]}>
              {comments.count}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

/** What brings a lone glyph's button to a touch target's width. */
const ACTION_PADDING = (touchTarget.actionSize - ACTIVITY_GLYPH) / 2;

const styles = StyleSheet.create({
  // Pulled out by the buttons' own padding, so that the heart's glyph, not
  // its unseen box, starts where the text above it does.
  actions: {
    flexDirection: "row",
    alignItems: "center",
    marginLeft: -ACTION_PADDING,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: touchTarget.actionSize,
    paddingHorizontal: ACTION_PADDING,
    borderRadius: borderRadius.full,
  },
  count: {
    fontSize: fontSize.md,
    lineHeight: 24,
    fontVariant: ["tabular-nums"],
  },
});
