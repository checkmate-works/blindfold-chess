import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { STARTING_FEN } from "@blindfold-chess/features/chess-core/fen";
import type { PieceColor } from "@blindfold-chess/types";
import { EMPTY_PLACEMENT } from "@blindfold-chess/features/chess-core/fen";

import {
  BottomBar,
  BottomBarCaption,
  Button,
  ListSection,
  Screen,
  SegmentedControl,
  TextField,
} from "../../../components";
import { PositionDetails } from "../../../features/ai-game/components/PositionDetails";
import { usePositionStart } from "../../../features/ai-game/hooks/usePositionStart";
import { encodeStartParams } from "../../../features/ai-game/lib/start-params";
import {
  BoardTools,
  FenBoardEditor,
  useFlipHeaderButton,
} from "../../../features/fen/components";
import { isBoardEmpty } from "../../../features/fen/lib/board";
import { spacing, useTheme } from "../../../theme";

/**
 * Game from a position (局面から対局): a position set up on a board, then
 * Next to the setup screen (`/play/ai-game`) with it as the game's start.
 *
 * @description
 * From the top: the board editor (`FenBoardEditor`, starting empty), the
 * side to move (White / Black), the castling rights and the en-passant
 * target behind a closed "Advanced settings" row (`PositionDetails`), a box
 * to paste a FEN into, and above Next one line on whether the position can
 * start a game. Everything is held by `usePositionStart`: the editor is
 * handed its FEN and only the placement it gives back is read, so there is
 * one owner of the side to move and the rights.
 *
 * Nothing about the position is checked here by hand. Whether it can start
 * a game is the shared `resolveFenStart`, the check the web's position form
 * applies, so both refuse the same positions (empty, no king, already
 * checkmate or stalemate, too few pieces to mate) with the same reasons;
 * the castling rights and targets offered, and dropped as the board
 * changes, are the shared `clampFenParts`, `getCastlingAvailability` and
 * `getEnPassantAvailability` of `@blindfold-chess/features/chess-core/fen-fields`.
 * Next is off whenever the position cannot start a game.
 *
 * The web's form ties the side to move to the colour the player picks. Here
 * the side to move is chosen on this screen and the colour on the setup
 * screen, because the setup screen already takes a `fen` and lets the
 * colour be chosen apart from the side to move; tying the two as the web
 * does would change how the setup screen behaves for every other start. So
 * Next sends only the FEN (`encodeStartParams`, no moves, no colour). For
 * the same reason a position whose side NOT to move is in check, which the
 * web answers by flipping the player's colour, is answered here by asking
 * for the other side to move, and Next stays off until it is changed.
 *
 * The FEN box is not on the web's form: on a phone, pasting a FEN is far
 * quicker than placing pieces one at a time, and the app's setup screen
 * took a FEN before this screen existed. A FEN is applied when the player
 * confirms it (the keyboard's return key, or the link under the box), and
 * replaces the board, the side to move and the advanced settings; the box
 * then empties, since the board is what is edited from there on. A FEN
 * whose placement cannot be read changes nothing and says so under the box.
 *
 * Everything is worked out on the device, so a signed-out player uses the
 * screen as is.
 */
export default function PositionStartScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const position = usePositionStart();
  const [flipped, setFlipped] = useState(false);
  const [fenText, setFenText] = useState("");
  const [fenUnreadable, setFenUnreadable] = useState(false);

  useFlipHeaderButton(() => setFlipped((was) => !was));

  const sideOptions: readonly { value: PieceColor; label: string }[] = [
    { value: "w", label: t("aiGame.setup.white") },
    { value: "b", label: t("aiGame.setup.black") },
  ];

  const applyFen = () => {
    if (fenText.trim() === "") return;
    if (position.applyFen(fenText)) {
      setFenText("");
      setFenUnreadable(false);
    } else {
      setFenUnreadable(true);
    }
  };

  const { resolution, correctedSideToMove } = position;
  // aiGame.starts.position.positionValid,
  // aiGame.starts.position.errors.positionEmpty,
  // aiGame.starts.position.errors.positionInvalid,
  // aiGame.starts.position.errors.positionAlreadyCheckmate,
  // aiGame.starts.position.errors.positionAlreadyStalemate,
  // aiGame.starts.position.errors.positionInsufficientMaterial,
  // aiGame.starts.position.errors.positionCheckCorrected.white,
  // aiGame.starts.position.errors.positionCheckCorrected.black
  const statusKey = resolution.ok
    ? "aiGame.starts.position.positionValid"
    : correctedSideToMove
      ? `aiGame.starts.position.errors.positionCheckCorrected.${correctedSideToMove === "w" ? "white" : "black"}`
      : `aiGame.starts.position.errors.${resolution.error}`;
  // An empty board is where the screen starts: its line is the first
  // instruction, not a mistake, so it is grey like the valid one.
  const statusIsError = !resolution.ok && resolution.error !== "positionEmpty";

  const handleNext = () => {
    if (!resolution.ok) return;
    router.push({
      pathname: "/play/ai-game",
      params: encodeStartParams(resolution.value),
    });
  };

  return (
    <Screen edges={[]}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View style={styles.board}>
          <BoardTools
            boardEmpty={isBoardEmpty(position.fen)}
            onClear={() => position.setBoard(EMPTY_PLACEMENT)}
            onLoadStart={() => position.applyFen(STARTING_FEN)}
          />
          <FenBoardEditor
            fen={position.fen}
            onFenChange={position.setBoard}
            flipped={flipped}
          />
        </View>
        <ListSection title={t("aiGame.starts.position.sideToMove")}>
          <View style={styles.panelBody}>
            <SegmentedControl
              options={sideOptions}
              value={position.sideToMove}
              onChange={position.setSideToMove}
              testIDPrefix="position-side-"
            />
          </View>
        </ListSection>
        <PositionDetails
          castling={position.castling}
          castlingAvailability={position.castlingAvailability}
          onCastlingChange={position.setCastlingRight}
          enPassant={position.enPassant}
          enPassantSquares={position.enPassantSquares}
          onEnPassantChange={position.setEnPassant}
        />
        <TextField
          label={t("aiGame.starts.position.fenLabel")}
          value={fenText}
          onChangeText={(text) => {
            setFenText(text);
            setFenUnreadable(false);
          }}
          onSubmitEditing={applyFen}
          placeholder={STARTING_FEN}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="done"
          error={fenUnreadable}
          hint={
            fenUnreadable
              ? t("aiGame.starts.position.fenUnreadable")
              : t("aiGame.starts.position.fenHint")
          }
          hintAction={
            fenText.trim() === ""
              ? undefined
              : {
                  title: t("aiGame.starts.position.fenApply"),
                  onPress: applyFen,
                }
          }
          testID="position-fen-input"
        />
      </ScrollView>
      <BottomBar>
        <BottomBarCaption
          style={statusIsError ? { color: colors.destructive } : undefined}
        >
          {t(statusKey)}
        </BottomBarCaption>
        <Button
          title={t("common.next")}
          icon="arrow-forward"
          onPress={handleNext}
          disabled={!resolution.ok}
          size="lg"
          fullWidth
          testID="position-start-next"
        />
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  board: {
    gap: spacing.sm,
  },
  panelBody: {
    padding: spacing.md,
  },
});
