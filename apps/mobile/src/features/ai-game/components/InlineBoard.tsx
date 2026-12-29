import {
  useMemo,
  useRef,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import MaterialCommunityIcons from "@react-native-vector-icons/material-design-icons";
import { BlurTargetView, BlurView } from "expo-blur";
import { useTranslation } from "react-i18next";
import { getLastMoveDetails } from "@blindfold-chess/features/chess-core";
import type {
  MoveSquares,
  TerminationMark,
} from "@blindfold-chess/features/board-display";
import type { AlgebraicNotation, Side } from "@blindfold-chess/types";

import { useGamePreferences } from "../../../lib/game-preferences";
import { useLiveRegion } from "../../../lib/live-region";
import {
  useTheme,
  fontSize,
  fontWeight,
  spacing,
  borderRadius,
  boardSideInset,
  touchTarget,
} from "../../../theme";
import { ChessBoard, useChessBoardSize } from "./ChessBoard";
import { Spinner } from "./Spinner";

type InlineBoardProps = {
  fen: string;
  /** The game's moves in SAN, used to find the last move's squares. */
  moves: AlgebraicNotation[];
  playerColor: Side;
  /** Draw the board from Black's side. */
  flipped: boolean;
  /** The position the moves start from; the standard start when omitted. */
  startingFen?: string;
  /** In `'peek'` mode: whether the player has the board open right now. */
  revealed: boolean;
  onReveal: () => void;
  /**
   * Covers an open peek again before the player's move does. Drawn as a
   * badge on the board's corner while a peek is open; without it there is
   * no badge.
   */
  onHide?: () => void;
  /** The AI is computing its reply. */
  thinking: boolean;
  /**
   * The AI's last move while it is being announced ("1... e5"), null
   * otherwise. Shown where the board would be, so a player who cannot see
   * the board still learns the reply without looking elsewhere.
   */
  announcedAiMove: string | null;
  /**
   * Board input, passed only while the player may move. The board takes it
   * only while it is uncovered (`'always'`, or a peek that is open), so a
   * masked board can never play a move.
   */
  onMove?: (san: string) => void;
  /**
   * The side whose pieces answer `onMove`, when it is not always
   * `playerColor`: recall's player enters the opponent's moves too unless
   * they are filled in automatically. See `ChessBoard`'s `movableColor`.
   */
  movableColor?: Side;
  /**
   * The game is over: the board is drawn uncovered whatever the visibility,
   * so the player sees the position the game ended on — for a game played
   * blind, the answer to what they were holding in their head.
   */
  finished?: boolean;
  /**
   * On a finished board: draw the pieces as the game showed them, the ones
   * the player could not see as faint ghosts, instead of every piece
   * revealed. See `ChessBoard`'s `finishedView`.
   */
  asPlayed?: boolean;
  /** The end-of-game mark on the losing king, for a finished game. */
  terminationMark?: TerminationMark | null;
  terminationMarkLabel?: string;
  onIllegalMove?: (attempt: string, squares: MoveSquares) => void;
  onDragActiveChange?: (active: boolean) => void;
  /**
   * An action drawn on the covered board — the peek mask and the `'never'`
   * panel — at its foot (the session's "Recreate this position"). It is
   * the free self-test beside the counted peek, so it goes where the player
   * already reaches when they wonder how the position looks. Never drawn
   * on an uncovered board, where there is nothing to recreate.
   */
  coveredAction?: ReactNode;
  /**
   * Caps the board's side, for a screen that fits it to the height left
   * over (recall); see `ChessBoard`'s `maxSize`.
   */
  maxSize?: number;
};

/**
 * The AI game's board, always in its place at the top of the screen as on
 * the web, and covered according to the game's `boardVisibility`:
 *
 * - `'always'`: the board.
 * - `'peek'`: the board under a mask. Tapping the mask opens it (the screen
 *   counts that as a peek) and the screen closes it again once the
 *   player's next move is accepted. The eye badge on the board's corner
 *   (`onHide`) closes it sooner, so a player who has looked can cover the
 *   board and try "Recreate this position" on what they just saw. The
 *   badge is laid over the corner rather than given a row of its own, so
 *   the screen keeps its layout.
 * - `'never'`: no board at all, but a panel of the board's size in its
 *   place that carries the AI's reply. A phone fits the whole game on one
 *   screen, so there is room to spare, and keeping the board's footprint
 *   means switching the visibility mid-game (the gear in the top row) does
 *   not move the error line and the keypad under the player's finger.
 *
 * Once the game is over (`finished`) every mode draws the board uncovered,
 * with the end-of-game mark on the losing king, and with every piece shown
 * whatever the game hid (`asPlayed` brings back the game's own view), as
 * the web's finished board does.
 *
 * While the AI thinks, an open `'always'` board is covered by a light scrim
 * with a "thinking" chip, so the turn shows where the player is looking.
 *
 * The mask is laid over a board that is still drawn, so the two are the same
 * size without measuring. It is frosted glass, as on the web: the board's
 * place and outline show through, its pieces do not (see {@link PeekMask}).
 */
export function InlineBoard({
  fen,
  moves,
  playerColor,
  flipped,
  startingFen,
  revealed,
  onReveal,
  onHide,
  thinking,
  announcedAiMove,
  onMove,
  movableColor,
  finished = false,
  asPlayed = false,
  terminationMark = null,
  terminationMarkLabel,
  onIllegalMove,
  onDragActiveChange,
  coveredAction,
  maxSize,
}: InlineBoardProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { preferences } = useGamePreferences();
  const boardSize = useChessBoardSize(maxSize);
  const boardRef = useRef<ComponentRef<typeof View>>(null);

  const lastMove = useMemo(() => {
    try {
      return getLastMoveDetails(moves, startingFen);
    } catch {
      // An unreadable starting FEN: draw the board without the highlight
      // rather than take the session screen down.
      return null;
    }
  }, [moves, startingFen]);

  const reply = thinking ? (
    <View style={styles.reply}>
      <Spinner color={colors.primary} />
      <Text style={[styles.replyText, { color: colors.foreground }]}>
        {t("aiGame.session.aiThinking")}
      </Text>
    </View>
  ) : announcedAiMove ? (
    // The robot marks the line as the AI's, as on the web's reply chip.
    <View style={styles.reply}>
      <MaterialCommunityIcons
        name="robot"
        size={16}
        color={colors.foreground}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <Text style={[styles.replyText, { color: colors.foreground }]}>
        {t("aiGame.session.aiPlayed", { move: announcedAiMove })}
      </Text>
    </View>
  ) : null;

  // What the two live regions say, decided before the early return below
  // so the hooks run on every render: the AI's line in the placeholder that
  // stands in for a never-shown board (the eye icon alone says nothing),
  // and the thinking chip over a board that is always open.
  const placeholderShown = preferences.boardVisibility === "never" && !finished;
  const placeholderRegion = useLiveRegion(
    !placeholderShown
      ? null
      : thinking
        ? t("aiGame.session.aiThinking")
        : announcedAiMove
          ? t("aiGame.session.aiPlayed", { move: announcedAiMove })
          : null,
  );
  const thinkingRegion = useLiveRegion(
    thinking && preferences.boardVisibility === "always"
      ? t("aiGame.session.aiThinking")
      : null,
  );

  if (placeholderShown) {
    return (
      <View style={styles.container}>
        <View
          {...placeholderRegion}
          style={[
            styles.placeholder,
            {
              width: boardSize,
              height: boardSize,
              backgroundColor: colors.card,
              borderColor: colors.panelBorder,
            },
          ]}
        >
          {reply ?? (
            <Ionicons
              name="eye-off-outline"
              size={32}
              color={colors.mutedForeground}
            />
          )}
          {reply ? null : (
            <Text style={[styles.hint, { color: colors.mutedForeground }]}>
              {t("aiGame.session.boardHidden")}
            </Text>
          )}
          {coveredAction ? (
            <View style={styles.coveredAction}>{coveredAction}</View>
          ) : null}
        </View>
      </View>
    );
  }

  const masked =
    preferences.boardVisibility === "peek" && !revealed && !finished;
  const peekOpen =
    preferences.boardVisibility === "peek" && revealed && !finished;

  return (
    <View style={styles.container}>
      <View>
        {/* Always wrapped, masked or not, so covering the board never
            remounts it (a remount would drop a piece the player holds). */}
        <BlurTargetView ref={boardRef}>
          <ChessBoard
            fen={fen}
            flipped={flipped}
            playerColor={playerColor}
            finishedView={
              finished ? (asPlayed ? "asPlayed" : "revealed") : undefined
            }
            lastMove={lastMove}
            maxSize={maxSize}
            terminationMark={terminationMark}
            terminationMarkLabel={terminationMarkLabel}
            onMove={masked ? undefined : onMove}
            movableColor={movableColor}
            onIllegalMove={masked ? undefined : onIllegalMove}
            onDragActiveChange={onDragActiveChange}
          />
        </BlurTargetView>
        {masked ? (
          <PeekMask boardRef={boardRef} onReveal={onReveal} reply={reply} />
        ) : null}
        {/* A sibling over the mask rather than its child: the mask is one
            button ("Show Board"), and a button inside it would be merged
            into that one for screen readers. */}
        {masked && coveredAction ? (
          <View pointerEvents="box-none" style={styles.coveredAction}>
            {coveredAction}
          </View>
        ) : null}
        {/* The open board takes taps and drags as moves, and reaches the
            screen's edge but for a narrow margin, so the badge hangs off
            the board's corner, mostly below it: it covers only the bottom
            strip of the corner square, and a tap on that square's middle
            still reaches the board. It is drawn after the board so it
            stays on top. */}
        {peekOpen && onHide ? <HideBoardBadge onPress={onHide} /> : null}
        {/* On a board that is always open the mask and its reply are never
            drawn, so the AI's turn reads here instead, as on the web: a
            light scrim that keeps the position readable and a spinning chip
            that tells a working engine from a stuck one. It takes no
            touches and is laid over the board, so nothing moves. */}
        {thinking && preferences.boardVisibility === "always" ? (
          <View
            pointerEvents="none"
            {...thinkingRegion}
            style={styles.thinkingOverlay}
          >
            <View
              style={[
                StyleSheet.absoluteFill,
                styles.scrim,
                { backgroundColor: colors.page },
              ]}
            />
            <View
              style={[
                styles.thinkingChip,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.panelBorder,
                },
              ]}
            >
              <Spinner color={colors.primary} />
              <Text
                numberOfLines={1}
                style={[styles.thinkingText, { color: colors.foreground }]}
              >
                {t("aiGame.session.aiThinking")}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The peek mask: frosted glass over the board, the web's mask on a phone.
 * The board shows through as a blurred, tinted square, so the player still
 * sees where it is and how big; the blur and the page-coloured tint
 * together wash the pieces out to smudges that tell neither their type nor
 * their colour. The whole mask is one button that opens the board, and its
 * centre carries a pill saying so ("Tap to reveal") — or, while the AI's
 * reply is announced, a pill with the reply in its place, as the web's
 * reply chip steps in for the mask's label.
 *
 * The blur alone is not trusted to hide the pieces: the tint over it is
 * `colors.background` at {@link PEEK_MASK_TINT_OPACITY}, as the web's
 * `bg-background/60`, so the light and dark themes each frost in their own
 * page colour. A pressed mask deepens the tint, the pressed fill of the
 * app's other controls.
 *
 * On Android a `BlurView` blurs only the `BlurTargetView` it is pointed at
 * (`boardRef`, which wraps the board), with `blurMethod` set: without both
 * it falls back to a plain translucent view, which would leave the pieces
 * legible through the tint. `'dimezisBlurView'` rather than the SDK 31+
 * variant, whose older-Android fallback is that same translucent view; the
 * cost the docs warn of on older Androids is per frame, and a covered board
 * does not move.
 *
 * Exported for the boards that cover a position the same way outside a
 * game (a puzzle's detail page, `DetailBoard`, and its session,
 * `PuzzleBoard`), which lay text of their own over the glass:
 * `pillAtBottom` moves the pill to the foot of the mask to leave them its
 * middle, and `pillOnly` keeps the glass from taking taps where opening
 * the board is charged.
 */
export function PeekMask({
  boardRef,
  onReveal,
  reply = null,
  pillAtBottom = false,
  pillOnly,
}: {
  boardRef: RefObject<ComponentRef<typeof View> | null>;
  onReveal: () => void;
  /** The AI's reply (or "thinking"), shown in place of the reveal label. */
  reply?: ReactNode;
  /** Puts the pill at the mask's foot instead of its centre. */
  pillAtBottom?: boolean;
  /**
   * Makes the pill alone the button, not the whole glass, for a board
   * whose opening is charged (a puzzle session's peek), so a finger
   * resting on the text over the glass costs nothing. The pill then says
   * "Show Board" rather than "Tap to reveal", and `disabled` greys it out.
   */
  pillOnly?: { label: string; disabled?: boolean; testID?: string };
}) {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();

  const glass = (pressed: boolean) => (
    <>
      <BlurView
        blurTarget={boardRef}
        blurMethod="dimezisBlurView"
        intensity={PEEK_MASK_BLUR_INTENSITY}
        tint={isDark ? "dark" : "light"}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: colors.background,
            opacity: pressed
              ? PEEK_MASK_PRESSED_TINT_OPACITY
              : PEEK_MASK_TINT_OPACITY,
          },
        ]}
      />
    </>
  );

  const pillLabel = (label: string, color: string) => (
    <>
      <Ionicons name="eye-outline" size={18} color={color} />
      <Text
        maxFontSizeMultiplier={PEEK_MASK_PILL_MAX_FONT_SCALE}
        style={[styles.maskPillText, { color }]}
      >
        {label}
      </Text>
    </>
  );

  if (pillOnly) {
    const disabled = pillOnly.disabled ?? false;
    const labelColor = disabled ? colors.mutedForeground : colors.foreground;
    return (
      <View
        pointerEvents="box-none"
        style={[styles.mask, pillAtBottom && styles.maskPillAtBottom]}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {glass(false)}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={pillOnly.label}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={onReveal}
          // The pill is drawn at PEEK_MASK_PILL_MIN_HEIGHT; as a button of
          // its own it reaches the platform's touch target over the glass
          // around it, which takes no taps.
          hitSlop={PILL_ONLY_HIT_SLOP}
          testID={pillOnly.testID}
          style={({ pressed }) => [
            styles.maskPill,
            {
              backgroundColor: pressed ? colors.muted : colors.card,
              borderColor: colors.panelBorder,
            },
          ]}
        >
          {pillLabel(pillOnly.label, labelColor)}
        </Pressable>
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("aiGame.session.showBoard")}
      onPress={onReveal}
      style={[styles.mask, pillAtBottom && styles.maskPillAtBottom]}
    >
      {({ pressed }) => (
        <>
          {glass(pressed)}
          <View
            style={[
              styles.maskPill,
              {
                backgroundColor: colors.card,
                borderColor: colors.panelBorder,
              },
            ]}
          >
            {reply ??
              pillLabel(t("aiGame.session.revealBoard"), colors.foreground)}
          </View>
        </>
      )}
    </Pressable>
  );
}

/**
 * How hard the peek mask blurs (`expo-blur`'s 1–100): the most it offers.
 * At 60 the back ranks of the starting position still showed as one dark
 * smudge per square, which tells occupied squares from empty ones; at 100
 * only the board's warm square and a soft glow where the last move is
 * highlighted remain.
 */
const PEEK_MASK_BLUR_INTENSITY = 100;
/** The page-colour tint over the blur, as the web's `bg-background/60`. */
const PEEK_MASK_TINT_OPACITY = 0.6;
const PEEK_MASK_PRESSED_TINT_OPACITY = 0.75;
const PEEK_MASK_PILL_MIN_HEIGHT = 40;
/**
 * The cap on the pill's label at a large system text size. The mask is the
 * board's size and never grows, so an unbounded label would swell over what
 * else is on the glass (the detail page's piece list); at 1.5 the label
 * still fits {@link PEEK_MASK_PILL_MIN_HEIGHT}, which is what
 * {@link PEEK_MASK_BOTTOM_PILL_AREA} counts on.
 */
export const PEEK_MASK_PILL_MAX_FONT_SCALE = 1.5;
/**
 * What a `pillOnly` pill's touch area adds above and below its drawn
 * height, to make the platform's touch target.
 */
const PILL_ONLY_HIT_SLOP = {
  top: (touchTarget.actionSize - PEEK_MASK_PILL_MIN_HEIGHT) / 2,
  bottom: (touchTarget.actionSize - PEEK_MASK_PILL_MIN_HEIGHT) / 2,
};
/** How far a pill put at the mask's foot (`pillAtBottom`) stands off its bottom edge. */
const PEEK_MASK_BOTTOM_PILL_INSET = spacing.md;
/**
 * The height a pill at the mask's foot takes from the bottom edge (its
 * `minHeight` and {@link PEEK_MASK_BOTTOM_PILL_INSET} under it), for text
 * laid over the rest of the glass to end above it.
 */
export const PEEK_MASK_BOTTOM_PILL_AREA =
  PEEK_MASK_PILL_MIN_HEIGHT + PEEK_MASK_BOTTOM_PILL_INSET;

/**
 * The eye badge that covers an open peek again, hung off the bottom-right
 * corner of the board it is drawn beside: the last child of a view the
 * board fills, so it lands on the board's corner and on top of it.
 *
 * `maxDrop` caps how far it reaches below the board's bottom edge, for a
 * board with something taking taps right under it (recall's enlarged
 * board ends at the keypad's top edge): the badge then sits higher, more
 * of it over the corner square, rather than over a key.
 */
export function HideBoardBadge({
  onPress,
  maxDrop,
}: {
  onPress: () => void;
  maxDrop?: number;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const drop = Math.min(
    HIDE_BADGE_HEIGHT - HIDE_BADGE_OVERLAP,
    Math.max(0, maxDrop ?? Infinity),
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("aiGame.session.hideBoard")}
      onPress={onPress}
      hitSlop={
        maxDrop === undefined
          ? HIDE_BADGE_HIT_SLOP
          : // Grow the touch area downward only as far as the badge may
            // reach, so it never takes a tap meant for what lies below.
            {
              ...HIDE_BADGE_HIT_SLOP,
              bottom: Math.min(
                HIDE_BADGE_HIT_SLOP.bottom,
                Math.max(0, maxDrop - drop),
              ),
            }
      }
      style={({ pressed }) => [
        styles.hideBadge,
        {
          bottom: -drop,
          backgroundColor: pressed ? colors.muted : colors.card,
          borderColor: colors.panelBorder,
        },
      ]}
      testID="hide-board"
    >
      <Ionicons name="eye-off-outline" size={16} color={colors.foreground} />
    </Pressable>
  );
}

/**
 * The hide badge's drawn size: a pill wider than it is tall, since the
 * height is what it can take from outside the board (downward) and the
 * width only from the corner square.
 */
const HIDE_BADGE_WIDTH = 36;
const HIDE_BADGE_HEIGHT = 32;
/**
 * How much of the badge's height lies over the board: the bottom strip of
 * the corner square only, well short of the square's middle (a 44pt
 * square's is 22pt up), so a tap there still reaches the board.
 */
const HIDE_BADGE_OVERLAP = 12;
/**
 * The badge's touch area grows outward only, off the board, never onto
 * it: downward to 44pt tall, and rightward where the board leaves room.
 * A full-width board is `boardSideInset` from the screen's edge, which is
 * where the badge's right edge sits, so there the slop to the right finds
 * no screen and the badge is touched on its drawn 36pt width.
 */
const HIDE_BADGE_HIT_SLOP = {
  top: 0,
  left: 0,
  right: 8,
  bottom: 44 - HIDE_BADGE_HEIGHT,
};

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    gap: spacing.xs,
    // The hide badge hangs below the board, over the gap to the keypad;
    // raised, so the keypad drawn after it does not cover it.
    zIndex: 1,
  },
  hideBadge: {
    position: "absolute",
    // Its right edge at the screen's edge for a full-width board, which
    // stands `boardSideInset` in from it.
    right: -boardSideInset,
    width: HIDE_BADGE_WIDTH,
    height: HIDE_BADGE_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: borderRadius.full,
  },
  mask: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    // The board's own corner, so the glass ends where the board does.
    borderRadius: borderRadius.sm,
    overflow: "hidden",
  },
  maskPillAtBottom: {
    justifyContent: "flex-end",
    paddingBottom: PEEK_MASK_BOTTOM_PILL_INSET,
  },
  maskPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    maxWidth: "90%",
    minHeight: PEEK_MASK_PILL_MIN_HEIGHT,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.full,
  },
  maskPillText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  thinkingOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: borderRadius.sm,
    overflow: "hidden",
  },
  scrim: {
    opacity: 0.4,
  },
  thinkingChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    maxWidth: "90%",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.full,
  },
  thinkingText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
  },
  reply: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  replyText: {
    flexShrink: 1,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
  },
  hint: {
    fontSize: fontSize.sm,
  },
  coveredAction: {
    position: "absolute",
    right: 0,
    bottom: spacing.md,
    left: 0,
    alignItems: "center",
  },
});
