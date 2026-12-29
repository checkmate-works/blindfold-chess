import MaterialCommunityIcons from "@react-native-vector-icons/material-design-icons";
import { useNavigation } from "expo-router";
import { useLayoutEffect, type ReactNode } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { HeaderIconButton } from "../../../navigation/HeaderIconButton";

import {
  useTheme,
  controlSize,
  fontSize,
  fontWeight,
  spacing,
  monoFont,
  withAlpha,
} from "../../../theme";

/**
 * The parts the FEN drill and position memory stack the same way on their
 * session screens, after the web's `FenRecreate` and
 * `PositionMemoryRecreate`: the FEN box, the tools above the board that
 * change what is on it, and the header's flip button. The problem progress
 * over them is the shared `ProgressBar`.
 */

/**
 * The FEN to rebuild, in the web's muted `font-mono text-sm` box; selectable
 * to copy. `highlightRow` marks one rank's part of the placement field (0 is
 * the first written, the eighth rank), for the help sheet that reads a FEN
 * out rank by rank beside its board.
 */
export function FenDisplay({
  fen,
  highlightRow,
}: {
  fen: string;
  highlightRow?: number;
}) {
  const { colors } = useTheme();
  const [placement = "", ...rest] = fen.split(" ");
  const fields = rest.length > 0 ? ` ${rest.join(" ")}` : "";
  const highlight = {
    color: colors.primary,
    backgroundColor: withAlpha(colors.primary, 0.15),
    fontWeight: fontWeight.bold,
  };
  return (
    <Text
      selectable
      testID="fen-display"
      style={[
        styles.fen,
        {
          color: colors.foreground,
          backgroundColor: colors.muted,
          borderColor: colors.border,
        },
      ]}
    >
      {highlightRow === undefined
        ? fen
        : placement.split("/").map((part, row) => (
            <Text key={row}>
              {row > 0 && "/"}
              <Text style={row === highlightRow ? highlight : undefined}>
                {part}
              </Text>
            </Text>
          ))}
      {highlightRow !== undefined && fields}
    </Text>
  );
}

/**
 * The tool buttons above the recreation board, which change what is on it:
 * clear (after a confirmation, and off while the board is empty), in the
 * web's bordered `p-2 rounded-md text-sm` style. The web's FEN drill has no
 * clear; the app keeps the one it always had there, so both drills offer
 * the same tools.
 *
 * They stay beside the board, each with its name: a pawn alone would not
 * say "Starting position", and a clear that empties the board does not
 * belong next to the header's close button. The flip, which changes only
 * how the board is seen, is in the header (`useFlipHeaderButton`).
 *
 * With `onLoadStart` (position memory opened from an AI game, whose start
 * position is known) a "Starting position" tool comes first: it fills the
 * empty board with the game's start, so the player rebuilds the position by
 * moving pieces from it rather than placing all of them. It is on only while
 * the board is empty, so it never overwrites pieces already placed, as on the
 * web.
 */
export function BoardTools({
  boardEmpty,
  onClear,
  onLoadStart,
}: {
  boardEmpty: boolean;
  onClear: () => void;
  onLoadStart?: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  const confirmClear = () =>
    Alert.alert(
      t("fen.session.clearBoardConfirmTitle"),
      t("fen.session.clearBoardConfirmMessage"),
      [
        { text: t("fen.session.clearBoardConfirmNo"), style: "cancel" },
        {
          text: t("fen.session.clearBoardConfirmYes"),
          style: "destructive",
          onPress: onClear,
        },
      ],
    );

  return (
    <View style={styles.tools}>
      {onLoadStart && (
        <ToolButton
          onPress={onLoadStart}
          disabled={!boardEmpty}
          accessibilityLabel={t("fen.session.loadStartPosition")}
          testID="load-start-position"
        >
          <MaterialCommunityIcons
            name="chess-pawn"
            size={16}
            color={colors.mutedForeground}
          />
          <Text style={[styles.toolText, { color: colors.mutedForeground }]}>
            {t("fen.session.loadStartPosition")}
          </Text>
        </ToolButton>
      )}
      <ToolButton
        onPress={confirmClear}
        disabled={boardEmpty}
        accessibilityLabel={t("fen.session.clearBoard")}
        testID="clear-board"
      >
        <MaterialCommunityIcons
          name="eraser"
          size={16}
          color={colors.mutedForeground}
        />
        <Text style={[styles.toolText, { color: colors.mutedForeground }]}>
          {t("fen.session.clearBoard")}
        </Text>
      </ToolButton>
    </View>
  );
}

/**
 * Puts the recreation board's flip in the header's trailing slot, where the
 * AI game, the recall and the puzzle have theirs, so the button is in one
 * place on every session with a board to turn. `shown` is false while there
 * is no board to turn (position memory's memorize step, which shows the
 * position from its side to move).
 */
export function useFlipHeaderButton(onFlip: () => void, shown = true) {
  const { t } = useTranslation();
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: shown
        ? () => (
            <HeaderIconButton
              icon="swap-vertical"
              accessibilityLabel={t("fen.session.flipBoard")}
              onPress={onFlip}
              testID="flip-board"
            />
          )
        : undefined,
    });
  }, [navigation, onFlip, shown, t]);
}

function ToolButton({
  onPress,
  disabled = false,
  accessibilityLabel,
  testID,
  children,
}: {
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel: string;
  testID: string;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      testID={testID}
      style={({ pressed }) => [
        styles.tool,
        { borderColor: colors.border },
        pressed && { backgroundColor: colors.muted },
        // The web's `disabled:opacity-40`.
        disabled && styles.toolDisabled,
      ]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // `px-3 py-2 bg-muted border rounded-md font-mono text-sm`.
  fen: {
    paddingHorizontal: 12,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: 6,
    fontFamily: monoFont,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  // Wraps when enlarged text makes the labelled buttons outgrow the row.
  tools: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  // The buttons sit side by side, so each is drawn at the app's small
  // control size (at least 44pt tall, 48dp on Android) rather than a 34pt
  // box widened by `hitSlop`, whose slop would overlap its neighbour's.
  tool: {
    ...controlSize.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 6,
  },
  toolDisabled: {
    opacity: 0.4,
  },
  toolText: {
    fontSize: fontSize.sm,
  },
});
