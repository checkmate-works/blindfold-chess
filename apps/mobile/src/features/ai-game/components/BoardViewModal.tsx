import { Modal, Pressable, StyleSheet } from "react-native";
import type { Side } from "@blindfold-chess/types";
import { ChessBoard } from "./ChessBoard";
import { boardSideInset } from "../../../theme";

type BoardViewModalProps = {
  visible: boolean;
  onClose: () => void;
  fen: string;
  playerColor: Side;
  lastMove?: { from: string; to: string } | null;
};

export function BoardViewModal({
  visible,
  onClose,
  fen,
  playerColor,
  lastMove = null,
}: BoardViewModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.content}>
          <ChessBoard
            fen={fen}
            flipped={playerColor === "black"}
            playerColor={playerColor}
            lastMove={lastMove}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.7)",
    justifyContent: "center",
    alignItems: "center",
  },
  // The board's own margin (`useChessBoardSize` sizes it to the screen
  // less `boardSideInset` a side); a wider padding here pushed it off the
  // right edge.
  content: {
    width: "100%",
    paddingHorizontal: boardSideInset,
  },
});
