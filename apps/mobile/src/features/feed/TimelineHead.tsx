import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { MemberAvatar } from "../../components/MemberAvatar";
import { formatLocalDate } from "../../lib/format-local-date";
import { formatTimelineAge } from "../../lib/format-timeline-age";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { MemberLink } from "../members/MemberLink";

/** The avatar's diameter in a timeline item. */
export const TIMELINE_AVATAR = 40;

/**
 * Where everything under the head starts: past the avatar, so that the
 * avatars alone stand in the left column and mark where each item begins.
 */
export const TIMELINE_INDENT = TIMELINE_AVATAR + spacing.sm;

/**
 * The head of a timeline item: the avatar, and beside it the name with how
 * long ago, over one line saying what the member did.
 *
 * It is one button that opens the profile (`username` null draws it
 * unlinked, on the viewer's own item). The time is drawn short and read out
 * as the date, since "9m" is not a word to a screen reader.
 */
export function TimelineHead({
  username,
  name,
  avatarUrl,
  createdAt,
  detail,
  testID,
  detailTestID,
}: {
  readonly username: string | null;
  readonly name: string;
  readonly avatarUrl: string | null | undefined;
  readonly createdAt: string;
  readonly detail: string;
  readonly testID: string;
  readonly detailTestID?: string;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const date = formatLocalDate(createdAt, i18n.language);
  return (
    <MemberLink
      username={username}
      name={name}
      accessibilityLabel={`${name}, ${detail}, ${date}`}
      style={styles.head}
      testID={testID}
    >
      {/* Keyed by the URL so that a new picture gets another try after an
          earlier one failed to load. */}
      <MemberAvatar
        key={avatarUrl ?? ""}
        url={avatarUrl}
        size={TIMELINE_AVATAR}
      />
      <View style={styles.texts}>
        <View style={styles.nameLine}>
          <Text
            style={[styles.name, { color: colors.foreground }]}
            numberOfLines={1}
          >
            {name}
          </Text>
          <Text style={[styles.age, { color: colors.mutedForeground }]}>
            {`· ${formatTimelineAge(t, createdAt, i18n.language)}`}
          </Text>
        </View>
        <Text
          style={[styles.detail, { color: colors.mutedForeground }]}
          testID={detailTestID}
        >
          {detail}
        </Text>
      </View>
    </MemberLink>
  );
}

const styles = StyleSheet.create({
  head: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
    borderRadius: borderRadius.md,
  },
  texts: {
    flex: 1,
  },
  nameLine: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: spacing.xs,
  },
  // Gives way to the time, which stays whole beside a long name.
  name: {
    flexShrink: 1,
    fontSize: fontSize.md,
    lineHeight: 22,
    fontWeight: fontWeight.semibold,
  },
  age: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  detail: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
