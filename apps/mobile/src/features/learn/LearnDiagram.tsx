import { ChessPieceIcon } from "@blindfold-chess/icons";
import type { PieceType } from "@blindfold-chess/types";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  diagramStatus,
  diagramText,
  diagramView,
  initialDiagramState,
  pieceSymbols,
  selectSquare,
  type DiagramKind,
} from "@blindfold-chess/features/learn-diagrams";

import { Button, StaticBoard } from "../../components";
import { useLiveRegion } from "../../lib/live-region";
import { spacing, useTheme } from "../../theme";

/** Native controls over the shared educational model; works entirely offline. */
export function LearnDiagram({ kind }: { kind: DiagramKind }) {
  const [state, setState] = useState(initialDiagramState);
  const { i18n } = useTranslation();
  const { colors } = useTheme();
  const t = diagramText(i18n.language);
  const view = diagramView(kind, state);
  const status = diagramStatus(kind, state, i18n.language);
  const statusRegion = useLiveRegion(status);
  return (
    <View style={[styles.panel, { borderColor: colors.panelBorder }]}>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.foreground }]}
      >
        {t.title}
      </Text>
      <Text style={[styles.text, { color: colors.foreground }]}>{t[kind]}</Text>
      <StaticBoard
        maxSize={420}
        flipped={state.flipped}
        squareTint={(square) =>
          kind !== "memory" && !state.hidden && state.selected === square
            ? "#facc1580"
            : undefined
        }
        renderSquare={(square, size) => {
          const marked = view.targets.includes(square);
          const piece = view.pieces[square];
          const visited = kind === "tour" ? state.path.indexOf(square) : -1;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${square}${piece ? ` ${pieceSymbols[piece]}` : ""}${marked ? `, ${t.targets}` : ""}`}
              accessibilityState={{
                selected:
                  kind !== "memory" &&
                  !state.hidden &&
                  state.selected === square,
                disabled: state.hidden,
              }}
              disabled={state.hidden}
              onPress={() =>
                setState((current) => selectSquare(kind, current, square))
              }
              style={({ pressed }) => [
                styles.square,
                { width: size, height: size },
                pressed && { backgroundColor: "#facc1580" },
              ]}
            >
              {piece ? (
                <ChessPieceIcon
                  type={piece.toLowerCase() as PieceType}
                  color={piece === piece.toUpperCase() ? "w" : "b"}
                  size={size * 0.82}
                />
              ) : marked ? (
                <View style={styles.dot} />
              ) : visited >= 0 ? (
                // Sized to the square, so the system text size leaves the
                // number alone: scaled, it ran out of the square.
                <Text allowFontScaling={false} style={styles.visit}>
                  {visited + 1}
                </Text>
              ) : null}
              {kind !== "memory" &&
                !state.hidden &&
                state.selected === square && (
                  <View pointerEvents="none" style={styles.selection} />
                )}
            </Pressable>
          );
        }}
      />
      <Text
        {...statusRegion}
        style={[styles.text, { color: colors.foreground }]}
      >
        {status}
      </Text>
      {kind === "fen" && (
        <Text selectable style={[styles.fen, { color: colors.foreground }]}>
          rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR
        </Text>
      )}
      <View style={styles.actions}>
        <Button
          variant="secondary"
          title={
            kind === "memory" ? (state.hidden ? t.reveal : t.hide) : t.flip
          }
          onPress={() =>
            setState((s) =>
              kind === "memory"
                ? { ...s, hidden: !s.hidden }
                : { ...s, flipped: !s.flipped },
            )
          }
        />
        <Button
          variant="ghost"
          title={t.reset}
          onPress={() => setState(initialDiagramState)}
        />
      </View>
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
  text: { fontSize: 14, lineHeight: 22 },
  fen: { fontSize: 13 },
  square: { alignItems: "center", justifyContent: "center" },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#164e63",
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  visit: {
    color: "#111827",
    backgroundColor: "#ffffff",
    borderRadius: 4,
    paddingHorizontal: 3,
    fontSize: 12,
  },
  selection: {
    ...StyleSheet.absoluteFill,
    borderWidth: 3,
    borderColor: "#854d0e",
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
