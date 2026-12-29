import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { MobileLeaderboardPlayer } from "@blindfold-chess/features/mobile-api";

import { viewerAvatarUrl } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import { MemberAvatar } from "../../components/MemberAvatar";
import { MoreButton } from "../../components/MoreButton";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import type { ModeratedPlayer } from "../moderation";
import { MemberLink } from "./MemberLink";

/**
 * The author on the page of something a member published (a game, a chunk):
 * their avatar and name, which open their profile, the date under the name,
 * and "⋯" for Report and Block. The report names what they published, not
 * the member, so that the moderators get its text.
 *
 * On the viewer's own page (`author` is `null`) it shows their own avatar and
 * leads nowhere, and its "⋯" is `ownMenu`: what they can do with it.
 *
 * `testID` names the two buttons `<testID>-author` and `<testID>-actions`:
 * `chunk-author`, `chunk-actions`, `shared-game-author` and
 * `shared-game-actions`.
 */
export function DetailAuthorLine({
  author,
  name,
  date,
  reportTarget,
  onActions,
  ownMenu,
  testID,
}: {
  /** The other member who published it; `null` for the viewer. */
  readonly author: MobileLeaderboardPlayer | null;
  /** The name to show, the viewer's own included. */
  readonly name: string;
  /** The date as it is shown. */
  readonly date: string;
  /** What a report made from this line names. */
  readonly reportTarget: NonNullable<ModeratedPlayer["reportTarget"]>;
  /** "⋯" was pressed: open the sheet with Report and Block for this member. */
  readonly onActions: (player: ModeratedPlayer) => void;
  /** The "⋯" of what the viewer published, with its sheet (`OwnContentMenu`). */
  readonly ownMenu: ReactNode;
  readonly testID: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const avatarUrl = author ? author.avatarUrl : viewerAvatarUrl(auth);

  return (
    <View style={styles.line}>
      <MemberLink
        username={author ? author.username : null}
        name={name}
        accessibilityLabel={`${name}, ${date}`}
        style={styles.author}
        testID={author ? `${testID}-author` : undefined}
      >
        {/* Keyed by the URL so that a new picture gets another try after an
            earlier one failed to load. */}
        <MemberAvatar
          key={avatarUrl ?? ""}
          url={avatarUrl}
          size={AVATAR_SIZE}
        />
        <View style={styles.text}>
          <Text
            style={[styles.name, { color: colors.foreground }]}
            numberOfLines={2}
          >
            {name}
          </Text>
          <Text style={[styles.date, { color: colors.mutedForeground }]}>
            {date}
          </Text>
        </View>
      </MemberLink>
      {author ? (
        <MoreButton
          onPress={() =>
            onActions({ userId: author.userId, name, reportTarget })
          }
          accessibilityLabel={t("leaderboard.actionsFor", { name })}
          testID={`${testID}-actions`}
        />
      ) : (
        ownMenu
      )}
    </View>
  );
}

const AVATAR_SIZE = 32;

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
  },
  // The avatar, name and date: one button that opens the author's profile.
  author: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
    borderRadius: borderRadius.md,
  },
  text: {
    flexShrink: 1,
  },
  name: {
    fontSize: fontSize.md,
    lineHeight: 20,
    fontWeight: fontWeight.medium,
  },
  date: {
    fontSize: fontSize.sm,
    lineHeight: 18,
  },
});
