import Ionicons from "@react-native-vector-icons/ionicons";
import {
  Pressable,
  Text,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useTranslation } from "react-i18next";

import { useTheme } from "../../theme";

type Props = {
  readonly liked: boolean;
  readonly likeCount: number;
  readonly onPress: () => void;
  readonly testID: string;
  /**
   * The button's box. The caller's own, so the heart has the shape of the
   * buttons beside it.
   */
  readonly style: StyleProp<ViewStyle>;
  readonly countStyle: StyleProp<TextStyle>;
  /**
   * `pill` (the default) lies on a tint once liked, and always shows its
   * count. `plain`, the timeline's, is the web's heart: larger, on no tint,
   * coloured by itself alone, and with no count while there is none.
   */
  readonly appearance?: "pill" | "plain";
};

/**
 * The heart and its count under a comment, a post or an event of the
 * timeline: filled, and on a tint, once the viewer has liked it. It holds no
 * state; `useLikePress` does what a press asks for.
 */
export function LikePill({
  liked,
  likeCount,
  onPress,
  testID,
  style,
  countStyle,
  appearance = "pill",
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const plain = appearance === "plain";
  const tint = liked ? colors.like : colors.mutedForeground;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t(
        liked ? "likes.unlikeWithCount" : "likes.likeWithCount",
        { count: likeCount },
      )}
      accessibilityState={{ selected: liked }}
      testID={testID}
      style={({ pressed }) => [
        style,
        {
          backgroundColor:
            pressed || (liked && !plain) ? colors.likeTint : "transparent",
        },
      ]}
    >
      <Ionicons
        name={liked ? "heart" : "heart-outline"}
        size={plain ? 20 : 18}
        color={tint}
      />
      {plain && likeCount === 0 ? null : (
        <Text
          style={[countStyle, { color: plain ? colors.mutedForeground : tint }]}
        >
          {likeCount}
        </Text>
      )}
    </Pressable>
  );
}
