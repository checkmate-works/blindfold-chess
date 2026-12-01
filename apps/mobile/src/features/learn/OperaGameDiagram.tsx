import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  getFenAfterMoves,
  getStartingFen,
} from "@blindfold-chess/features/chess-core";
import { OPERA_GAME_MOVES } from "@blindfold-chess/features/learn-diagrams/opera-game";
import { Button, ModeButtonRow, StaticBoard } from "../../components";
import { useFenSquares } from "../../components/use-fen-squares";
import { spacing, useTheme } from "../../theme";

/** A step-through replay of the article's shared sample score, without a network request. */
export function OperaGameDiagram() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [ply, setPly] = useState(0);
  const positions = useMemo(() => {
    const result = [getStartingFen()];
    for (const move of OPERA_GAME_MOVES)
      result.push(getFenAfterMoves(result[result.length - 1], [move]));
    return result;
  }, []);
  const renderSquare = useFenSquares(positions[ply]);
  return (
    <View style={[styles.panel, { borderColor: colors.panelBorder }]}>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.foreground }]}
      >
        {t("learn.sampleGame")}
      </Text>
      <StaticBoard maxSize={420} renderSquare={renderSquare} />
      <Text
        accessibilityLiveRegion="polite"
        style={[styles.caption, { color: colors.foreground }]}
      >
        {ply > 0
          ? `${Math.ceil(ply / 2)}${ply % 2 ? "." : "..."} ${OPERA_GAME_MOVES[ply - 1]} · `
          : ""}
        {ply} / {OPERA_GAME_MOVES.length}
      </Text>
      <ModeButtonRow
        secondary={{
          title: t("common.previous"),
          disabled: ply === 0,
          onPress: () => setPly((p) => Math.max(0, p - 1)),
        }}
        primary={{
          title: t("common.next"),
          disabled: ply === OPERA_GAME_MOVES.length,
          onPress: () =>
            setPly((p) => Math.min(OPERA_GAME_MOVES.length, p + 1)),
        }}
      />
      <Button
        variant="ghost"
        title={t("learn.replayFromStart")}
        onPress={() => setPly(0)}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  panel: {
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.sm,
    gap: spacing.md,
  },
  title: { fontSize: 17, fontWeight: "600" },
  caption: { textAlign: "center", fontSize: 15 },
});
