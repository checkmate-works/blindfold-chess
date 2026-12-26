import { useMemo } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import {
  parseCommentMoveReferences,
  type CommentMoveReference,
} from "@blindfold-chess/features/move-references";

import { useTheme } from "../../theme";

/**
 * A comment's text on a published game, with the moves it writes
 * ("8. Bd3 Bb7 9. O-O") to tap: each opens that line on a board
 * (`MoveReferenceSheet`).
 *
 * @description
 * Only moves become tappable, and only ones that are legal from the game's
 * own position at the number they carry; any other move stays plain text.
 * Everything else is drawn exactly as written: no Markdown and no link
 * detection, so an address a member wrote cannot be tapped, nor can a move
 * inside one (".../study/8.Bd3"), which the parser leaves alone.
 *
 * Each run of moves is a nested `Text`, so it wraps with the sentence around
 * it. Its role is `link` although it opens a sheet: Android's TalkBack can
 * only reach a part of a text that has that role.
 */
export function GameCommentBody({
  text,
  moves,
  startingFen,
  onOpenReference,
  style,
  testID,
}: {
  text: string;
  /** The game's own moves, which a reference branches from. */
  moves: readonly string[];
  startingFen?: string;
  onOpenReference: (reference: CommentMoveReference) => void;
  style?: StyleProp<TextStyle>;
  testID: string;
}) {
  const { colors } = useTheme();
  // Finding a reference replays the game, and the list is drawn again on
  // every step of the board.
  const segments = useMemo(
    () => parseCommentMoveReferences(text, moves, startingFen),
    [text, moves, startingFen],
  );

  return (
    <Text style={style} testID={testID}>
      {segments.map((segment, index) =>
        segment.type === "text" ? (
          segment.value
        ) : (
          <Text
            key={index}
            onPress={() => onOpenReference(segment)}
            accessibilityRole="link"
            style={{ color: colors.linkPrimary }}
            testID={`${testID}-moves-${index}`}
          >
            {segment.raw}
          </Text>
        ),
      )}
    </Text>
  );
}
