import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import type { BlindfoldDisplaySettings } from "@blindfold-chess/features/board-display";
import { LEGAL_MOVES_PIECE_OF } from "@blindfold-chess/features/legal-moves";
import {
  ChessPieceIcon,
  NewMemberIcon,
  PracticeIcon,
  isPracticeIconName,
} from "@blindfold-chess/icons";
import type { PieceType, Square } from "@blindfold-chess/types";

import { StaticBoard } from "../../components/StaticBoard";
import { TrophyMark } from "../../components/ToneMarks";
import { useFenSquares } from "../../components/use-fen-squares";
import { borderRadius, useTheme } from "../../theme";
import { BoardAnnotationLayer } from "../chunks/BoardAnnotationLayer";
import type { BoardAnnotations } from "../chunks/chunks-api";
import { GUIDE_COLORS } from "../guides/visual-aids/GuideBoard";
import { ACTIVITY_THUMBNAIL } from "./ActivityCard";

/**
 * What stands at the leading edge of a timeline item, as on the web: the
 * board of what it is about, or for what has no position a grey tile with an
 * icon. All of it is decoration; the card's label says what it shows.
 */

const THUMBNAIL_BOARD = {
  maxSize: ACTIVITY_THUMBNAIL,
  horizontalInset: 0,
  showCoordinates: false,
} as const;

/** A position, with the arrows and circles its author drew on it. */
export function PositionThumbnail({
  fen,
  flipped,
  annotations,
  display,
}: {
  readonly fen: string;
  /** Seen from Black's side. */
  readonly flipped?: boolean;
  /** Drawn from White's side only, so not with `flipped`. */
  readonly annotations?: BoardAnnotations;
  /** How the game the position is from was played; plain pieces without it. */
  readonly display?: BlindfoldDisplaySettings | null;
}) {
  const renderSquare = useFenSquares(fen, display);
  return (
    <StaticBoard
      {...THUMBNAIL_BOARD}
      flipped={flipped}
      renderSquare={renderSquare}
      renderOverlay={
        annotations
          ? (size) => (
              <BoardAnnotationLayer annotations={annotations} size={size} />
            )
          : undefined
      }
    />
  );
}

/** An empty board with one square ringed in the web's yellow. */
export function SquareThumbnail({ square: marked }: { square: string }) {
  return (
    <StaticBoard
      {...THUMBNAIL_BOARD}
      renderSquare={(square: Square) =>
        square === marked ? (
          <View style={[StyleSheet.absoluteFill, styles.ring]} />
        ) : null
      }
    />
  );
}

function Tile({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: colors.muted }]}>
      {children}
    </View>
  );
}

export function ArticleThumbnail() {
  const { colors } = useTheme();
  return (
    <Tile>
      <Ionicons
        name="document-text-outline"
        size={32}
        color={colors.linkPrimary}
      />
    </Tile>
  );
}

export function MemberJoinedThumbnail() {
  const { colors } = useTheme();
  return (
    <Tile>
      <NewMemberIcon size={32} color={colors.linkPrimary} />
    </Tile>
  );
}

/**
 * The shared selection-to-piece table, looked up by an arbitrary board key:
 * one of another module is not a selection and has no piece.
 */
const PIECE_OF: Readonly<Record<string, PieceType | null>> =
  LEGAL_MOVES_PIECE_OF;

/**
 * The leaderboard a member rose on: the piece it is about, a question mark
 * for a random setting, or the practice's own icon, with a cup at the
 * corner.
 */
export function LeaderboardThumbnail({
  module,
  boardKey,
}: {
  readonly module: string;
  readonly boardKey: string;
}) {
  const { colors } = useTheme();
  const piece = PIECE_OF[boardKey];
  const icon = () => {
    if (boardKey === "random") {
      return <Ionicons name="help" size={40} color={colors.foreground} />;
    }
    if (piece) return <ChessPieceIcon type={piece} color="w" size={48} />;
    // A practice only a newer server has draws an empty tile.
    return isPracticeIconName(module) ? (
      <PracticeIcon name={module} size={40} color={colors.foreground} />
    ) : null;
  };
  return (
    <>
      <Tile>{icon()}</Tile>
      <TrophyMark size={20} style={styles.trophy} />
    </>
  );
}

const styles = StyleSheet.create({
  ring: {
    borderWidth: 2,
    borderColor: GUIDE_COLORS.ring,
  },
  tile: {
    width: 64,
    height: 64,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: borderRadius.lg,
  },
  trophy: {
    position: "absolute",
    right: 0,
    bottom: 0,
  },
});
