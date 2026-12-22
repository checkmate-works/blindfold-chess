import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, View, Text, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import * as Crypto from "expo-crypto";
import { isValidSkillLevel } from "@blindfold-chess/features/ai-game";
import { gameWinQualification } from "@blindfold-chess/features/dojo-journey";
import {
  findDisambiguations,
  generatePgn,
} from "@blindfold-chess/features/chess-core";
import { STARTING_FEN } from "@blindfold-chess/features/chess-core/fen";
import {
  type GamePreferences,
  pickPerGamePreferences,
} from "@blindfold-chess/features/game-preferences";
import {
  findLastAiMoveNotation,
  getMovingSide,
} from "@blindfold-chess/features/game-play";
import {
  type GamePlaySettings,
  type MoveOperationLog,
  type OperationTotals,
  type PlaySettingsChangeEntry,
  hidesAnyPiece,
  sumOperationLogs,
} from "@blindfold-chess/features/game-record";
import {
  type MoveSquares,
  resolveLosingColor,
  resolveTerminationMark,
} from "@blindfold-chess/features/board-display";
import { useAiReplyChip } from "@blindfold-chess/features/game-play/client";
import {
  SIDES,
  type AlgebraicNotation,
  type Side,
} from "@blindfold-chess/types";

import { useAuth } from "../../../../auth/use-auth";
import { useArmSignUpOffer } from "../../../../features/account/use-arm-sign-up-offer";
import { StockfishWebView } from "../../../../features/ai-game/engine";
import {
  AmbiguousMoveHint,
  InlineBoard,
  MoveHistory,
  GameFinishSheet,
  GameInfo,
  GameMenuSheet,
  LegalMovesHint,
  ResultHeadline,
} from "../../../../features/ai-game/components";
import {
  useAiGameExpGrant,
  useAiVersus,
  useGameSession,
} from "../../../../features/ai-game/hooks";
import type {
  PlayerResult,
  SkillLevel,
} from "../../../../features/ai-game/lib/types";
import type { GameTermination } from "../../../../features/ai-game/hooks";
import {
  buildRankEvidence,
  playSettingsChanges,
  playSettingsOf,
} from "../../../../features/ai-game/lib/rank-evidence";
import {
  decodeStartParams,
  playedPlies,
  playAgainParams,
  setupPliesOf,
} from "../../../../features/ai-game/lib/start-params";
import { RankUpSheet } from "../../../../features/dojo/RankUpSheet";
import { rankUpHeadline } from "../../../../features/dojo/rank-up";
import {
  decodeGamePrefsParam,
  pickValidPerGamePreferences,
} from "../../../../features/ai-game/lib/game-prefs-param";
import {
  isInProgress,
  loadSavedGame,
  saveGame,
} from "../../../../features/game-history/game-history";
import { gamePositionCheckSessionParams } from "../../../../features/fen/lib/route-params";
import { FROM_GAME } from "../../../../navigation/from-game";
import { postScreenNotice } from "../../../../navigation/screen-notice";
import { differsFromStart } from "../../../../features/game-history/session-changes";
import { useCloseSession } from "../../../../navigation/use-close-session";
import {
  GamePreferencesOverride,
  useGamePreferences,
} from "../../../../lib/game-preferences";
import { parseEnumParam } from "../../../../lib/route-params";
import {
  BottomSheet,
  Button,
  ListSection,
  Screen,
  SessionPanes,
  SessionScreen,
  Snackbar,
} from "../../../../components";
import { perGameSettingRows } from "../../../../features/settings/per-game-setting-rows";
import {
  MoveInputDock,
  type MoveInputSource,
  useMoveInput,
} from "../../../../features/move-input";
import { useShakeUndoSettings } from "../../../../features/ai-game/shake-undo/settings";
import { useShakeUndoRequest } from "../../../../features/ai-game/shake-undo/use-shake-undo-request";
import { HeaderIconButton } from "../../../../navigation/HeaderIconButton";
import { SessionTopBar } from "../../../../navigation/SessionTopBar";
import { useLiveRegion } from "../../../../lib/live-region";
import { useTheme, boardSideInset, fontSize, spacing } from "../../../../theme";

/** Everything a session starts from: a new game's choices or a saved game. */
type GameSetup = {
  /** The saved game's id. A UUID, because the Exp grant is keyed by it. */
  gameId: string;
  playerColor: Side;
  skillLevel: SkillLevel;
  startingFen?: string;
  moves: AlgebraicNotation[];
  /**
   * How many of `moves` were on the board before the game began (an
   * opening's line, a PGN's moves); absent for none. A new game's are all of
   * its starting moves, a resumed game's are what it was saved with.
   */
  setupPlies?: number;
  operationLogs: MoveOperationLog[];
  /** This game's preferences, laid over the global ones. */
  gamePrefs: Partial<GamePreferences>;
  /** Whether the game was picked up from the history. */
  resumed: boolean;
  /**
   * A resumed game's start-of-game display settings, as first taken; a new
   * game takes its own once its preferences are known. Absent on a game
   * saved before they were kept, which then never gets one.
   */
  playSettings?: GamePlaySettings;
  /** A resumed game's mid-game settings changes so far. */
  playSettingsLog: PlaySettingsChangeEntry[];
  /** A resumed game's lifetime operation totals; a new game starts at 0. */
  operationTotals?: OperationTotals;
};

function skillLevelOf(value: number): SkillLevel {
  return isValidSkillLevel(value) ? value : 5;
}

/**
 * The finished game's headline as one line to announce, in the words and
 * order of `ResultHeadline`'s own label: "You Win!, Checkmate", "Draw",
 * and for a resignation "You resigned, You Lose". Kept beside the
 * announcement rather than inside `ResultHeadline`, which is also drawn in
 * the finish sheet, where it must not be announced a second time.
 */
function resultHeadlineText(
  t: TFunction,
  result: PlayerResult,
  termination: GameTermination,
): string {
  // aiGame.result.<PlayerResult>: aiGame.result.win, aiGame.result.loss, aiGame.result.draw
  const resultLabel = t(`aiGame.result.${result}`);
  if (termination === "resignation") {
    return `${t("aiGame.session.resigned")}, ${resultLabel}`;
  }
  if (termination === "draw") return resultLabel;
  // aiGame.result.termination.<checkmate|stalemate>: aiGame.result.termination.checkmate, aiGame.result.termination.stalemate
  return `${resultLabel}, ${t(`aiGame.result.termination.${termination}`)}`;
}

/**
 * The AI game, new or resumed.
 *
 * A new game comes with its setup's choices as route params (`playerColor`,
 * `skillLevel`, `gamePrefs`, and the start, `fen` and `moves`, read by
 * `decodeStartParams`; a game sent without `gamePrefs` plays under the
 * global preferences). Its starting moves are the moves set up before it
 * (`setupPlies`): on the board and in the game's record, but not the
 * player's, so nothing that asks whether the game has been played counts
 * them (`playedPlies`). A game picked up
 * from the history comes as `resume`, the saved game's id, and everything
 * else is read from the device, so the game continues from the position,
 * the operation record and the settings it was left with.
 */
export default function AiGameSession() {
  const params = useLocalSearchParams<{
    playerColor?: string;
    skillLevel?: string;
    gamePrefs?: string;
    fen?: string;
    moves?: string;
    resume?: string;
  }>();
  const { close } = useCloseSession("/play");

  // Built once: a new game's id must not change between renders.
  const [setup, setSetup] = useState<GameSetup | null>(() => {
    if (params.resume) return null;
    // A deep link can carry anything. The setup screen has already said so
    // when it could not read the start, and sent none; a start that still
    // does not read here begins from the standard position.
    const decoded = decodeStartParams({ fen: params.fen, moves: params.moves });
    const start = decoded.ok ? decoded.value : { moves: [] };
    const setupPlies = setupPliesOf(start);
    return {
      gameId: Crypto.randomUUID(),
      playerColor: parseEnumParam<Side>(params.playerColor, SIDES, "white"),
      skillLevel: skillLevelOf(Number(params.skillLevel)),
      ...(start.startingFen ? { startingFen: start.startingFen } : {}),
      moves: start.moves,
      ...(setupPlies !== undefined ? { setupPlies } : {}),
      operationLogs: [],
      gamePrefs: decodeGamePrefsParam(params.gamePrefs),
      resumed: false,
      playSettingsLog: [],
    };
  });

  const resumeId = params.resume;
  useEffect(() => {
    if (!resumeId) return;
    let active = true;
    void loadSavedGame(resumeId).then((saved) => {
      if (!active) return;
      // Deleted meanwhile, or already finished: there is nothing to play.
      if (!saved || !isInProgress(saved)) {
        close();
        return;
      }
      setSetup({
        gameId: saved.id,
        playerColor: saved.playerColor,
        skillLevel: skillLevelOf(saved.skillLevel),
        startingFen: saved.startingFen,
        moves: saved.moves as AlgebraicNotation[],
        setupPlies: saved.setupPlies,
        operationLogs: saved.operationLogs ?? [],
        gamePrefs: pickValidPerGamePreferences(saved.gamePrefs),
        resumed: true,
        playSettings: saved.playSettings,
        playSettingsLog: saved.playSettingsLog ?? [],
        // A game saved before the totals were kept starts from what its
        // per-move logs still show, as the web does for its legacy games:
        // a floor, since an undo erased its move's peeks from the logs.
        // Such a game has no start snapshot either, so it never counts
        // toward a rank and the floor only keeps its record monotonic.
        operationTotals:
          saved.operationTotals ?? sumOperationLogs(saved.operationLogs ?? []),
      });
    });
    return () => {
      active = false;
    };
  }, [resumeId, close]);

  if (!setup) return <Screen>{null}</Screen>;
  return <AiGameWithPreferences setup={setup} />;
}

/**
 * Lays the game's own preferences over the global ones for everything
 * below, so the board and the input read this game's values without knowing
 * it. Changes made mid-game land here, not in the stored preferences.
 */
function AiGameWithPreferences({ setup }: { setup: GameSetup }) {
  const [overrides, setOverrides] = useState(setup.gamePrefs);
  const updateOverrides = useCallback(
    (updates: Partial<GamePreferences>) =>
      setOverrides((current) => ({ ...current, ...updates })),
    [],
  );

  return (
    <GamePreferencesOverride overrides={overrides} onUpdate={updateOverrides}>
      <AiGameBoard setup={setup} />
    </GamePreferencesOverride>
  );
}

function AiGameBoard({ setup }: { setup: GameSetup }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const {
    preferences,
    isLoaded: preferencesLoaded,
    updatePreferences,
  } = useGamePreferences();
  // The board starts from the player's side and can be turned round.
  const [flipped, setFlipped] = useState<boolean | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [movesOpen, setMovesOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // The top inset is padded from the provider's value rather than left to
  // `Screen`'s `SafeAreaView`: in a header-less screen of the full-screen
  // session modal the view's own top inset comes out as 0 on iOS, which put
  // the top row under the status bar. `PracticeSessionScreen` does the same.
  const insets = useSafeAreaInsets();
  const { gameId, playerColor, skillLevel } = setup;
  const start = setup;
  // "Play again" reveals the setup screen under the modal, which still holds
  // this game's settings. A game resumed from the play tab or the saved
  // games has no setup underneath, so the setup is opened over
  // whatever is (`closeOnto`); it is also the fallback with nothing below.
  // That setup is given this game's own start (`playAgainParams`): the moves
  // set up before it, its starting position when it was not the standard one,
  // and the player's side. Without them a resumed game that began from an
  // opening would be "played again" as a standard game, and its opening could
  // not be played a second time. As on the web, a line set up is sent as that
  // line, a position alone as that position, and a standard game as nothing,
  // so its setup opens with the saved settings as ever.
  const { closeOnto, closeToMenu, closeAndPush } =
    useCloseSession("/play/ai-game");
  const closeToSetup = () =>
    closeOnto("play/ai-game/index", {
      pathname: "/play/ai-game",
      params: playAgainParams(setup),
    });

  const ai = useAiVersus(skillLevel);

  const game = useGameSession({
    playerColor,
    skillLevel,
    getAiMove: ai.getAiMove,
    isAiLoading: ai.isLoading,
    resetAi: ai.reset,
    startingFen: start.startingFen,
    initialMoves: start.moves,
    setupPlies: start.setupPlies,
    initialOperationLogs: start.operationLogs,
    initialOperationTotals: start.operationTotals,
  });
  // Half-moves played in this game, the ones set up before it left out.
  // Every question of whether the game has been played yet (the sign-up
  // offer, recall, the position check, review, publishing, the finish
  // sheet's move count) reads this one count, never `game.moves.length`: a
  // game begun from an opening and resigned at once was never played.
  const played = playedPlies({
    moves: game.moves,
    setupPlies: start.setupPlies,
  });

  // What the 1kyu / 1dan requirements grade (`buildRankEvidence`): the
  // display settings the game started under, taken once — a resumed game
  // keeps the snapshot it was first saved with — and every change the gear
  // makes to them, anchored at the half-moves played. A new game takes its
  // snapshot once the preferences are read: before that they are the
  // defaults, not what the game is played under.
  const [playSettings, setPlaySettings] = useState<
    GamePlaySettings | undefined
  >(() =>
    start.resumed || !preferencesLoaded
      ? start.playSettings
      : playSettingsOf(preferences),
  );
  useEffect(() => {
    if (start.resumed || playSettings || !preferencesLoaded) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
    setPlaySettings(playSettingsOf(preferences));
  }, [start.resumed, playSettings, preferencesLoaded, preferences]);
  const [playSettingsLog, setPlaySettingsLog] = useState(start.playSettingsLog);
  const changeGameSettings = useCallback(
    (updates: Partial<GamePreferences>) => {
      const changes = playSettingsChanges(
        playSettingsOf(preferences),
        playSettingsOf({ ...preferences, ...updates }),
        game.moves.length,
      );
      if (changes.length > 0) {
        setPlaySettingsLog((log) => [...log, ...changes]);
      }
      updatePreferences(updates);
    },
    [preferences, updatePreferences, game.moves.length],
  );

  // The AI's reply is announced where the board would be, for as long as the
  // player chose, and only while the board is out of sight: on an open board
  // the move is already visible.
  const aiReply = useAiReplyChip({
    isAiThinking: game.isAiThinking,
    aiMoveSignal: game.aiMoveSignal,
    durationMs: preferences.aiReplyDuration,
  });
  const announcedAiMove =
    aiReply.active && !aiReply.thinking
      ? findLastAiMoveNotation(game.moves, playerColor, start.startingFen)
      : null;

  // A peek opens the board until the player's next move is accepted, then
  // the mask returns, as on the web. Of the game's events only the player's
  // own move closes it: the AI's reply or an undo leave an opened board
  // open. The player can also close it sooner with the board's eye badge
  // (`hideBoard`), which costs nothing; opening it again is another peek.
  const [revealed, setRevealed] = useState(false);
  const { recordPeek, submitMove: submitGameMove } = game;
  // A move the game refused, while its snackbar is up, as the puzzle's. A
  // typed one (`typed`) stays in the keypad and the snackbar's "Edit"
  // empties it for the next try. One made on the board has nothing to edit,
  // but is announced all the same: a piece that slides back to its square
  // looks exactly like a drag the player cancelled, so without the snackbar
  // the refusal would be told by the error vibration alone, and not at all
  // to a player who has vibration switched off. `count` keys the snackbar, so the same
  // move refused twice is a new snackbar with its own timeout; `ply` ties
  // it to the position it was refused in, so after an undo or the AI's
  // reply the snackbar no longer speaks of the position on the board. The
  // first key typed takes it away (`onEdit`): "Edit" would wipe that key,
  // and the snackbar would sit over the keypad's submit row.
  const [rejected, setRejected] = useState<{
    move: string;
    count: number;
    ply: number;
    typed: boolean;
  } | null>(null);
  const ply = game.moves.length;
  // Moves refused for naming a square two pieces of the kind can reach
  // (`Nd2` with knights on b1 and f3), counted over the game. From the
  // `AMBIGUOUS_HINT_AFTER`th, the latest one's light bulb stays under the
  // keypad until it is read or a move goes through, and only in the
  // position it names (`ply`, as the snackbar's); a later one brings it
  // back, since the player is evidently still caught by it.
  const ambiguousCount = useRef(0);
  const [ambiguous, setAmbiguous] = useState<{
    move: string;
    candidates: string[];
    ply: number;
  } | null>(null);
  // Typed moves refused in a row in this position, for the web's "Show
  // legal moves": from the `LEGAL_MOVES_AFTER`th the offer stays under the
  // keypad until a move goes through. Only typed moves count, as on the
  // web, where a board attempt the board finds no move for is logged but
  // never brings the offer: on the board the player is already looking at
  // the pieces. Kept with the position (`ply`), so an undo starts it over.
  const [refused, setRefused] = useState<{
    ply: number;
    count: number;
  } | null>(null);
  // The position whose legal moves the player has paid to see. The first
  // look in a position counts a hint (`recordMovePeek`), as the web's does;
  // the sheet then opens again freely until the position changes, as the
  // web's list stays open beside the input.
  const [legalMovesPly, setLegalMovesPly] = useState<number | null>(null);
  const { recordMovePeek } = game;
  const openLegalMoves = useCallback(() => {
    if (legalMovesPly === ply) return;
    recordMovePeek();
    setLegalMovesPly(ply);
  }, [legalMovesPly, ply, recordMovePeek]);
  const { currentFen } = game;
  // Returns whether the game took the move. A spoken move played the
  // moment it was heard (`"voice"`) left nothing in the field, so its
  // snackbar has no "Edit".
  const submitMove = useCallback(
    (move: AlgebraicNotation, source: MoveInputSource): boolean => {
      if (submitGameMove(move)) {
        setRevealed(false);
        setRejected(null);
        setAmbiguous(null);
        setRefused(null);
        return true;
      }
      setRejected((prev) => ({
        move,
        count: (prev?.count ?? 0) + 1,
        ply,
        typed: source === "typed",
      }));
      setRefused((prev) => ({
        ply,
        count: (prev?.ply === ply ? prev.count : 0) + 1,
      }));
      const candidates = findDisambiguations(currentFen, move);
      if (candidates.length === 0) return false;
      ambiguousCount.current += 1;
      if (ambiguousCount.current >= AMBIGUOUS_HINT_AFTER) {
        setAmbiguous({ move, candidates, ply });
      }
      return false;
    },
    [submitGameMove, ply, currentFen],
  );
  // A key that changes the typed move, or a heard move put in the field,
  // takes away the snackbar about the previous one.
  const { clearInvalidMove } = game;
  const dropRejected = useCallback(() => {
    clearInvalidMove();
    setRejected(null);
  }, [clearInvalidMove]);
  const canTypeMove =
    !ai.isLoading &&
    game.isPlayerTurn &&
    !game.isAiThinking &&
    game.gameStatus === "in_progress";
  // Whether a confirmation dialog of this screen is up: the take-back's
  // (`confirmUndo`, opened from the game menu or by a shake) and the
  // resignation's (`confirmResign`). The ref keeps a second take-back dialog
  // from opening over the first before the state has re-rendered.
  const [undoPromptOpen, setUndoPromptOpen] = useState(false);
  const undoPromptOpenRef = useRef(false);
  const [resignPromptOpen, setResignPromptOpen] = useState(false);
  // Sheets the hint rows under the dock open: they keep whether they are
  // open, and tell it here only so that a shake waits until they close.
  // The dock's own sheets are `input.sheetOpen`.
  const [hintSheetOpen, setHintSheetOpen] = useState(false);
  // The keypad, the field and spoken moves. A spoken move is played at
  // once, or with `autoSubmit` off put in the dock's field like a typed
  // one, to wait for the submit key; the AI's reply is read aloud.
  const input = useMoveInput({
    fen: currentFen,
    enabled: canTypeMove,
    // The microphone is also closed while the take-back confirmation is up,
    // however it was opened: the noise of the shake that opened it, or the
    // player saying "take back" aloud, could otherwise be heard as the next
    // move.
    suspended: undoPromptOpen,
    onSubmit: submitMove,
    onEdit: dropRejected,
    ply,
    ownMove:
      ply > 0 && getMovingSide(ply - 1, start.startingFen) === playerColor
        ? game.moves[ply - 1]
        : null,
    opponentMoveSignal: game.aiMoveSignal,
    opponentMove: lastAiMove(game.moves, playerColor, start.startingFen),
  });

  // A move made on the board (tap or drag), as on the web: only on an
  // uncovered board (`InlineBoard` enforces that) and only while the player
  // can move. It goes through the same submit, so it is validated, counted
  // and closes a peek like a typed one; the log tags it `'board'`.
  const submitBoardMove = useCallback(
    (san: string) => {
      if (submitGameMove(san as AlgebraicNotation, "board")) {
        setRevealed(false);
        setRefused(null);
      }
    },
    [submitGameMove],
  );
  // A tap or a drop the board found no legal move for. `attempt` is the
  // SAN-shaped label the game record keeps for it (`Nf3`, `exd5`), which is
  // what the snackbar names, as it names a typed move.
  const { recordIllegalBoardMove } = game;
  const rejectBoardMove = useCallback(
    (attempt: string, squares: MoveSquares) => {
      recordIllegalBoardMove(attempt, squares);
      setRejected((prev) => ({
        move: attempt,
        count: (prev?.count ?? 0) + 1,
        ply,
        typed: false,
      }));
    },
    [recordIllegalBoardMove, ply],
  );
  const inProgress = game.gameStatus === "in_progress";
  const shownAmbiguous =
    ambiguous?.ply === ply && inProgress ? ambiguous : null;
  const legalMovesOffered =
    inProgress &&
    (legalMovesPly === ply ||
      (refused?.ply === ply && refused.count >= LEGAL_MOVES_AFTER));
  const canBoardMove =
    !ai.isLoading &&
    game.isPlayerTurn &&
    !game.isAiThinking &&
    game.gameStatus === "in_progress";
  // The screen scrolls, so it stops while a piece is held: otherwise a drag
  // down the board would scroll the screen under the finger.
  const [pieceHeld, setPieceHeld] = useState(false);
  const dismissAiReply = aiReply.dismiss;
  const revealBoard = useCallback(() => {
    setRevealed(true);
    recordPeek();
    dismissAiReply();
  }, [recordPeek, dismissAiReply]);
  const hideBoard = useCallback(() => setRevealed(false), []);

  // Called from the game menu (after its sheet has closed) and by a shake.
  // Every way the dialog closes marks it closed again: either button, and on
  // Android a tap outside it or the back button (`onDismiss`). While it is
  // up, a second call does nothing, so a shake never stacks a second dialog.
  const confirmUndo = () => {
    if (undoPromptOpenRef.current) return;
    undoPromptOpenRef.current = true;
    setUndoPromptOpen(true);
    const closed = () => {
      undoPromptOpenRef.current = false;
      setUndoPromptOpen(false);
    };
    Alert.alert(
      t("aiGame.session.confirmUndoTitle"),
      t("aiGame.session.confirmUndoMessage"),
      [
        { text: t("common.cancel"), style: "cancel", onPress: closed },
        {
          text: t("aiGame.session.confirmUndo"),
          onPress: () => {
            closed();
            game.undo();
          },
        },
      ],
      { cancelable: true, onDismiss: closed },
    );
  };

  // The resignation dialog is not cancelable on Android (the default), so
  // its two buttons are the only ways it closes.
  const confirmResign = () => {
    setResignPromptOpen(true);
    Alert.alert(
      t("aiGame.session.confirmResignTitle"),
      t("aiGame.session.confirmResignMessage"),
      [
        {
          text: t("common.cancel"),
          style: "cancel",
          onPress: () => setResignPromptOpen(false),
        },
        {
          text: t("aiGame.session.confirmResign"),
          style: "destructive",
          onPress: () => {
            setResignPromptOpen(false);
            game.resign();
          },
        },
      ],
    );
  };

  // The game is written to the device after every move, so leaving the
  // screen (or losing the app) never loses it: the history lists it as in
  // progress and opens it again here. A game with no move yet is not worth a
  // row, so saving starts with the first one played (moves set up before
  // the game are not one); a resumed game is already on
  // the device, so it is written again only once it changes
  // (`differsFromStart`). Once written, it is written on every change, even
  // back to where it started.
  const perGamePrefs = useMemo(
    () => pickPerGamePreferences(preferences),
    [preferences],
  );
  const [startPrefsKey] = useState(() => JSON.stringify(perGamePrefs));
  // The audit record compared the same way: a resumed game in which the
  // player only peeked is written too, or the next resume would forget it.
  const recordKey = JSON.stringify({
    totals: game.operationTotals,
    log: playSettingsLog,
  });
  const [startRecordKey] = useState(() => recordKey);
  const hasBeenSaved = useRef(false);
  const lastSave = useRef<Promise<boolean>>(Promise.resolve(true));
  // A new game's start, stamped on its first save and sent unchanged with
  // every save after it. A resumed game sends none: its start (or the lack
  // of one) is already stored, and the store keeps it.
  const createdAt = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (
      !hasBeenSaved.current &&
      !differsFromStart(
        {
          moves: start.moves,
          prefsKey: startPrefsKey,
          recordKey: startRecordKey,
          resumed: start.resumed,
        },
        {
          moves: game.moves,
          result: game.playerResult,
          prefsKey: JSON.stringify(perGamePrefs),
          recordKey,
        },
      )
    ) {
      return;
    }
    hasBeenSaved.current = true;
    const savedAt = new Date().toISOString();
    if (!start.resumed) createdAt.current ??= savedAt;
    // Each write stores the whole game, so whether the game is kept is
    // whether the latest write went through; the closing notice reads it.
    lastSave.current = saveGame({
      id: gameId,
      finishedAt: savedAt,
      ...(createdAt.current ? { createdAt: createdAt.current } : {}),
      playerColor,
      skillLevel,
      ...(game.playerResult ? { result: game.playerResult } : {}),
      moves: [...game.moves],
      startingFen: start.startingFen,
      ...(start.setupPlies !== undefined
        ? { setupPlies: start.setupPlies }
        : {}),
      operationLogs: game.operationLogs,
      gamePrefs: perGamePrefs,
      ...(playSettings ? { playSettings } : {}),
      ...(playSettingsLog.length > 0 ? { playSettingsLog } : {}),
      operationTotals: game.operationTotals,
    }).then(
      () => true,
      () => false,
    );
  }, [
    game.moves,
    game.playerResult,
    game.operationLogs,
    game.operationTotals,
    perGamePrefs,
    playSettings,
    playSettingsLog,
    recordKey,
    gameId,
    playerColor,
    skillLevel,
    start.startingFen,
    start.setupPlies,
    start.moves,
    start.resumed,
    startPrefsKey,
    startRecordKey,
  ]);

  // Closing an unfinished game that this session saved tells the screen
  // below so ("Game saved", with Resume). Posted as the session goes away
  // rather than from the ×, so Android's back button, which also pops the
  // modal, says it too. A game that ended goes on to its result instead, and
  // one this session never wrote (a new game with no move, a resumed one
  // left as it was opened) has nothing to announce. The notice waits for the
  // latest write, so a write that failed says so instead of "Game saved".
  const inProgressRef = useRef(true);
  useEffect(() => {
    inProgressRef.current = game.gameStatus === "in_progress";
  }, [game.gameStatus]);
  useEffect(
    () => () => {
      if (!inProgressRef.current || !hasBeenSaved.current) return;
      void lastSave.current.then((saved) =>
        postScreenNotice(
          saved ? { kind: "gameSaved", gameId } : { kind: "gameSaveFailed" },
        ),
      );
    },
    [gameId],
  );

  // A finished game stays on its board, uncovered and with the losing king
  // marked, and the finish sheet comes up over it a moment later, so the
  // player sees how the game ended before being asked what next. It opens
  // once; dragged away, it comes back from the button over the frozen
  // controls.
  const finished = game.termination !== null && game.playerResult !== null;
  const [finishSheetOpen, setFinishSheetOpen] = useState(false);
  const finishSheetShown = useRef(false);
  useEffect(() => {
    if (!finished || finishSheetShown.current) return;
    const timer = setTimeout(() => {
      finishSheetShown.current = true;
      setFinishSheetOpen(true);
    }, FINISH_SHEET_DELAY_MS);
    return () => clearTimeout(timer);
  }, [finished]);

  // Spoken when they appear: the failed AI move beside its Retry, and the
  // overlay's headline once the game ends. The headline is read as
  // `ResultHeadline` labels itself ("You Win!, Checkmate"; a resignation
  // leads with "You resigned"), so the announcement matches what VoiceOver
  // says on the headline itself.
  const aiMoveFailedRegion = useLiveRegion(
    game.gameStatus === "in_progress" && game.aiMoveFailed
      ? t("aiGame.session.aiMoveFailed")
      : null,
  );
  const gameOverRegion = useLiveRegion(
    finished && game.playerResult && game.termination
      ? resultHeadlineText(t, game.playerResult, game.termination)
      : null,
  );

  // A finished board shows every piece, whatever the game hid: the end is
  // when the player wants to check the position they were holding in their
  // head. The top row then offers the game's own view back ("as played"),
  // with the pieces the player could not see drawn as ghosts, but only for
  // a game that hid something: on a sighted game both views are the same,
  // and a toggle that changes nothing is worse than none.
  const [finishedAsPlayed, setFinishedAsPlayed] = useState(false);
  const canShowAsPlayed = finished && hidesAnyPiece(preferences);

  const terminationMark = useMemo(
    () =>
      finished
        ? resolveTerminationMark({
            fen: game.currentFen,
            losingColor: resolveLosingColor(game.playerResult, playerColor),
            isCheckmate: game.termination === "checkmate",
          })
        : null,
    [
      finished,
      game.currentFen,
      game.playerResult,
      game.termination,
      playerColor,
    ],
  );

  const rankEvidence = useMemo(
    () =>
      finished && game.playerResult
        ? buildRankEvidence({
            result: game.playerResult,
            moveCount: game.moves.length,
            playSettings,
            playSettingsLog,
            operationTotals: game.operationTotals,
            startingFen: start.startingFen,
            setupPlies: start.setupPlies,
          })
        : undefined,
    [
      finished,
      game.playerResult,
      game.moves.length,
      playSettings,
      playSettingsLog,
      game.operationTotals,
      start.startingFen,
      start.setupPlies,
    ],
  );

  // A signed-out player's win is never reported, so whether it met the
  // 1kyu or 1dan game requirement is graded here, over the evidence that
  // would have been sent (`gameWinQualification`, the server's predicates),
  // and the finish sheet names the rank with a way to sign up, as the web's
  // finish dialog does.
  const { status: authStatus, account } = useAuth();
  const guestPromotionRank =
    authStatus === "signedOut" && rankEvidence
      ? gameWinQualification({ ...rankEvidence, operationLogs: null })
      : null;
  // Whether the player has taken the finish sheet's sign-up. Sign-up opens
  // over the game, which stays underneath, so it waits for the sheet to
  // finish going down: the OS refuses to present the account modal while a
  // sheet is still being dismissed.
  const [signUpTaken, setSignUpTaken] = useState(false);
  const signUpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (signUpTimer.current) clearTimeout(signUpTimer.current);
    },
    [],
  );
  const openSignUp = () => {
    setFinishSheetOpen(false);
    setSignUpTaken(true);
    if (signUpTimer.current) clearTimeout(signUpTimer.current);
    signUpTimer.current = setTimeout(
      () => router.push("/sign-up"),
      SHEET_SWAP_MS,
    );
  };

  // Publishing is for registered members (a game published without an
  // account is never shown in the app): signed out, the finish sheet's
  // Publish leads to sign-up as the rank pitch does, and without a username
  // to choosing one, both over the game after the sheet has gone down. A
  // member goes on to the publish form, a root-stack screen, so the session
  // closes first instead of pushing it from inside the modal.
  const openPublish = () => {
    if (authStatus === "signedOut") {
      openSignUp();
      return;
    }
    setFinishSheetOpen(false);
    if (account?.username === null) {
      if (signUpTimer.current) clearTimeout(signUpTimer.current);
      signUpTimer.current = setTimeout(
        () => router.push("/setup-username"),
        SHEET_SWAP_MS,
      );
      return;
    }
    closeAndPush({ pathname: "/play/games/publish", params: { gameId } });
  };
  // Neither without a backend nor while the session is still being read.
  const canReachPublishing =
    authStatus === "signedIn" || authStatus === "signedOut";

  // A signed-out player leaving a finished game is offered an account
  // (`useArmSignUpOffer`): the game is over, and an account would have
  // counted it for Exp. A game ended before any move has nothing to count.
  // A player who already went to sign-up from the finish sheet's rank pitch
  // has been asked about this game, so leaving it asks nothing more.
  useArmSignUpOffer("game", finished && played > 0 && !signUpTaken);

  const grant = useAiGameExpGrant({
    gameId,
    result: finished ? game.playerResult : null,
    skillLevel,
    operationLogs: game.operationLogs,
    rankEvidence,
  });

  // A rank the win granted is announced by `RankUpSheet`, as a challenge's
  // or an exam's is. The OS presents one sheet at a time, so the rank-up
  // goes first, over the board, whether it arrives before the finish sheet
  // or while it is up (which steps aside for it), and the finish sheet
  // comes back once the rank-up is closed: it holds the next step, so it
  // must not be lost behind the announcement.
  const grantedRanks = grant?.grantedRanks ?? NO_RANKS;
  const [rankUpSeen, setRankUpSeen] = useState(false);
  const rankUpWanted =
    rankUpHeadline(grantedRanks) !== undefined && !rankUpSeen;
  // Neither comes up while another screen is in front of the game (a recall
  // opened from the finish sheet, the account modal): a sheet presented
  // from a screen out of sight would cover the one the player is on. A
  // rank-up that arrives meanwhile waits for the player to come back.
  const focused = useIsFocused();
  const sheet = useOneSheetAtATime(
    !focused
      ? null
      : rankUpWanted
        ? "rankUp"
        : finishSheetOpen
          ? "finish"
          : null,
  );

  // Shake to take back: a shake opens the take-back confirmation above
  // (`useShakeUndoRequest` decides when). The accelerometer is read only
  // while the setting is on (and has been read from storage), this screen
  // is in front, the game is in progress, and nothing this screen presents
  // is open over the board: no sheet, no confirmation dialog. Reading it
  // less costs less battery and leaves fewer chances to misread a jolt as a
  // shake; and on iOS an `Alert` raised while a modal sheet is presented
  // may never be shown, which would leave the dialog's state open with
  // nothing on screen. The app's being in the foreground is checked inside
  // the gesture hook.
  const { settings: shakeUndoSettings, isLoaded: shakeUndoLoaded } =
    useShakeUndoSettings();
  useShakeUndoRequest({
    listening:
      shakeUndoSettings.enabled &&
      shakeUndoLoaded &&
      focused &&
      game.gameStatus === "in_progress" &&
      !menuOpen &&
      !settingsOpen &&
      !movesOpen &&
      !undoPromptOpen &&
      !resignPromptOpen &&
      !input.sheetOpen &&
      !hintSheetOpen &&
      sheet === null,
    canUndo: game.canUndo,
    awaitingReply: game.gameStatus === "in_progress" && game.isAiThinking,
    onRequest: confirmUndo,
  });

  // The two practices the web offers mid-game, opened over the game in the
  // same session stack so the game stays underneath and their × and result
  // come back to it (`useReturnToGame`). Both are free, as on the web: the
  // moves sheet is uncounted, and the position check gives away no more than
  // the moves do. Neither opens while the engine is thinking (leaving would
  // drop the pending reply) or before the first move (there is nothing to
  // recreate yet).
  const practiceLocked = played === 0 || game.isAiThinking || ai.isLoading;

  // "Recreate this position": an instant position-memory problem over the
  // live position, recreated straight away since the memorising happened
  // during play. Drawn on the covered board only (`InlineBoard`), beside the
  // counted peek, and not on a finished game, whose board is uncovered.
  const openPositionCheck = () => {
    router.push({
      pathname: "/practice/position-memory/session",
      params: gamePositionCheckSessionParams({
        fen: game.currentFen,
        startFen: start.startingFen ?? STARTING_FEN,
      }),
    });
  };
  const positionCheckAction =
    played > 0 && !finished ? (
      <Button
        title={t("aiGame.session.positionCheck")}
        icon="grid-outline"
        variant="outline"
        size="sm"
        onPress={openPositionCheck}
        // Only on the player's turn: the check's board faces the side to
        // move, so on the AI's turn (a reply that failed) it would be drawn
        // from the opponent's side.
        disabled={practiceLocked || !game.isPlayerTurn}
        testID="position-check"
      />
    ) : undefined;

  // "Recall": replay the game so far from memory. Offered from the moves
  // sheet — the moment the player reaches for the moves is the moment they
  // can no longer recall them — and, once the game is over, from the finish
  // sheet, as the web's finish dialog offers it beside the review. Whether
  // the opponent's moves fill in by themselves is the player's own recall
  // setting, as for a saved game (`RecallSettings.autoOpponent`). The sheet
  // it was opened from (`closeSheet`) closes first: a native sheet left
  // open would sit over the pushed screen. Leaving the recall comes back
  // here (`FROM_GAME`), to the finished board, whose "next" button opens
  // the finish sheet again.
  //
  // The whole game is sent, the moves set up before it included, as on the
  // web: recall replays one game from its first move, an opening's line with
  // it. Starting from where the player took over would need a start position
  // on recall's side, which it does not have.
  const openRecall = (closeSheet: () => void) => {
    const pgn = generatePgn(game.moves, start.startingFen);
    if (!pgn.ok) return;
    closeSheet();
    router.push({
      pathname: "/practice/recall/session",
      params: {
        pgn: pgn.value,
        color: playerColor,
        from: FROM_GAME,
      },
    });
  };

  const reviewGame = () => {
    setFinishSheetOpen(false);
    // The saved game's page is on the root stack, under this modal.
    // `dismissTo` leaves the modal for it rather than pushing a root screen
    // from inside the session stack.
    router.dismissTo({ pathname: "/play/games/[id]", params: { id: gameId } });
  };

  return (
    <SessionScreen
      edges={["bottom", "left", "right"]}
      style={{ paddingTop: insets.top }}
    >
      {/* Hidden WebView for Stockfish engine */}
      <StockfishWebView
        key={ai.webViewKey}
        ref={ai.webViewRef}
        onMessage={ai.handleMessage}
        onReady={ai.handleWebViewReady}
        onError={ai.handleWebViewError}
      />

      {/* Leaving asks nothing: the game is saved and can be resumed, which
          the screen underneath then says. */}
      <SessionTopBar confirm={false}>
        <View style={styles.topRow}>
          <GameInfo
            isPlayerTurn={game.isPlayerTurn}
            isAiThinking={game.isAiThinking}
            gameStatus={game.gameStatus}
            resigned={game.resigned}
            aiMoveFailed={game.aiMoveFailed}
            skillLevel={skillLevel}
          />
          <HeaderIconButton
            icon="list"
            accessibilityLabel={t("aiGame.session.moves")}
            onPress={() => setMovesOpen(true)}
          />
          {(preferences.boardVisibility !== "never" || finished) && (
            <HeaderIconButton
              icon="swap-vertical"
              accessibilityLabel={t("aiGame.session.flipBoard")}
              onPress={() =>
                setFlipped((current) => !(current ?? playerColor === "black"))
              }
            />
          )}
          {/* On a finished game the gear's place holds the reveal toggle, as
              on the web: the settings are the ones the game was played
              under, and changing them now would rewrite that record rather
              than help the player look at the end. The icon shows what a
              tap does: an open eye reveals, a struck one goes back to the
              game's own view. */}
          {finished ? (
            canShowAsPlayed ? (
              <HeaderIconButton
                icon={finishedAsPlayed ? "eye-outline" : "eye-off-outline"}
                accessibilityLabel={
                  finishedAsPlayed
                    ? t("aiGame.session.revealPieces")
                    : t("aiGame.session.showAsPlayed")
                }
                onPress={() => setFinishedAsPlayed((current) => !current)}
                testID="finished-board-view"
              />
            ) : null
          ) : (
            <HeaderIconButton
              icon="settings-outline"
              accessibilityLabel={t("common.gameSettings")}
              onPress={() => setSettingsOpen(true)}
            />
          )}
          {/* Take back and resign: once a game at most, so they are kept
              away from the keypad, where a slip off the submit key could
              reach them. */}
          <HeaderIconButton
            icon="ellipsis-horizontal"
            accessibilityLabel={t("aiGame.session.gameMenu")}
            onPress={() => setMenuOpen(true)}
          />
        </View>
      </SessionTopBar>
      <SessionPanes
        scroll={{
          scrollEnabled: !pieceHeld,
          style: styles.scrollView,
          showsVerticalScrollIndicator: false,
          keyboardShouldPersistTaps: "handled",
          // The move field takes the system keyboard too: this lifts the
          // dock's footer above it on iOS (Android resizes the window).
          automaticallyAdjustKeyboardInsets: true,
        }}
        style={styles.scrollContent}
        boardStyle={styles.board}
        board={
          <InlineBoard
            fen={game.currentFen}
            moves={game.moves}
            startingFen={start.startingFen}
            playerColor={playerColor}
            flipped={flipped ?? playerColor === "black"}
            revealed={revealed}
            onReveal={revealBoard}
            onHide={hideBoard}
            thinking={aiReply.thinking}
            announcedAiMove={announcedAiMove}
            onMove={canBoardMove ? submitBoardMove : undefined}
            finished={finished}
            asPlayed={canShowAsPlayed && finishedAsPlayed}
            terminationMark={terminationMark}
            terminationMarkLabel={
              terminationMark
                ? // aiGame.result.termination.<TerminationMarkKind>: aiGame.result.termination.checkmate, aiGame.result.termination.resignation
                  t(`aiGame.result.termination.${terminationMark.kind}`)
                : undefined
            }
            onIllegalMove={canBoardMove ? rejectBoardMove : undefined}
            onDragActiveChange={setPieceHeld}
            coveredAction={positionCheckAction}
          />
        }
      >
        {/* The controls stay in place for the whole game, only disabled, as
            on the web: the keypad through the AI's turn (that the AI is
            working is said on the board and in the top row), and everything
            once the game is over, with the result laid over it. Taking them
            away moved what was below them on every move, and collapsed the
            screen at the end. */}
        <View style={styles.controls}>
          <MoveInputDock {...input.dock} />

          {/* One hint row under the keypad at most, so the board and the
              keypad still fit the screen: the light bulb first, since it
              explains the very move just refused and costs nothing; once it
              is read, the legal moves, which cost a hint. */}
          {shownAmbiguous ? (
            <AmbiguousMoveHint
              move={shownAmbiguous.move}
              candidates={shownAmbiguous.candidates}
              onRead={() => setAmbiguous(null)}
              onOpenChange={setHintSheetOpen}
            />
          ) : legalMovesOffered ? (
            <LegalMovesHint
              fen={game.currentFen}
              onOpen={openLegalMoves}
              onOpenChange={setHintSheetOpen}
            />
          ) : null}

          {/* Said beside its button rather than in a snackbar: the game
              stays stopped until Retry is pressed, so the message must not
              go away on its own. */}
          {game.gameStatus === "in_progress" && game.aiMoveFailed && (
            <View style={styles.retry}>
              <Text
                {...aiMoveFailedRegion}
                style={[styles.aiMoveFailed, { color: colors.destructive }]}
              >
                {t("aiGame.session.aiMoveFailed")}
              </Text>
              <Button
                title={t("aiGame.session.retry")}
                icon="refresh"
                onPress={game.retryAiMove}
              />
            </View>
          )}

          {finished && game.playerResult && game.termination && (
            <View {...gameOverRegion} style={styles.gameOverOverlay}>
              <View
                style={[
                  StyleSheet.absoluteFill,
                  styles.gameOverScrim,
                  { backgroundColor: colors.page },
                ]}
              />
              <ResultHeadline
                result={game.playerResult}
                termination={game.termination}
                size="md"
              />
              <Button
                title={t("aiGame.result.nextAction")}
                onPress={() => setFinishSheetOpen(true)}
                style={styles.nextAction}
              />
            </View>
          )}
        </View>
      </SessionPanes>

      {/* The moves stay off the screen while playing: a list always in view
          is the game written out, which blindfold play takes away. */}
      <BottomSheet
        visible={movesOpen}
        onClose={() => setMovesOpen(false)}
        title={t("aiGame.session.moves")}
      >
        <MoveHistory moves={game.moves} startingFen={start.startingFen} />
        <Button
          title={t("aiGame.session.startRecall")}
          icon="bulb-outline"
          variant="outline"
          fullWidth
          onPress={() => openRecall(() => setMovesOpen(false))}
          disabled={practiceLocked}
          style={styles.recall}
          testID="start-recall"
        />
      </BottomSheet>
      {game.playerResult && game.termination ? (
        <GameFinishSheet
          visible={sheet === "finish"}
          // Stepping aside for the rank-up dismisses the native sheet too,
          // which reports it as closed; only the player's own closing
          // counts, so that the sheet comes back after the rank-up.
          onClose={() => {
            if (!rankUpWanted) setFinishSheetOpen(false);
          }}
          result={game.playerResult}
          termination={game.termination}
          playerColor={playerColor}
          skillLevel={skillLevel}
          moveCount={played}
          earnedExp={grant?.exp?.earnedExp}
          // A game with no move played is never saved (`differsFromStart`),
          // so there is no page to review.
          onReview={played > 0 ? reviewGame : undefined}
          onRecall={
            played > 0
              ? () => openRecall(() => setFinishSheetOpen(false))
              : undefined
          }
          // No move played: never saved, nothing to publish.
          onPublish={played > 0 && canReachPublishing ? openPublish : undefined}
          guestPromotion={
            guestPromotionRank
              ? { rank: guestPromotionRank, onSignUp: openSignUp }
              : undefined
          }
          onPlayAgain={() => {
            setFinishSheetOpen(false);
            closeToSetup();
          }}
          onBackToMenu={() => {
            setFinishSheetOpen(false);
            closeToMenu();
          }}
        />
      ) : null}
      <RankUpSheet
        granted={grantedRanks}
        held={sheet !== "rankUp"}
        onClose={() => setRankUpSeen(true)}
      />
      <GameMenuSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        canUndo={game.canUndo}
        canResign={game.canResign}
        onUndo={confirmUndo}
        onResign={confirmResign}
        shakeEnabled={shakeUndoSettings.enabled}
      />
      {/* This game's settings, changed mid-game: they are the session's own
          copy, so the global preferences stay as they were. */}
      <BottomSheet
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title={t("common.gameSettings")}
      >
        <ListSection>
          {perGameSettingRows({
            t,
            preferences,
            onChange: changeGameSettings,
          })}
        </ListSection>
      </BottomSheet>
      {rejected && rejected.ply === ply && (
        <Snackbar
          key={rejected.count}
          message={t("aiGame.session.invalidMoveWithInput", {
            move: rejected.move,
          })}
          actionLabel={
            rejected.typed ? t("buttonInput.action.restore") : undefined
          }
          onAction={() => {
            game.clearInvalidMove();
            input.clear();
          }}
          // Only its own: one still fading out as the next refused move
          // comes in must not take the new snackbar with it.
          onDismiss={() => {
            const { count } = rejected;
            setRejected((prev) => (prev?.count === count ? null : prev));
          }}
        />
      )}
    </SessionScreen>
  );
}

/** The AI's latest move in SAN, or `null` before it has made one. */
function lastAiMove(
  moves: readonly AlgebraicNotation[],
  playerColor: Side,
  startingFen: string | undefined,
): AlgebraicNotation | null {
  for (let i = moves.length - 1; i >= 0; i--) {
    if (getMovingSide(i, startingFen) !== playerColor) return moves[i];
  }
  return null;
}

/**
 * How long a finished game's board is left alone before the finish sheet
 * comes up over it: long enough to take in the final position and its mark,
 * short enough that the sheet still reads as the answer to the last move.
 */
const FINISH_SHEET_DELAY_MS = 800;

const NO_RANKS: readonly string[] = [];

/**
 * How long a sheet that stepped aside is given to finish going down before
 * the next one comes up: the OS refuses to present a sheet while another
 * is still being dismissed.
 */
const SHEET_SWAP_MS = 400;

/**
 * Which of a screen's sheets is up, given the one it `wanted`, so that
 * never two are at once. Closing is immediate, and so is opening from
 * nothing; a change from one sheet to another closes the first and opens
 * the second {@link SHEET_SWAP_MS} later.
 */
function useOneSheetAtATime<T extends string>(wanted: T | null): T | null {
  const [shown, setShown] = useState<T | null>(wanted);
  const swapping = useRef(false);
  useEffect(() => {
    if (wanted === shown) return;
    if (shown !== null) {
      swapping.current = wanted !== null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
      setShown(null);
      return;
    }
    if (!swapping.current) {
      setShown(wanted);
      return;
    }
    const timer = setTimeout(() => {
      swapping.current = false;
      setShown(wanted);
    }, SHEET_SWAP_MS);
    return () => clearTimeout(timer);
  }, [wanted, shown]);
  return shown;
}

/**
 * How many moves refused for an unnamed origin (`Nd2` that two knights
 * reach) bring the light bulb that explains it. The first is left to the
 * snackbar: one is as likely a slip as not knowing the rule.
 */
const AMBIGUOUS_HINT_AFTER = 2;

/**
 * How many typed moves refused in a row bring the offer of the legal-move
 * list: the web's threshold, so the hint is offered at the same moment on
 * both. Fewer would offer a counted hint for what is still likely a slip.
 */
const LEGAL_MOVES_AFTER = 3;

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  // Tight on purpose: the board and the keypad have to fit
  // on a phone screen together, so the player never scrolls to enter a move.
  // The side margins are the board's and the controls' own, not the
  // column's: beside the board on a tablet (`SessionPanes`) this style is
  // not applied, and the controls keep theirs.
  scrollContent: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  // The board's margin is the narrow `boardSideInset`, so its squares are
  // 44pt targets on a 375pt phone; the keypad keeps the wider margin.
  // Raised as `InlineBoard` raises itself, for the hide badge that hangs
  // over the gap to the keypad.
  board: {
    marginHorizontal: boardSideInset,
    zIndex: 1,
  },
  controls: {
    paddingHorizontal: spacing.lg,
  },
  retry: {
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  aiMoveFailed: {
    fontSize: fontSize.sm,
    textAlign: "center",
  },
  // The status sits between the × and the board controls. The row takes
  // the top bar's whole trailing slot so the status can centre in it.
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    // Four 44pt buttons share the row with the status; at the wider gap the
    // level under it ("Level 5 (1200 ELO)") was cut off on a 402pt phone.
    // The buttons' own 44pt squares keep them apart enough to tap.
    gap: spacing.xs,
  },
  gameOverOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  gameOverScrim: {
    opacity: 0.85,
  },
  nextAction: {
    marginTop: spacing.md,
  },
  recall: {
    marginTop: spacing.md,
  },
});
