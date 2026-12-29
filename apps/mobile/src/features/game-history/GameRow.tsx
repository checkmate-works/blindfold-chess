import { useEffect, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { ChessPieceIcon } from "@blindfold-chess/icons";

import { ListIcon, ListRow } from "../../components";
import { postScreenNotice } from "../../navigation/screen-notice";
import { formatLocalDate } from "../../lib/format-local-date";
import { fontWeight, useTheme } from "../../theme";
import { playedMoveCount } from "../ai-game/lib/start-params";
import { deleteSavedGame, type SavedGame } from "./game-history";
import { SideMark } from "./SideMark";

const RESULT_GLYPH = { win: "trophy", draw: "remove" } as const;

/**
 * A saved game in a list: result, colour, level, length and date. A game in
 * progress says so in place of a result, and opens the session to play on
 * rather than the game's page.
 *
 * A loss is a king lying on its side on a plain tile — the gesture of
 * tipping the king over to resign — rather than a cross on a red tile, which
 * in a learner's list (mostly losses) shouted louder than the wins. It is the
 * king rather than the web's resign flag because a loss is also a checkmate
 * or a timeout, not only a resignation. The king is always the white piece,
 * whichever side the player had: the black one disappears into the tile on
 * the dark theme, and the side is already the disc at the trailing edge
 * (`SideMark`), not a word in the title. The row's accessibility label still
 * says both in words.
 *
 * A game, finished or not, is deleted from its row two ways, as the web's
 * list offers a delete on every row. A game in progress has no page of its
 * own to carry a delete button, so the row is its only way out of the list.
 *
 * - Swiping the row left uncovers a red Delete, the iOS lists' gesture
 *   (Mail, Notes), which deletes at once: uncovering it was the deliberate
 *   act. The swipe does not reach a screen reader, so it is never the only
 *   way.
 * - Press and hold deletes at once too, and is offered to screen readers as
 *   the row's "Delete" action. It does not ask first: Undo below makes the
 *   deletion cheap to take back, and an alert in front of an undoable
 *   action is the pattern the HIG says to avoid. A screen reader's entry
 *   should not behave differently from the swipe it stands in for.
 *
 * Either way the notice that follows carries Undo, which writes the game
 * back to its place (`restoreSavedGame`); a game in progress could not be
 * played on again otherwise. `onDeleted` lets the list read the games again.
 *
 * With `selection` the row is being picked for a deletion of several: a
 * press switches it instead of opening the game, and neither the swipe nor
 * the hold deletes, since a press that slips into a swipe would delete the
 * one game while the player is still choosing. Its trailing mark, in the
 * chevron's place, is an empty circle or the list's check. A screen reader
 * hears the platform's own "selected" for the check (`ListRow` sets the
 * state) and "Not selected" in the label otherwise, because the platforms
 * say nothing for a row that is not.
 */
export function GameRow({
  game,
  onDeleted,
  selection,
}: {
  game: SavedGame;
  onDeleted: () => void;
  /** Given while the list is choosing games to delete together. */
  selection?: { selected: boolean; onToggle: () => void };
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { feedbackColors, colors } = useTheme();
  const swipeable = useRef<SwipeableMethods>(null);
  const isOpen = useRef(false);
  // The press that ends a drag must not also open the game. Whether the
  // row's Pressable still fires once the swipe has taken the touch differs
  // by platform (react-native-web delivers the click after a mouse drag), so
  // the row ignores a press that comes right after a drag started or was
  // let go (the latter for a slow drag).
  const lastDragAt = useRef(0);
  const markDrag = () => {
    lastDragAt.current = Date.now();
  };
  // A row left open by a swipe closes as the choosing starts: its uncovered
  // Delete would still act on this one game.
  const selecting = selection !== undefined;
  useEffect(() => {
    if (selecting) swipeable.current?.close();
  }, [selecting]);
  // gameHistory.result.{win,loss,draw}, gameHistory.side.{white,black}
  const resultText = game.result
    ? t(`gameHistory.result.${game.result}`)
    : t("gameHistory.inProgress");
  const sideText = t(`gameHistory.side.${game.playerColor}`);
  const subtitle = t("gameHistory.rowDetail", {
    level: game.skillLevel,
    moves: playedMoveCount({
      total: game.moves.length,
      setupPlies: game.setupPlies,
    }),
    date: formatLocalDate(game.finishedAt, i18n.language),
  });

  const label = `${resultText} · ${sideText}, ${subtitle}`;

  // The row going away is easy to miss at the bottom of a list, and a
  // failed write leaves it in place with nothing said; the screen's
  // snackbar says which. A failed swipe also closes the row again.
  const deleteGame = () => {
    void deleteSavedGame(game.id).then(
      () => {
        onDeleted();
        postScreenNotice({ kind: "gameDeleted", game });
      },
      () => {
        swipeable.current?.close();
        postScreenNotice({ kind: "gameDeleteFailed" });
      },
    );
  };

  // Hidden from screen readers: they reach the same delete through the
  // row's long-press action, and a second "Delete" stop behind every row
  // would only be noise.
  const renderDeleteAction = () => (
    <Pressable
      onPress={deleteGame}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`delete-game-${game.id}`}
      // No pressed look, as iOS's own swipe actions have none: the press
      // deletes the row, which is the feedback.
      style={[styles.deleteAction, { backgroundColor: colors.destructive }]}
    >
      <Ionicons
        name="trash-outline"
        size={22}
        color={colors.destructiveForeground}
      />
      <Text
        style={[styles.deleteLabel, { color: colors.destructiveForeground }]}
      >
        {t("gameHistory.delete")}
      </Text>
    </Pressable>
  );

  return (
    <ReanimatedSwipeable
      ref={swipeable}
      enabled={!selecting}
      renderRightActions={renderDeleteAction}
      rightThreshold={DELETE_ACTION_WIDTH / 2}
      overshootRight={false}
      friction={1.5}
      childrenContainerStyle={{ backgroundColor: colors.card }}
      onSwipeableOpenStartDrag={markDrag}
      onSwipeableCloseStartDrag={markDrag}
      onSwipeableWillOpen={markDrag}
      onSwipeableWillClose={markDrag}
      onSwipeableOpen={() => {
        isOpen.current = true;
      }}
      onSwipeableClose={() => {
        isOpen.current = false;
      }}
    >
      <ListRow
        leading={
          game.result === "loss" ? (
            <ListIcon>
              <View style={styles.fallenKing}>
                <ChessPieceIcon type="k" color="w" size={30} />
              </View>
            </ListIcon>
          ) : (
            <ListIcon
              ionicon={game.result ? RESULT_GLYPH[game.result] : "play"}
              tint={
                game.result === undefined
                  ? colors.foreground
                  : game.result === "win"
                    ? feedbackColors.success
                    : colors.mutedForeground
              }
            />
          )
        }
        title={resultText}
        subtitle={subtitle}
        trailing={
          selection && !selection.selected ? (
            <>
              <SideMark side={game.playerColor} />
              <Ionicons
                accessible={false}
                importantForAccessibility="no"
                name="ellipse-outline"
                size={20}
                color={colors.mutedForeground}
              />
            </>
          ) : (
            <SideMark side={game.playerColor} />
          )
        }
        accessory={
          selection ? (selection.selected ? "check" : "none") : undefined
        }
        accessibilityLabel={
          selection && !selection.selected
            ? `${label}, ${t("gameHistory.notSelected")}`
            : label
        }
        onPress={() => {
          if (selection) {
            selection.onToggle();
            return;
          }
          if (Date.now() - lastDragAt.current < DRAG_PRESS_GUARD_MS) return;
          // A tap on an open row closes it, as in iOS's lists, rather
          // than opening the game under a half-hidden row.
          if (isOpen.current) {
            swipeable.current?.close();
            return;
          }
          if (game.result) {
            router.push(`/play/games/${game.id}` as Href);
          } else {
            router.push({
              pathname: "/play/ai-game/session",
              params: { resume: game.id },
            });
          }
        }}
        onLongPress={selection ? undefined : deleteGame}
        longPressLabel={t("gameHistory.delete")}
      />
    </ReanimatedSwipeable>
  );
}

/** The width the swipe uncovers: the Delete button's. */
const DELETE_ACTION_WIDTH = 88;

/**
 * How long after a drag starts or is let go a press on the row is taken as
 * the end of that drag rather than a tap of its own.
 */
const DRAG_PRESS_GUARD_MS = 500;

const styles = StyleSheet.create({
  deleteAction: {
    width: DELETE_ACTION_WIDTH,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  deleteLabel: {
    fontSize: 13,
    fontWeight: fontWeight.semibold,
  },
  // Laid on its side to the right, as a resigning player tips the king over.
  // The turn is on a wrapping view: react-native-svg does not take a
  // transform through the Svg's own style on every platform.
  fallenKing: {
    transform: [{ rotate: "90deg" }],
  },
});
