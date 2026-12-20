import { useCallback, useRef, useState } from "react";
import type { ReactNode } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { MemberAvatar } from "../../components/MemberAvatar";
import { SkeletonBlock, SkeletonText } from "../../components/Skeleton";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { LikeToggle } from "../likes/LikeButton";
import { MemberLink } from "../members/MemberLink";
import type { LikeTarget } from "../likes/likes-api";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../moderation";
import {
  fetchProblemAuthor,
  problemAuthorPath,
  type AuthoredProblem,
  type ProblemAuthor,
} from "./problem-author-api";

/**
 * The line under the board of a featured problem's page: who wrote it, on
 * the left, and the heart with the like count, on the right (the web's
 * author and like under a puzzle's board).
 *
 * @description
 * `row` goes in the page's column and `overlays` (the report-or-block sheet
 * and its snackbar) last in the screen's outermost view, where
 * `ModerationSnackbar` has to be.
 *
 * The author is the second place the app shows another member, after the
 * challenge leaderboards, and follows the same three rules:
 *
 * - Only a signed-in member with a username is shown an author. Anyone else
 *   could neither report nor block the member, so the author is not even
 *   asked for and the line holds the heart alone.
 * - The server answers with no one for a member either side has blocked
 *   (also for a private profile, a deleted or a suspended account). The
 *   problem stays: it is in the app because an operator featured it.
 * - Report and Block are on the line itself, behind a visible "⋯" beside
 *   the name (`PlayerActionsSheet`), as on a leaderboard row. A block takes
 *   the author off the line at once and its Undo puts them back.
 *
 * Of the member the line draws the display name (or the username when
 * there is none) and the avatar, and nothing else: those are what pass a
 * check when they are written, and the server sends an avatar only once its
 * image check passed it (`MemberAvatar` draws the placeholder otherwise).
 * The viewer's own problem says "You" beside the account's own avatar, which
 * is the viewer's own content and shown to them checked or not.
 *
 * The line is as tall as the "⋯" button from the first frame, with or
 * without an author, and the heart is pinned to its right end, so the
 * author arriving (a skeleton of its shape until then) moves nothing. The
 * author is read again whenever the page regains the focus: a block made on
 * a leaderboard meanwhile then shows here too.
 */
export function useProblemByline(
  problem: AuthoredProblem | null,
  /** The like count the problem's page came with (`MobileLikeCount`). */
  likeCount?: number,
): {
  row: ReactNode;
  overlays: ReactNode;
} {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const mayMeetMembers =
    auth.status === "signedIn" && typeof auth.account?.username === "string";
  const viewerId = auth.status === "signedIn" ? auth.account?.userId : null;
  const selfAvatarUrl =
    auth.status === "signedIn" ? auth.account?.avatarUrl : null;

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
  const [blockedId, setBlockedId] = useState<string | null>(null);
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);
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
  const player =
    author?.player && author.player.userId !== blockedId ? author.player : null;
  const name = player
    ? player.displayName || player.username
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
        <>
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
          {player ? (
            <Pressable
              onPress={() => setActionsFor({ userId: player.userId, name })}
              accessibilityRole="button"
              accessibilityLabel={t("leaderboard.actionsFor", { name })}
              testID="problem-author-actions"
              style={({ pressed }) => [
                styles.actions,
                { backgroundColor: pressed ? colors.muted : "transparent" },
              ]}
            >
              <Ionicons
                name="ellipsis-horizontal"
                size={20}
                color={colors.mutedForeground}
              />
            </Pressable>
          ) : null}
        </>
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
    </View>
  );

  const overlays = (
    <>
      <PlayerActionsSheet
        player={actionsFor}
        onClose={() => setActionsFor(null)}
        onBlocked={setBlockedId}
        onUnblocked={() => setBlockedId(null)}
      />
      <ModerationSnackbar />
    </>
  );

  return { row, overlays };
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
  // Shrinks before the heart does: a long name wraps onto a second line.
  author: {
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
  actions: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    borderRadius: borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  // Takes the room the author leaves and keeps the heart at the right end.
  like: {
    flexGrow: 1,
    alignItems: "flex-end",
    paddingLeft: spacing.sm,
  },
});
