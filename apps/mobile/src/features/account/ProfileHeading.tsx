import { Children, Fragment, isValidElement } from "react";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import {
  Card,
  SkeletonBlock,
  SkeletonListRow,
  SkeletonText,
} from "../../components";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../theme";
import { LevelProgress } from "./LevelProgress";

/** `AvatarPicker`'s circle and `ListIcon`'s square, in points. */
const AVATAR_SIZE = 64;
export const PROFILE_LIST_ICON_SIZE = 32;

/**
 * Mypage's heading card: the avatar and username over the level bar. Also
 * drawn with made-up values where the app pictures an account (mypage's
 * guest sample, the introduction's account slide).
 *
 * @description
 * `footer` is one or more `ListRow`s laid across the card's bottom edge,
 * each under a separator, as the last rows of a `ListSection` are: who may
 * see the profile, and the web profile link, which shows the username and
 * avatar of this card to other players. They sit with the name and picture
 * they are about rather than among the rows into the player's own records.
 * The card itself takes no tap, since the avatar is already the button
 * that changes the picture.
 */
export function ProfileHeading({
  username,
  email,
  totalExp,
  avatar,
  footer,
}: {
  username: string;
  email?: string;
  totalExp: number;
  avatar: ReactNode;
  footer?: ReactNode;
}) {
  const { colors } = useTheme();
  const footerRows = Children.toArray(footer).filter(isValidElement);
  return (
    <Card style={styles.heading}>
      <View style={styles.identity}>
        {avatar}
        <View style={styles.names}>
          <Text
            style={[styles.username, { color: colors.foreground }]}
            numberOfLines={1}
          >
            {username}
          </Text>
          {email ? (
            <Text
              style={[styles.email, { color: colors.mutedForeground }]}
              numberOfLines={1}
            >
              {email}
            </Text>
          ) : null}
        </View>
      </View>
      <LevelProgress totalExp={totalExp} />
      {footerRows.length > 0 ? (
        <View style={styles.cardFooter}>
          {footerRows.map((row, index) => (
            <Fragment key={row.key ?? index}>
              <View
                style={[
                  styles.separator,
                  { backgroundColor: colors.rowSeparator },
                ]}
              />
              {row}
            </Fragment>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

/**
 * The heading card's placeholder: the avatar's circle, the name, the level
 * bar and the two footer rows (profile visibility, web profile).
 */
export function ProfileHeadingSkeleton() {
  const { colors } = useTheme();
  return (
    <Card style={styles.heading}>
      <View style={styles.identity}>
        <SkeletonBlock
          width={AVATAR_SIZE}
          height={AVATAR_SIZE}
          radius={borderRadius.full}
        />
        <View style={styles.names}>
          <SkeletonText width="50%" lineHeight={24} />
        </View>
      </View>
      <View>
        <SkeletonText width="40%" lineHeight={19} style={styles.levelLine} />
        <SkeletonBlock height={8} radius={borderRadius.full} />
        <SkeletonText
          width="30%"
          lineHeight={16}
          style={styles.levelRemaining}
        />
      </View>
      <View style={styles.cardFooter}>
        <View
          style={[styles.separator, { backgroundColor: colors.rowSeparator }]}
        />
        <SkeletonListRow index={2} leadingSize={PROFILE_LIST_ICON_SIZE} />
        <View
          style={[styles.separator, { backgroundColor: colors.rowSeparator }]}
        />
        <SkeletonListRow index={3} leadingSize={PROFILE_LIST_ICON_SIZE} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  heading: {
    gap: spacing.md,
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  names: {
    flex: 1,
    gap: 2,
  },
  username: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
  },
  email: {
    fontSize: fontSize.sm,
  },
  // Out to the card's edges past its `md` padding, so the separator spans
  // the card and the row's pressed fill reaches its rounded bottom corners
  // (the card's corner less its 1px border).
  cardFooter: {
    marginHorizontal: -spacing.md,
    marginBottom: -spacing.md,
    borderBottomLeftRadius: borderRadius.lg - 1,
    borderBottomRightRadius: borderRadius.lg - 1,
    overflow: "hidden",
  },
  separator: {
    height: 1,
  },
  // LevelProgress's caption and remaining line spacing.
  levelLine: {
    marginBottom: 6,
  },
  levelRemaining: {
    marginTop: spacing.xs,
  },
});
