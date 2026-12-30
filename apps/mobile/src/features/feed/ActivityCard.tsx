import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MemberAvatar } from "../../components/MemberAvatar";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
  withAlpha,
} from "../../theme";
import { MemberLink } from "../members/MemberLink";

/** The side of the square at a card's leading edge (the web's `w-20`). */
export const ACTIVITY_THUMBNAIL = 80;

/** The author's avatar in a card. */
export const ACTIVITY_AVATAR = 32;

/** The glyphs in a card's footer. */
export const ACTIVITY_GLYPH = 20;

/**
 * How far a touch target stands out above and below what is drawn in it.
 * The card takes this room out of its own padding and gaps, so the text and
 * the glyphs stand where the web has them while every button keeps its size.
 */
const overhang = (drawn: number) => (touchTarget.actionSize - drawn) / 2;

/**
 * The frame of a timeline item, the web's `ActivityCard` at a phone's width:
 * a square thumbnail at the leading edge and, in one column beside it, the
 * author, how long ago, what they did, and the footer under a line. It draws
 * no panel: the list puts a line between the cards.
 *
 * @description
 * The whole card opens what it is about, as the web's stretched link does:
 * one button fills it from behind, and the pictures and texts over it let
 * every touch through (`pointerEvents="none"`). The author and the footer's
 * buttons lie on top as its siblings, never inside it, because VoiceOver
 * reads a button as one element and would not reach a button within it.
 *
 * For the same reason the texts over an openable card are hidden from the
 * screen reader: `accessibilityLabel` says them all, once. A card with
 * nothing to open (`onPress` absent) has its texts read as they are.
 */
export function ActivityCard({
  thumbnail,
  author,
  footer,
  onPress,
  accessibilityLabel,
  testID,
  openTestID,
  children,
}: {
  /** Left out, the column takes the card's whole width. */
  readonly thumbnail?: ReactNode;
  /** Left out on a list of one member's, where every card would repeat them. */
  readonly author?: ReactNode;
  readonly footer?: ReactNode;
  readonly onPress?: () => void;
  /** Everything the card says, for the button that opens it. */
  readonly accessibilityLabel?: string;
  readonly testID?: string;
  readonly openTestID?: string;
  /** The lines between the author and the footer, 4pt apart. */
  readonly children: ReactNode;
}) {
  const { colors } = useTheme();
  const hiddenWhenOpenable = onPress
    ? ({
        accessibilityElementsHidden: true,
        importantForAccessibility: "no-hide-descendants",
      } as const)
    : null;
  return (
    <View style={styles.card} testID={testID}>
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          testID={openTestID}
          style={({ pressed }) => [
            StyleSheet.absoluteFill,
            // Half strength, or it would swallow the tiles and the badges,
            // which are drawn in the same colour.
            pressed && { backgroundColor: withAlpha(colors.muted, 0.5) },
          ]}
        />
      ) : null}
      {thumbnail ? (
        <View
          style={styles.thumbnail}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {thumbnail}
        </View>
      ) : null}
      <View
        style={[
          styles.column,
          author ? null : styles.withoutAuthor,
          footer ? styles.beforeFooterEdge : null,
        ]}
        pointerEvents="box-none"
      >
        {author}
        <View
          style={[styles.body, author ? styles.underAuthor : null]}
          pointerEvents="none"
          {...hiddenWhenOpenable}
        >
          {children}
        </View>
        {footer ? (
          <View
            style={[styles.footer, { borderTopColor: colors.border }]}
            pointerEvents="box-none"
          >
            {footer}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The author's line of a card: a small avatar and the name, one button that
 * opens the profile. Only as wide as the name, so that the room beside it
 * opens the card. On the viewer's own item (`username` null) it links nowhere
 * and lets touches through, so that a tap on the name opens the card too.
 */
export function ActivityAuthor({
  username,
  name,
  avatarUrl,
  testID,
}: {
  readonly username: string | null;
  readonly name: string;
  readonly avatarUrl: string | null | undefined;
  readonly testID: string;
}) {
  const { colors } = useTheme();
  return (
    <View pointerEvents={username === null ? "none" : "box-none"}>
      <MemberLink
        username={username}
        name={name}
        style={styles.author}
        testID={testID}
      >
        {/* Keyed by the URL so that a new picture gets another try after an
            earlier one failed to load. */}
        <MemberAvatar
          key={avatarUrl ?? ""}
          url={avatarUrl}
          size={ACTIVITY_AVATAR}
        />
        <Text
          style={[styles.name, { color: colors.foreground }]}
          numberOfLines={1}
        >
          {name}
        </Text>
      </MemberLink>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
  },
  thumbnail: {
    width: ACTIVITY_THUMBNAIL,
    height: ACTIVITY_THUMBNAIL,
    marginVertical: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  column: {
    flex: 1,
    paddingTop: spacing.md - overhang(ACTIVITY_AVATAR),
    paddingBottom: spacing.md,
  },
  withoutAuthor: {
    paddingTop: spacing.md,
  },
  beforeFooterEdge: {
    paddingBottom: spacing.md - overhang(ACTIVITY_GLYPH),
  },
  author: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: touchTarget.actionSize,
    borderRadius: borderRadius.md,
  },
  name: {
    flexShrink: 1,
    fontSize: fontSize.md,
    lineHeight: 24,
    fontWeight: fontWeight.medium,
  },
  body: {
    gap: spacing.xs,
  },
  underAuthor: {
    marginTop: spacing.xs - overhang(ACTIVITY_AVATAR),
  },
  footer: {
    marginTop: spacing.md,
    borderTopWidth: 1,
  },
});
