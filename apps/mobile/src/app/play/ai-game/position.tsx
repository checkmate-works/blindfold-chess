import { useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  BottomBar,
  BottomBarCaption,
  Button,
  Screen,
} from "../../../components";
import { PositionSetupFields } from "../../../features/ai-game/components/PositionSetupFields";
import { usePositionStart } from "../../../features/ai-game/hooks/usePositionStart";
import { encodeStartParams } from "../../../features/ai-game/lib/start-params";
import { useFlipHeaderButton } from "../../../features/fen/components";
import { spacing, useTheme } from "../../../theme";

/**
 * Game from a position (局面から対局): a position set up on a board, then
 * Next to the setup screen (`/play/ai-game`) with it as the game's start.
 *
 * @description
 * The position is set up with `PositionSetupFields`, starting from an empty
 * board, and above Next one line says whether it can start a game.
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
 * Everything is worked out on the device, so a signed-out player uses the
 * screen as is.
 */
export default function PositionStartScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const position = usePositionStart();
  const [flipped, setFlipped] = useState(false);

  useFlipHeaderButton(() => setFlipped((was) => !was));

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
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
      >
        <PositionSetupFields position={position} flipped={flipped} />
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
});
