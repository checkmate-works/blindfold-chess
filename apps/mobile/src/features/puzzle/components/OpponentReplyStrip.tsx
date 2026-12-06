import { useEffect, useRef } from "react";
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
  boardBleed,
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
 * The opponent's latest reply in a puzzle session, and how far into the
 * line the player is: one row above the board, where an AI game has its
 * status and recall its progress.
 *
 * @description
 * The reply has a row of its own rather than a place on the covered board
 * (where an AI game announces the engine's move): the board stays open
 * once opened, and a reply written on the cover would be gone exactly
 * then, leaving only the last-move tint, which is a preference the player
 * may have off. The web puts the reply in the page title; on a phone the
 * stack header's centred title is cut short ("● 黒が Nh2 を指…") once the
 * close button takes its side, which loses the move and the progress first.
 *
 * Each new reply (a rise in `replyCount`) is announced three ways: the row
 * flashes and fades like the web title's highlight (skipped with Reduce
 * Motion), the phone taps once a beat after the right-move buzz, and
 * VoiceOver / TalkBack reads the sentence. Before the first reply the row
 * keeps its height with a "waiting" line, so the board under it does not
 * jump when the first reply arrives.
 *
 * `total` is `null` until the first right move picks one of the puzzle's
 * alternative lines: before that the number of moves is not known, and the
 * progress is left out, as on the web. It is one dot per move of the
 * player's, or the sentence ("Move 6 of 8") for a line too long for the
 * dots to share the row with the reply.
 *
 * Recall draws the same row over its board, so the two sessions ask for a
 * move and show the other side's answer in one place. There the move shown
 * may be one the player entered (with the opponent's moves entered by hand
 * too), which `label` names instead of "Opponent's reply"; such a move
 * leaves `replyCount` where it was, since the player has just felt their
 * own move graded and needs no second signal for it.
 *
 * It is as wide as the board under it (`boardBleed`, the margin the
 * sessions' boards stick out by): a bordered card directly above the board
 * reads as misaligned when its edges stop short of the board's. The width
 * is the strip's own so that a screen placing it cannot leave it out; a
 * help picture, whose small board keeps the column's margins, turns it off
 * with `bleed={false}`.
 */
export function OpponentReplyStrip({
  opponentColor,
  move,
  replyCount,
  done,
  total,
  label,
  bleed = true,
}: {
  opponentColor: PieceColor;
  /** The opponent's last reply in SAN, or `null` before the first one. */
  move: string | null;
  /** How many replies have come; a rise is a new reply to announce. */
  replyCount: number;
  /** The player's right moves so far. */
  done: number;
  /** The player's moves in the chosen line, once one is chosen. */
  total: number | null;
  /** What the move is, in place of "Opponent's reply". */
  label?: string;
  /** Out to the session board's width; off for a picture in a help sheet. */
  bleed?: boolean;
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
  const progress =
    total === null ? null : t("puzzle.session.progress", { done, total });

  useEffect(() => {
    if (replyCount <= seen.current) {
      seen.current = replyCount;
      return;
    }
    seen.current = replyCount;
    if (sentence === null) return;
    AccessibilityInfo.announceForAccessibility(
      progress === null ? sentence : `${sentence}. ${progress}`,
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
    outputRange: [colors.card, withAlpha(feedbackColors.success, 0.25)],
  });

  return (
    <Animated.View
      testID="puzzle-opponent-reply"
      accessible
      accessibilityLabel={[
        moveLabel,
        sentence ?? t("puzzle.session.replyPending"),
        progress,
      ]
        .filter(Boolean)
        .join(". ")}
      style={[
        styles.card,
        bleed && styles.bleed,
        { backgroundColor, borderColor: colors.border },
      ]}
    >
      <View style={styles.reply}>
        {move === null ? (
          <Text
            numberOfLines={1}
            style={[styles.pending, { color: colors.mutedForeground }]}
          >
            {t("puzzle.session.replyPending")}
          </Text>
        ) : (
          <>
            <Text
              numberOfLines={1}
              style={[styles.label, { color: colors.mutedForeground }]}
            >
              {moveLabel}
            </Text>
            <SideMarker black={opponentColor === "b"} />
            <Text
              testID="puzzle-opponent-reply-move"
              style={[styles.move, { color: colors.foreground }]}
            >
              {move}
            </Text>
          </>
        )}
      </View>
      {total === null ? null : total <= MAX_DOTS ? (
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
      ) : (
        <Text
          testID="puzzle-opponent-reply-progress"
          numberOfLines={1}
          style={[styles.progress, { color: colors.mutedForeground }]}
        >
          {progress}
        </Text>
      )}
    </Animated.View>
  );
}

/** The longest line drawn as dots; a longer one is written out. */
const MAX_DOTS = 5;

const styles = StyleSheet.create({
  bleed: {
    marginHorizontal: boardBleed,
  },
  // Tall enough for the move, so the waiting line does not make the row
  // grow when the first reply replaces it.
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  reply: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  label: {
    flexShrink: 1,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.medium,
  },
  pending: {
    flexShrink: 1,
    fontSize: fontSize.sm,
  },
  move: {
    fontFamily: monoFont,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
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
    fontSize: fontSize.sm,
  },
});
