import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { replayMoves } from "@blindfold-chess/features/chess-core";
import type { GamePreferences } from "@blindfold-chess/features/game-preferences";
import {
  AUTO_FILL_ALL_THRESHOLD,
  DONT_KNOW_PROMPT_THRESHOLD,
  countCurrentMoveMistakes,
} from "@blindfold-chess/features/recall";
import {
  SIDES,
  type AlgebraicNotation,
  type Side,
} from "@blindfold-chess/types";

import {
  BottomSheet,
  Button,
  ProgressBar,
  Screen,
} from "../../../../components";
import {
  ButtonInput,
  InlineBoard,
  MoveHistory,
} from "../../../../features/ai-game/components";
import { recallFeedbackTitle } from "../../../../features/recall/lib/feedback";
import { readRecallPgn } from "../../../../features/recall/lib/pgn";
import { encodeRecallLog } from "../../../../features/recall/lib/result-params";
import {
  autoFillAll,
  createRecallState,
  isRecallComplete,
  revealRecallMove,
  setAutoOpponent,
  submitRecallMove,
  type RecallState,
} from "../../../../features/recall/recall-state";
import { useRecallSettings } from "../../../../features/recall/settings";
import { answerHaptics } from "../../../../lib/answer-haptics";
import {
  GamePreferencesOverride,
  useGamePreferences,
} from "../../../../lib/game-preferences";
import { parseEnumParam } from "../../../../lib/route-params";
import { HeaderIconButton } from "../../../../navigation/HeaderIconButton";
import { useReturnToGame } from "../../../../navigation/use-return-to-game";
import { useCloseSession } from "../../../../navigation/use-close-session";
import { fontSize, spacing, useTheme } from "../../../../theme";

type Params = {
  pgn: string;
  color: string;
  /**
   * "setup" when opened from the recall setup screen, `FROM_GAME` when
   * opened from an AI game's moves sheet (the × and the summary then lead
   * back to the game).
   */
  from?: string;
};

/**
 * The board is always the tap-to-show kind here, whatever the player's
 * `boardVisibility`. Recall tests what the player remembers: an open board
 * would put the answer in view, and no board at all would leave "I don't
 * know" as the only way to check a position. The covered board lets the
 * player look when they choose to and keeps the board's footprint, so the
 * keypad stays where it is. The web follows the preference instead.
 */
const RECALL_BOARD: Partial<GamePreferences> = { boardVisibility: "peek" };

/**
 * Recall (the web's `/practice/recall/session`), laid out as an AI game so
 * the two read as one screen: the progress bar, the covered board, one line
 * for the latest move's result, the SAN keypad, then recall's own controls
 * ("I don't know" and "Auto-fill opponent's moves"). The moves entered so
 * far are off the screen, behind the list icon in the header, as an AI
 * game's are: a list always in view is the game written out.
 *
 * A wrong move is logged and can be tried again; after three on one move
 * the session offers the answer, and from the second "I don't know" it
 * offers "Auto-fill All". The finished run goes to the summary with the
 * whole move log. "Auto-fill opponent's moves" is remembered on the device
 * (`useRecallSettings`), so the next recall, however it is opened, starts
 * where the player left it.
 */
export default function RecallSession() {
  const params = useLocalSearchParams<Params>();
  const game = useMemo(() => readRecallPgn(params.pgn ?? ""), [params.pgn]);
  const { close } = useCloseSession("/practice/recall");
  const { settings, isLoaded, updateSettings } = useRecallSettings();
  const { updatePreferences } = useGamePreferences();
  useReturnToGame({ from: params.from, confirm: true });

  useEffect(() => {
    if (!game) close();
  }, [game, close]);

  if (!game || !isLoaded) return <Screen>{null}</Screen>;
  return (
    <GamePreferencesOverride
      overrides={RECALL_BOARD}
      onUpdate={updatePreferences}
    >
      <RecallRun
        params={params}
        moves={game.moves}
        startingFen={game.hasFen ? game.startingFen : undefined}
        fullStartingFen={game.startingFen}
        firstMover={game.firstMover}
        startMoveNumber={game.startMoveNumber}
        initialAutoOpponent={settings.autoOpponent}
        onAutoOpponentChange={(autoOpponent) =>
          updateSettings({ autoOpponent })
        }
      />
    </GamePreferencesOverride>
  );
}

function RecallRun({
  params,
  moves,
  startingFen,
  fullStartingFen,
  firstMover,
  startMoveNumber,
  initialAutoOpponent,
  onAutoOpponentChange,
}: {
  params: Params;
  moves: AlgebraicNotation[];
  startingFen: string | undefined;
  fullStartingFen: string;
  firstMover: Side;
  startMoveNumber: number;
  initialAutoOpponent: boolean;
  onAutoOpponentChange: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const { colors, feedbackColors } = useTheme();
  const playerColor = parseEnumParam<Side>(params.color, SIDES, "white");
  const positions = useMemo(
    () => replayMoves(moves, fullStartingFen),
    [moves, fullStartingFen],
  );

  const [state, setState] = useState(() =>
    createRecallState({
      moves,
      firstMover,
      startMoveNumber,
      playerColor,
      autoOpponent: initialAutoOpponent,
    }),
  );
  const [revealed, setRevealed] = useState(false);
  const [flipped, setFlipped] = useState(playerColor === "black");
  const [movesOpen, setMovesOpen] = useState(false);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={styles.headerButtons}>
          <HeaderIconButton
            icon="list"
            accessibilityLabel={t("recall.moves")}
            onPress={() => setMovesOpen(true)}
            testID="recall-moves"
          />
          <HeaderIconButton
            icon="swap-vertical"
            accessibilityLabel={t("aiGame.session.flipBoard")}
            onPress={() => setFlipped((current) => !current)}
          />
        </View>
      ),
    });
  }, [navigation, t]);

  const complete = isRecallComplete(state);
  const handedOff = useRef(false);
  useEffect(() => {
    if (!complete || handedOff.current) return;
    handedOff.current = true;
    router.replace({
      pathname: "/practice/recall/result",
      params: {
        pgn: params.pgn,
        color: playerColor,
        from: params.from ?? "",
        log: encodeRecallLog(state.log),
      },
    });
  }, [complete, state.log, router, params, playerColor]);

  if (complete) return <Screen edges={[]}>{null}</Screen>;

  const position = positions[state.index] ?? positions[positions.length - 1];
  const played = moves.slice(0, state.index);
  const offerAnswer =
    countCurrentMoveMistakes(state.log) >= DONT_KNOW_PROMPT_THRESHOLD;
  const feedback = state.lastFeedback;

  // An opened board closes once the game moves on, as an AI game's closes
  // once the player's move is accepted: each look is at one position.
  const advance = (next: RecallState) => {
    if (next.index !== state.index) setRevealed(false);
    setState(next);
  };

  const handleSubmit = (san: string) => {
    const next = submitRecallMove(state, san);
    answerHaptics(next.lastFeedback?.type === "correct");
    advance(next);
  };

  const confirmAutoFillAll = () =>
    Alert.alert(
      t("recall.confirmAutoFillAllTitle"),
      t("recall.confirmAutoFillAllMessage"),
      [
        { text: t("recall.cancel"), style: "cancel" },
        {
          text: t("recall.autoFillAll"),
          onPress: () => setState((s) => autoFillAll(s)),
        },
      ],
    );

  return (
    <Screen edges={["bottom"]}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <ProgressBar current={state.index} total={moves.length} />

        <InlineBoard
          fen={position.fen}
          moves={played}
          startingFen={startingFen}
          playerColor={playerColor}
          flipped={flipped}
          revealed={revealed}
          onReveal={() => setRevealed(true)}
          thinking={false}
          announcedAiMove={null}
        />

        {/* One line kept whether or not there is a result, as the AI game's
            error line is, so the keypad does not move under the player's
            finger from one move to the next. */}
        <Text
          numberOfLines={1}
          accessibilityLiveRegion="polite"
          style={[
            styles.feedback,
            {
              color:
                feedback?.type === "incorrect"
                  ? feedbackColors.error
                  : feedback?.type === "correct"
                    ? feedbackColors.success
                    : colors.mutedForeground,
            },
          ]}
          testID="recall-feedback"
        >
          {feedback ? recallFeedbackTitle(feedback, t) : ""}
        </Text>

        <ButtonInput fen={position.fen} onSubmit={handleSubmit} />

        <View style={styles.actions}>
          {offerAnswer && (
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.prompt, { color: colors.mutedForeground }]}
            >
              {t("recall.dontKnowPrompt")}
            </Text>
          )}
          <View style={styles.actionRow}>
            <Button
              title={
                offerAnswer ? t("recall.revealAnswer") : t("recall.dontKnow")
              }
              icon="help-circle"
              variant={offerAnswer ? "primary" : "secondary"}
              onPress={() => advance(revealRecallMove(state))}
              testID="recall-dont-know"
            />
            {state.dontKnowCount >= AUTO_FILL_ALL_THRESHOLD && (
              <Button
                title={t("recall.autoFillAll")}
                icon="checkmark"
                variant="outline"
                onPress={confirmAutoFillAll}
                testID="recall-auto-fill-all"
              />
            )}
          </View>
        </View>

        <View style={styles.switchRow}>
          <Switch
            value={state.autoOpponent}
            onValueChange={(on) => {
              onAutoOpponentChange(on);
              advance(setAutoOpponent(state, on));
            }}
            testID="recall-auto-opponent"
          />
          <Text style={[styles.switchLabel, { color: colors.mutedForeground }]}>
            {t("recall.autoOpponentMoves")}
          </Text>
        </View>
      </ScrollView>

      <BottomSheet
        visible={movesOpen}
        onClose={() => setMovesOpen(false)}
        title={t("recall.moves")}
      >
        <MoveHistory moves={played} startingFen={startingFen} />
      </BottomSheet>
    </Screen>
  );
}

/** The feedback line's height, kept whether or not a result is showing. */
const FEEDBACK_LINE_HEIGHT = 20;

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  // The AI game's spacing: the board and the keypad fit one phone screen.
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  headerButtons: {
    flexDirection: "row",
    alignItems: "center",
  },
  feedback: {
    fontSize: fontSize.sm,
    lineHeight: FEEDBACK_LINE_HEIGHT,
    minHeight: FEEDBACK_LINE_HEIGHT,
    textAlign: "center",
  },
  actions: {
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  prompt: {
    fontSize: fontSize.sm,
    textAlign: "center",
  },
  actionRow: {
    flexDirection: "row",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  switchLabel: {
    fontSize: fontSize.sm,
    flexShrink: 1,
  },
});
