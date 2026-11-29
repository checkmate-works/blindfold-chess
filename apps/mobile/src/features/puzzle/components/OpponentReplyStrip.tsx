import { useEffect, useRef } from "react";
import {
  AccessibilityInfo,
  Animated,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import * as Haptics from "expo-haptics";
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
 * line the player is, drawn just above the keypad.
 *
 * @description
 * A blindfold solver is looking at the keypad, not the board, so the reply
 * has to land where the eyes already are. The web puts it in the page
 * title, at the top of a short page; on a phone the stack header is out of
 * the way and its centred title is cut short ("● 黒が Nh2 を指…") once the
 * close button takes its side, which loses the move and the progress first.
 *
 * Each new reply (a rise in `replyCount`) is announced three ways: the panel
 * flashes and fades like the web title's highlight (skipped with Reduce
 * Motion), the phone taps once a beat after the right-move buzz, and
 * VoiceOver / TalkBack reads the sentence. Before the first reply the panel
 * keeps its height with a "waiting" line, so the keypad does not jump when
 * the first reply arrives.
 *
 * `total` is `null` until the first right move picks one of the puzzle's
 * alternative lines: before that the number of moves is not known, and the
 * progress row is left out, as on the web.
 */
export function OpponentReplyStrip({
  opponentColor,
  move,
  replyCount,
  done,
  total,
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
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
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
        t("puzzle.session.replyLabel"),
        sentence ?? t("puzzle.session.replyPending"),
        progress,
      ]
        .filter(Boolean)
        .join(". ")}
      style={[styles.card, { backgroundColor, borderColor: colors.border }]}
    >
      <Text style={[styles.label, { color: colors.mutedForeground }]}>
        {t("puzzle.session.replyLabel")}
      </Text>
      <View style={styles.moveRow}>
        {move === null ? (
          <Text style={[styles.pending, { color: colors.mutedForeground }]}>
            {t("puzzle.session.replyPending")}
          </Text>
        ) : (
          <>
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
      {total !== null && (
        <View style={styles.progressRow}>
          <View style={styles.dots}>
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
          <Text
            testID="puzzle-opponent-reply-progress"
            style={[styles.progress, { color: colors.mutedForeground }]}
          >
            {progress}
          </Text>
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  label: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.medium,
  },
  // Tall enough for the move, so the waiting line does not make the panel
  // grow when the first reply replaces it.
  moveRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 32,
  },
  pending: {
    fontSize: fontSize.sm,
  },
  move: {
    fontFamily: monoFont,
    fontSize: 26,
    fontWeight: fontWeight.bold,
  },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  dots: {
    flexDirection: "row",
    flexWrap: "wrap",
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
