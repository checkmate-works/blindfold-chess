import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { formatNumberedMoves } from "@blindfold-chess/features/game-play";
import type { MobilePostAttachments } from "@blindfold-chess/features/mobile-api";

import { StaticBoard } from "../../components/StaticBoard";
import { useFenSquares } from "../../components/use-fen-squares";
import { fontSize, fontWeight, monoFont, spacing, useTheme } from "../../theme";

/** The widest an attached board is drawn, in points. */
const ATTACHED_BOARD_SIZE = 220;

/**
 * The width beside the board that is never its own: a screen's padding, a
 * row's, and a reply's indent, taken at their largest. With it the board's
 * size is known on the first frame (nothing moves when it arrives), and it
 * only bites on a window narrower than a phone, where the board shrinks.
 */
const SURROUNDING_WIDTH = 96;

type Props = {
  /** What the server sent of the post's attachments. */
  attachments: MobilePostAttachments;
  testID?: string;
};

/**
 * Post Attachment (投稿の添付): what a member attached to a post, as far as
 * the app shows it: a position as a board, a game as its moves.
 *
 * @description
 * The server sends of an attachment only what it validated: a position it
 * parsed as legal, and of a game the position it starts from and the main
 * line it replayed. A caption, a PGN's headers and its comments are text no
 * check has read, and an image, a video or an embed has no check the app
 * relies on, so none of those arrive; for them the view says only that the
 * post has an attachment to see on the web.
 *
 * The board shows every piece whatever the blindfold preferences say: it is
 * a picture a member chose to show, not a question. The moves are plain
 * text in the score sheet's numbering, selectable so they can be copied
 * out; nothing here is tappable.
 */
export function PostAttachmentView({
  attachments,
  testID = "post-attachment",
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { position, game, hasOther } = attachments;
  const label = [styles.label, { color: colors.mutedForeground }];

  return (
    <View style={styles.root} testID={testID}>
      {position ? (
        <View style={styles.block} testID={`${testID}-position`}>
          <Text style={label}>{t("topicComments.attachments.position")}</Text>
          <AttachedBoard fen={position.fen} />
        </View>
      ) : null}
      {game ? (
        <View style={styles.block} testID={`${testID}-game`}>
          <Text style={label}>{t("topicComments.attachments.game")}</Text>
          {game.startingFen !== null ? (
            <AttachedBoard fen={game.startingFen} />
          ) : null}
          {game.moves.length > 0 ? (
            <Text
              selectable
              style={[styles.moves, { color: colors.foreground }]}
              testID={`${testID}-moves`}
            >
              {formatNumberedMoves(game.moves, game.startingFen)}
            </Text>
          ) : null}
        </View>
      ) : null}
      {hasOther ? (
        <Text style={label} testID={`${testID}-other`}>
          {t("topicComments.attachments.other")}
        </Text>
      ) : null}
    </View>
  );
}

function AttachedBoard({ fen }: { fen: string }) {
  const renderSquare = useFenSquares(fen);
  return (
    // At the row's start, under the text it belongs to; the board centres
    // itself otherwise.
    <View style={styles.board}>
      <StaticBoard
        maxSize={ATTACHED_BOARD_SIZE}
        horizontalInset={SURROUNDING_WIDTH}
        renderSquare={renderSquare}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.sm,
  },
  block: {
    gap: spacing.xs,
  },
  label: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    lineHeight: 20,
  },
  board: {
    alignSelf: "flex-start",
  },
  moves: {
    fontFamily: monoFont,
    fontSize: fontSize.md,
    lineHeight: 24,
  },
});
