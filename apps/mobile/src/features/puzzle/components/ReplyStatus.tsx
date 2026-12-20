import { useEffect, useRef, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Animated,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import type { PieceColor } from "@blindfold-chess/types";

import {
  borderRadius,
  fontSize,
  fontWeight,
  monoFont,
  spacing,
  useTheme,
  withAlpha,
} from "../../../theme";
import { opponentMovedHaptics } from "../../../lib/haptics";
import { SideMarker } from "./AttemptHistoryPanel";

/** How long a fresh reply's highlight takes to fade, as the web's title. */
const HIGHLIGHT_MS = 1000;
/**
 * The gap between the right-move buzz and the reply's tap. The reply lands
 * in the same render as the accepted move, so without the gap the two would
 * merge into one buzz and the player could not feel that a reply came.
 */
const REPLY_TAP_DELAY_MS = 350;

/**
 * The opponent's latest reply in a puzzle session, or that it is the
 * player's turn before the first one, over how far the run is: two short
 * lines in the session's top row, between the × and the header buttons,
 * where an AI game shows whose turn it is (`GameInfo`).
 *
 * @description
 * It is the top row's and not a row of its own over the board. The board
 * is an AI game's size and the move input dock under it the AI game's, and
 * the AI game fits the two on a 6.3-inch iPhone only because nothing else
 * stands between its top row and its board: a 44pt row above the board
 * (with its gap) made the puzzle and recall columns that much taller than
 * the screen, so the dock had to be scrolled to. The puzzle's name, which
 * the stack header held, gave its place: the player read it on the
 * puzzle's page, and the screen needs none of it to solve.
 *
 * The reply is not written on the covered board either (where an AI game
 * announces the engine's move): a puzzle's board stays open once opened,
 * and a reply written on the cover would be gone exactly then, leaving
 * only the last-move tint, which is a preference the player may have off.
 *
 * The first line is the move, with the side that played it as a marker
 * (the line's own words, "Opponent's reply" or recall's "Last move", are
 * spoken, not drawn: the row is about a phone's width less five buttons),
 * or, before any, "Your Turn" as an AI game says it. The second is the
 * screen's progress (`progress`): a puzzle's dots (`LineProgress`), recall's
 * bar. While it is empty the first line centres on the × beside it; the
 * two lines fit the top row's 44pt, so the board under the row does not
 * move when the second appears.
 *
 * Each new reply (a rise in `replyCount`) is announced three ways: the
 * lines flash and fade like the web title's highlight (skipped with Reduce
 * Motion), the phone taps once a beat after the right-move buzz, and
 * VoiceOver / TalkBack reads the sentence.
 *
 * Recall draws it in the same place, so the two sessions ask for a move and
 * show the other side's answer in one place. There the move shown may be
 * one the player entered (with the opponent's moves entered by hand too),
 * which `label` names instead of "Opponent's reply"; such a move leaves
 * `replyCount` where it was, since the player has just felt their own move
 * graded and needs no second signal for it.
 */
export function ReplyStatus({
  opponentColor,
  move,
  replyCount,
  label,
  progress,
  progressLabel,
}: {
  opponentColor: PieceColor;
  /** The opponent's last reply in SAN, or `null` before the first one. */
  move: string | null;
  /** How many replies have come; a rise is a new reply to announce. */
  replyCount: number;
  /** What the move is, in place of "Opponent's reply"; spoken only. */
  label?: string;
  /** The second line: how far the run is, or nothing yet. */
  progress?: ReactNode;
  /** `progress` in words, for the screen reader; `null` while it is empty. */
  progressLabel?: string | null;
}) {
  const { t } = useTranslation();
  const { colors, feedbackColors } = useTheme();
  const highlight = useRef(new Animated.Value(0)).current;
  const seen = useRef(replyCount);

  const sentence =
    move === null
      ? null
      : t(
          opponentColor === "w"
            ? "puzzle.session.whitePlayed"
            : "puzzle.session.blackPlayed",
          { move },
        );
  const moveLabel = label ?? t("puzzle.session.replyLabel");
  const yourTurn = t("aiGame.session.yourTurn");

  useEffect(() => {
    if (replyCount <= seen.current) {
      seen.current = replyCount;
      return;
    }
    seen.current = replyCount;
    if (sentence === null) return;
    AccessibilityInfo.announceForAccessibility(
      progressLabel ? `${sentence}. ${progressLabel}` : sentence,
    );
    const tap = setTimeout(() => {
      opponentMovedHaptics();
    }, REPLY_TAP_DELAY_MS);
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce || cancelled) return;
      highlight.setValue(1);
      Animated.timing(highlight, {
        toValue: 0,
        duration: HIGHLIGHT_MS,
        useNativeDriver: false,
      }).start();
    });
    return () => {
      cancelled = true;
      clearTimeout(tap);
    };
    // Only a new reply announces itself; the strings follow from it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replyCount]);

  const backgroundColor = highlight.interpolate({
    inputRange: [0, 1],
    outputRange: [
      withAlpha(feedbackColors.success, 0),
      withAlpha(feedbackColors.success, 0.25),
    ],
  });

  return (
    <Animated.View
      testID="puzzle-opponent-reply"
      accessible
      accessibilityLabel={[
        sentence === null ? yourTurn : `${moveLabel}. ${sentence}`,
        progressLabel,
      ]
        .filter(Boolean)
        .join(". ")}
      style={[styles.container, { backgroundColor }]}
    >
      <View style={styles.firstLine}>
        {move === null ? (
          <Text
            numberOfLines={1}
            style={[styles.yourTurn, { color: colors.foreground }]}
          >
            {yourTurn}
          </Text>
        ) : (
          <>
            <SideMarker black={opponentColor === "b"} />
            <Text
              testID="puzzle-opponent-reply-move"
              numberOfLines={1}
              style={[styles.move, { color: colors.foreground }]}
            >
              {move}
            </Text>
          </>
        )}
      </View>
      <View style={styles.secondLine}>{progress}</View>
    </Animated.View>
  );
}

/** The longest line drawn as dots; a longer one is written out. */
const MAX_DOTS = 5;

/**
 * How far into a puzzle's line the player is: one dot per move of the
 * player's, or the sentence ("Move 6 of 8") for a line too long for dots.
 * Nothing until the first right move picks one of the puzzle's alternative
 * lines (`total` `null`): before that the number of moves is not known,
 * and the progress is left out, as on the web.
 */
export function LineProgress({
  done,
  total,
}: {
  /** The player's right moves so far. */
  done: number;
  /** The player's moves in the chosen line, once one is chosen. */
  total: number | null;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (total === null) return null;
  if (total > MAX_DOTS) {
    return (
      <Text
        testID="puzzle-opponent-reply-progress"
        numberOfLines={1}
        style={[styles.progress, { color: colors.mutedForeground }]}
      >
        {t("puzzle.session.progress", { done, total })}
      </Text>
    );
  }
  return (
    <View testID="puzzle-opponent-reply-progress" style={styles.dots}>
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          style={[
            styles.dot,
            i < done
              ? {
                  backgroundColor: colors.primary,
                  borderColor: colors.primary,
                }
              : { borderColor: colors.mutedForeground },
          ]}
        />
      ))}
    </View>
  );
}

/** `LineProgress` in words, for `ReplyStatus`'s `progressLabel`. */
export function lineProgressLabel(
  t: ReturnType<typeof useTranslation>["t"],
  done: number,
  total: number | null,
): string | null {
  return total === null ? null : t("puzzle.session.progress", { done, total });
}

const styles = StyleSheet.create({
  // As `GameInfo`: centred in the room the buttons leave, two lines in the
  // top row's 44pt. Padded so the flash has an edge of its own, narrowly:
  // beside recall's five buttons a 375pt phone leaves it about 107pt.
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.xs,
    minHeight: 44,
  },
  firstLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  yourTurn: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  move: {
    fontFamily: monoFont,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  secondLine: {
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
  },
  dots: {
    flexDirection: "row",
    gap: 6,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
  },
  progress: {
    fontSize: fontSize.xs,
  },
});
