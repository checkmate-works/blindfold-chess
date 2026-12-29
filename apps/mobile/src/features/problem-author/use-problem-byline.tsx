import { useCallback, useRef, useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";

import { hasUsername, viewerAvatarUrl } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import { MemberAvatar } from "../../components/MemberAvatar";
import { MoreButton } from "../../components/MoreButton";
import { SkeletonBlock, SkeletonText } from "../../components/Skeleton";
import { memberName } from "../../lib/member-name";
import {
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { LikeToggle } from "../likes/LikeButton";
import { MemberLink } from "../members/MemberLink";
import type { ModeratedPlayer } from "../moderation";
import type { LikeTarget } from "../likes/likes-api";
import {
  fetchProblemAuthor,
  problemAuthorPath,
  type AuthoredProblem,
  type ProblemAuthor,
} from "./problem-author-api";

/**
 * The line under the board of a problem's page: who wrote it, on the left,
 * and the heart with the like count and "⋯", on the right (the web's author
 * and like under a puzzle's board).
 *
 * @description
 * The author is shown under the rules of every place the app shows another
 * member:
 *
 * - Only a signed-in member with a username is shown an author. Anyone else
 *   could neither report nor block the member, so the author is not even
 *   asked for and the line holds the heart alone.
 * - The server answers with no one for a member either side has blocked
 *   (also for a private profile, a deleted or a suspended account). A
 *   featured problem stays: it is in the app because an operator featured
 *   it.
 * - "⋯" opens Report and Block. The title and the description on the page are
 *   the member's text, so the report names the problem and the moderators
 *   get that text; Block is on the author.
 *
 * Of the member the line draws the display name (or the username when
 * there is none) and the avatar, and nothing else: those are what pass a
 * check when they are written, and the server sends an avatar only once its
 * image check passed it (`MemberAvatar` draws the placeholder otherwise).
 * The viewer's own problem says "You" beside the account's own avatar, which
 * is the viewer's own content and shown to them checked or not.
 *
 * On the viewer's own problem the "⋯" is `ownMenu` instead, the page's menu
 * with Edit and Delete (`OwnProblemMenu`).
 *
 * `isOwn` is for the page's section that only the author is offered, the
 * pattern suggestions sent for the problem (`OwnProblemSection`).
 * `pendingEditRequests` is the count that section
 * shows, and for any other member whether they have a suggestion of their
 * own waiting; it is `null` for a viewer who is not shown members, who can
 * neither send a suggestion nor read one.
 *
 * The line is at least a touch target tall from the first frame, with or
 * without an author, and the heart is pinned to its right end, so the
 * author arriving (a skeleton of its shape until then) moves nothing. The
 * author is read again whenever the page regains the focus, and that is how
 * a block made on the profile shows here: the server then answers with no
 * one, and after an Undo with the author again. The profile stays open after
 * a block and says "Blocked" itself.
 */
export function useProblemByline(
  problem: AuthoredProblem | null,
  /** The like count the problem's page came with (`MobileLikeCount`). */
  likeCount: number | undefined,
  /** "⋯" was pressed: open the sheet with Report and Block. */
  onActions: (player: ModeratedPlayer) => void,
  /** The "⋯" of the viewer's own problem, with its sheet. */
  ownMenu: ReactNode,
): {
  row: ReactNode;
  /** The viewer wrote the problem; false until the author has loaded. */
  isOwn: boolean;
  /** The other member who wrote it; null until loaded, or when not named. */
  authorId: string | null;
  /** Null until loaded, and for a viewer who is not shown members. */
  pendingEditRequests: number | null;
} {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const mayMeetMembers = hasUsername(auth);
  const viewerId = auth.status === "signedIn" ? auth.account?.userId : null;
  const selfAvatarUrl = viewerAvatarUrl(auth);

  // What was asked for (the route and the viewer) and its answer; an answer
  // for another problem or another account is not this line's.
  const request =
    problem && mayMeetMembers
      ? `${problemAuthorPath(problem)}|${viewerId ?? ""}`
      : null;
  const [answer, setAnswer] = useState<{
    request: string;
    author: ProblemAuthor | null;
  } | null>(null);
  const problemRef = useRef(problem);
  problemRef.current = problem;

  useFocusEffect(
    useCallback(() => {
      const asked = problemRef.current;
      if (request === null || asked === null) return;
      let active = true;
      void fetchProblemAuthor(asked).then((author) => {
        if (active) setAnswer({ request, author });
      });
      return () => {
        active = false;
      };
    }, [request]),
  );

  const loading = request !== null && answer?.request !== request;
  const author =
    request !== null && answer?.request === request ? answer.author : null;
  const player = author?.player ?? null;
  const name = player
    ? memberName(player)
    : author?.self
      ? t("leaderboard.you")
      : null;
  const avatarUrl = player ? player.avatarUrl : selfAvatarUrl;

  const likeTarget: LikeTarget | null = problem;

  const row = (
    <View style={styles.row}>
      {loading ? (
        <View style={styles.author}>
          <SkeletonBlock
            width={AVATAR_SIZE}
            height={AVATAR_SIZE}
            radius={AVATAR_SIZE / 2}
          />
          <SkeletonText width={120} lineHeight={NAME_LINE} />
        </View>
      ) : name !== null ? (
        <MemberLink
          username={player ? player.username : null}
          name={name}
          style={styles.author}
          accessibilityLabel={t("problemAuthor.label", { name })}
          testID="problem-author"
        >
          <MemberAvatar
            key={avatarUrl ?? ""}
            url={avatarUrl}
            size={AVATAR_SIZE}
            testID="problem-author-avatar"
          />
          <Text
            style={[styles.name, { color: colors.foreground }]}
            numberOfLines={2}
          >
            {name}
          </Text>
        </MemberLink>
      ) : null}
      <View style={styles.like}>
        {likeTarget ? (
          <LikeToggle
            target={likeTarget}
            likeCount={likeCount}
            testID="problem-like"
          />
        ) : null}
      </View>
      {problem && player && name !== null ? (
        <MoreButton
          onPress={() =>
            onActions({
              userId: player.userId,
              name,
              reportTarget: { targetType: "position", targetId: problem.id },
            })
          }
          accessibilityLabel={t("leaderboard.actionsFor", { name })}
          testID="problem-actions"
        />
      ) : author?.self ? (
        ownMenu
      ) : null}
    </View>
  );

  return {
    row,
    isOwn: author?.self ?? false,
    authorId: player?.userId ?? null,
    pendingEditRequests: author?.pendingEditRequests ?? null,
  };
}

/** A leaderboard row's avatar and name sizes: the same member, drawn alike. */
const AVATAR_SIZE = 32;
const NAME_LINE = 20;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: touchTarget.actionSize,
  },
  // Shrinks before the heart does: a long name wraps onto a second line. The
  // avatar and one line of name are shorter than a touch target, so the link
  // takes the target's height itself.
  author: {
    minHeight: touchTarget.actionSize,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  name: {
    flexShrink: 1,
    fontSize: fontSize.md,
    lineHeight: NAME_LINE,
    fontWeight: fontWeight.medium,
  },
  // Takes the room the author leaves and keeps the heart at the right end.
  like: {
    flexGrow: 1,
    alignItems: "flex-end",
    paddingLeft: spacing.sm,
  },
});
