import { StyleSheet, Text } from "react-native";
import type { TFunction } from "i18next";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { BoardThumb, ListRow } from "../../components";
import { memberName } from "../../lib/member-name";
import { borderRadius, fontSize, spacing, useTheme } from "../../theme";
import type { ChunkSummary } from "./chunks-api";

/** The author's name as a chunk draws it: "You" on the viewer's own. */
export function chunkAuthorName(
  t: TFunction,
  chunk: Pick<ChunkSummary, "author">,
): string {
  return chunk.author ? memberName(chunk.author) : t("leaderboard.you");
}

/**
 * "Feedback wanted" or "Published": a chunk's status as the app words it.
 * Never "draft", the server's name for the first: the chunk is already
 * public, and what the status says is that its author is still asking for
 * a better name or description.
 *
 * Produces one of chunks.status.{draft,published}.
 */
export function chunkStatusLabel(
  t: TFunction,
  status: ChunkSummary["status"],
): string {
  return t(`chunks.status.${status}`);
}

/**
 * The mark on the viewer's own chunk or edit request until the server's
 * text check has passed it: until then nobody else is sent it.
 */
export function InReviewBadge({ testID }: { testID?: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Text
      style={[
        styles.badge,
        { color: colors.mutedForeground, borderColor: colors.panelBorder },
      ]}
      maxFontSizeMultiplier={1.5}
      testID={testID}
    >
      {t("chunks.inReview")}
    </Text>
  );
}

/**
 * One chunk in a list: its board, its title, and under it its status and
 * who wrote it. The row opens the chunk's page.
 *
 * @description
 * The title is drawn as plain text, as written. The row shows the author's
 * name and nothing they could be reported for that the page does not show
 * too, so Report and Block are on the page's author line, one tap away, as
 * for a published game's row. The board is the position alone: the arrows
 * and circles are drawn on the page, where the board is large enough to
 * read them.
 *
 * `showAuthor` is `false` where the author is already named above the row
 * (an item of the home timeline): the line under the title is then the
 * status alone.
 */
export function ChunkRow({
  chunk,
  showAuthor = true,
}: {
  chunk: ChunkSummary;
  showAuthor?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const inReview = chunk.self && !chunk.checked;
  const status = chunkStatusLabel(t, chunk.status);
  const subtitle = showAuthor
    ? t("chunks.list.rowDetail", {
        status,
        author: chunkAuthorName(t, chunk),
      })
    : status;
  return (
    <ListRow
      leading={<BoardThumb fen={chunk.representativeFen} />}
      title={chunk.title}
      subtitle={subtitle}
      trailing={
        inReview ? (
          <InReviewBadge testID={`chunk-${chunk.slug}-in-review`} />
        ) : undefined
      }
      accessibilityLabel={
        inReview
          ? `${chunk.title}, ${subtitle}, ${t("chunks.inReview")}`
          : `${chunk.title}, ${subtitle}`
      }
      onPress={() =>
        router.push({
          pathname: "/chunks/[slug]",
          params: { slug: chunk.slug, title: chunk.title },
        })
      }
      testID={`chunk-${chunk.slug}`}
    />
  );
}

const styles = StyleSheet.create({
  badge: {
    fontSize: fontSize.xs,
    lineHeight: 18,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.full,
    overflow: "hidden",
  },
});
