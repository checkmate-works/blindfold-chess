import { StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";

import { useAuth } from "../../auth/use-auth";
import { formatTimelineAge } from "../../lib/format-timeline-age";
import { memberName } from "../../lib/member-name";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";
import { ActivityAuthor, ActivityCard } from "../feed/ActivityCard";
import { PositionThumbnail } from "../feed/ActivityThumbnail";
import { TimelineActions } from "../feed/TimelineActions";
import { problemPage } from "../problem-detail/problem-page";
import type { OwnProblemKind } from "../own-problems/own-problems-api";
import type { CatalogProblem } from "./problem-catalog-api";

/**
 * One problem of the list of what members submitted, drawn as the web's
 * `/practice/puzzle` and `/practice/position-memory` draw it
 * (`CatalogListCard`): the position at the
 * leading edge, and beside it the author, how long ago it was submitted, the
 * title, two lines of the description, and the heart and the comments under
 * a line. The frame and the footer are the home timeline's, whose cards are
 * the web's too.
 *
 * The whole card opens the problem and the name its author's profile. It has
 * no "⋯": the problem's page does, where the report names the problem.
 */
export function ProblemCatalogRow({
  kind,
  problem,
  onLike,
}: {
  readonly kind: OwnProblemKind;
  readonly problem: CatalogProblem;
  readonly onLike: (problem: CatalogProblem) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const { account } = useAuth();
  const { id, title, description, author, self, commentCount } = problem;
  const testID = `${kind === "puzzle" ? "puzzle" : "memory-position"}-${id}`;

  const name = self
    ? (account?.username ?? t("leaderboard.you"))
    : author
      ? memberName(author)
      : t("leaderboard.anonymous");
  const time = [
    formatTimelineAge(t, problem.createdAt),
    ...(self && !problem.checked ? [t("topicComments.inReview")] : []),
  ].join(" · ");
  const open = () => router.push(problemPage(kind, id, title));

  return (
    <ActivityCard
      thumbnail={<PositionThumbnail fen={problem.fen} />}
      author={
        <ActivityAuthor
          username={author?.username ?? null}
          name={name}
          avatarUrl={self ? account?.avatarUrl : author?.avatarUrl}
          testID={`${testID}-author`}
        />
      }
      footer={
        <TimelineActions
          heart={{
            liked: problem.liked,
            likeCount: problem.likeCount,
            onPress: () => onLike(problem),
            testID: `${testID}-like`,
          }}
          comments={{
            count: commentCount,
            accessibilityLabel: t("sharedGames.list.comments", {
              count: commentCount,
            }),
            onPress: open,
            testID: `${testID}-comments`,
          }}
        />
      }
      onPress={open}
      accessibilityLabel={[
        title,
        // In a position to remember the side to move only turns the board.
        kind === "memoryPosition"
          ? ""
          : isBlackToMoveFromFen(problem.fen)
            ? t("puzzle.blackToMove")
            : t("puzzle.whiteToMove"),
        name,
        time,
        description ?? "",
      ]
        .filter((part) => part !== "")
        .join(", ")}
      openTestID={testID}
    >
      <Text style={[styles.time, { color: colors.mutedForeground }]}>
        {time}
      </Text>
      <Text
        style={[styles.title, { color: colors.foreground }]}
        numberOfLines={2}
      >
        {title}
      </Text>
      {description ? (
        // Plain text on purpose: no Markdown, no link detection.
        <Text
          style={[styles.description, { color: colors.mutedForeground }]}
          numberOfLines={2}
        >
          {description}
        </Text>
      ) : null}
    </ActivityCard>
  );
}

const styles = StyleSheet.create({
  time: {
    fontSize: fontSize.xs,
    lineHeight: 16,
  },
  title: {
    marginTop: spacing.xs,
    fontSize: fontSize.md,
    lineHeight: 24,
    fontWeight: fontWeight.medium,
  },
  description: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
