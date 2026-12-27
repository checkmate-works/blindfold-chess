import { useEffect, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { EMPTY_PLACEMENT } from "@blindfold-chess/features/chess-core/fen";

import { mayHaveUsername } from "../../../../auth/membership";
import { useAuth } from "../../../../auth/use-auth";
import {
  BottomBar,
  BottomBarCaption,
  Button,
  Screen,
  SkeletonBlock,
  SkeletonText,
} from "../../../../components";
import { ScreenMessage } from "../../../../components/ScreenMessage";
import { PositionSetupFields } from "../../../../features/ai-game/components/PositionSetupFields";
import {
  usePositionStart,
  type PositionStart,
} from "../../../../features/ai-game/hooks/usePositionStart";
import { useFlipHeaderButton } from "../../../../features/fen/components";
import { isBoardEmpty } from "../../../../features/fen/lib/board";
import type {
  ComposeOpenResult,
  ComposeState,
} from "../../../../features/puzzle-compose/compose-session";
import {
  composeErrorKey,
  composePositionProblem,
} from "../../../../features/puzzle-compose/compose-validation";
import { ComposeSignUpOffer } from "../../../../features/puzzle-compose/ComposeSignUpOffer";
import { DraftStatusLine } from "../../../../features/puzzle-compose/DraftStatusLine";
import { isSolutionPlayable } from "../../../../features/puzzle-compose/solution-line";
import {
  composeSession,
  useComposeConflictAlert,
  useComposeSession,
} from "../../../../features/puzzle-compose/use-compose-session";
import { postScreenNotice } from "../../../../navigation/screen-notice";
import { boardBleed, spacing, touchTarget, useTheme } from "../../../../theme";

/**
 * Puzzle Composer (パズルを作る): writing a puzzle, and this, its first step,
 * the position it starts from. Opened with nothing for a new puzzle, or with
 * `draft`, the id of a draft to go on with.
 *
 * @description
 * **Three steps, each a route pushed on the root stack:** the position (this
 * screen), the solution (`compose/solution`), and the details with the
 * Publish button (`compose/details`, which pushes `compose/themes` and
 * `compose/chunks` to choose tags).
 *
 * The web asks for the title, the description and the tags on its first page.
 * On a phone the board editor alone fills a screen, and a title is easier to
 * write once the solution is there, so they come last here. The steps are
 * routes so that the system's own way back (the swipe, Android's back) moves
 * between them as it is. Two other shapes were turned down: one route that
 * switches between steps would have to take the back gesture over, and a
 * nested stack with a provider leaves it uncertain that publishing can leave
 * the nested stack and put the puzzle's page in its place.
 *
 * **The puzzle lives in `composeSession`, not in these screens.** This one
 * starts it, once, when it opens, and ends it when it is removed from the
 * stack, which is when the composer as a whole is left. Leaving is never held
 * up or asked about: the session saves by itself and the screen landed on
 * says the draft was kept. After a publish or a delete the session is over
 * before the screens close; this one then draws nothing and does not start
 * another.
 *
 * **Next** needs a position `composePositionProblem` finds nothing wrong
 * with. It also stays off while the line asks for the other side to move
 * (`correctedSideToMove`: the side not to move is in check, which no game
 * reaches), as in the game from a position. The first check alone lets such
 * a position through, because chess.js loads it.
 *
 * **A solution already entered is kept while it can still be played** from
 * the changed position, without a word. Only when it cannot does Next ask,
 * because going on clears its moves and their notes for good. The web asks
 * on every change of the position; here moving a piece and putting it back
 * costs nothing.
 *
 * Only a signed-in member with a username gets the form, since the server
 * keeps no draft for anyone else; others are offered the sign-up instead.
 */
export default function PuzzleComposePositionScreen() {
  const { draft } = useLocalSearchParams<{ draft?: string }>();
  const auth = useAuth();
  const session = useComposeSession();

  useFlipHeaderButton(flipBoard, session !== null);
  useComposeConflictAlert();
  useLeaveSessionWhenRemoved();

  return (
    <Screen edges={[]}>
      {auth.status === "loading" ? (
        <PositionFormSkeleton />
      ) : !mayHaveUsername(auth) ? (
        <View style={styles.offer}>
          <ComposeSignUpOffer />
        </View>
      ) : (
        <PositionStep draft={draft} session={session} />
      )}
    </Screen>
  );
}

/** Turns the board round. The session holds it, so all three steps agree. */
function flipBoard(): void {
  const session = composeSession.getState();
  if (session !== null) composeSession.setFlipped(!session.flipped);
}

/**
 * Ends the session when this screen has been removed from the stack: by the
 * header's back, the swipe, Android's back, or a pop of several screens.
 *
 * It listens to `removed`. This version of expo-router has no `beforeRemove`,
 * the event older navigation code uses for this, and a listener to it is
 * never called. Unmounting would not do either: the effects' cleanup also
 * runs when React replays them in development. `removed` comes after the
 * screen's cleanup, so unsubscribing waits for the next microtask, and the
 * listener touches nothing of the screen.
 */
function useLeaveSessionWhenRemoved(): void {
  const navigation = useNavigation();
  useEffect(() => {
    const unsubscribe = navigation.addListener("removed", () => {
      if (composeSession.leave() === "draft") {
        postScreenNotice({ kind: "puzzleDraftSaved" });
      }
    });
    return () => queueMicrotask(unsubscribe);
  }, [navigation]);
}

/** Why no draft was opened, as a code `composeErrorKey` has words for. */
const OPEN_FAILURES: Record<Exclude<ComposeOpenResult, "ok">, string> = {
  notFound: "notFound",
  unreadable: "draftUnreadable",
  newerVersion: "draftNewerVersion",
  // A draft of another kind of problem: nothing here can show it.
  wrongKind: "draftUnreadable",
  signedOut: "signedOut",
  offline: "offline",
  failed: "generic",
};

/** Whether what `draft` asks for is being edited already. */
function isBeingEdited(draft: string | undefined): boolean {
  const session = composeSession.getState();
  if (session === null) return false;
  return draft === undefined || session.link?.draftId === draft;
}

/** Starts or opens the puzzle once, and draws the form when it is there. */
function PositionStep({
  draft,
  session,
}: {
  readonly draft: string | undefined;
  readonly session: ComposeState | null;
}) {
  const { t } = useTranslation();
  // What the screen was opened for. A later value would leave the puzzle
  // being edited for another one under the author's hands.
  const [asked] = useState(draft);
  const [start, setStart] = useState<"starting" | ComposeOpenResult>(() =>
    isBeingEdited(draft) ? "ok" : "starting",
  );

  useEffect(() => {
    if (start !== "starting") return;
    const begin = async (): Promise<ComposeOpenResult> => {
      if (asked !== undefined) return composeSession.open(asked);
      await composeSession.startNew();
      return "ok";
    };
    void begin().then(setStart);
  }, [asked, start]);

  if (start === "starting") return <PositionFormSkeleton />;
  if (start !== "ok") {
    return (
      <ScreenMessage
        message={t(composeErrorKey(OPEN_FAILURES[start]))}
        testID="compose-open-failed"
      />
    );
  }
  return session === null ? null : <PositionForm session={session} />;
}

/**
 * Whether two FENs are the same position to set up. The move counters are
 * left out: the form has no control for them and always writes `0 1`.
 */
function isSamePosition(a: string, b: string): boolean {
  const fields = (fen: string) => fen.trim().split(/\s+/).slice(0, 4).join(" ");
  return fields(a) === fields(b);
}

/** The FEN the session is to hold: none at all while no piece is placed. */
function composedFen({ fen }: PositionStart): string {
  // An empty board with its side to move would count as content, and make a
  // draft of a puzzle nobody has started.
  return isBoardEmpty(fen) ? "" : fen;
}

/**
 * The position being set up, kept the same as the session's.
 *
 * `usePositionStart` owns the parts and the session only gets the FEN they
 * make. `agreed` is the FEN both last had, which tells who changed it: a
 * session that no longer has it was given another version (the server's, chosen
 * in a conflict), and the form takes that; otherwise the author changed the
 * form, and the session is told.
 */
function useSessionPosition(sessionFen: string): PositionStart {
  const position = usePositionStart({ initialFen: sessionFen });
  const { applyFen, setBoard } = position;
  const shownFen = composedFen(position);
  const agreed = useRef(sessionFen);

  useEffect(() => {
    if (sessionFen !== agreed.current) {
      agreed.current = sessionFen;
      // No FEN, or one that cannot be read, is a board without pieces.
      if (!applyFen(sessionFen)) setBoard(EMPTY_PLACEMENT);
      return;
    }
    if (!isSamePosition(shownFen, agreed.current)) {
      agreed.current = shownFen;
      composeSession.update({ fen: shownFen });
    }
  }, [sessionFen, shownFen, applyFen, setBoard]);

  return position;
}

function PositionForm({ session }: { readonly session: ComposeState }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { payload, sync, errorCode, flipped } = session;
  const position = useSessionPosition(payload.fen);
  const { correctedSideToMove } = position;
  const fen = composedFen(position);

  const problem = composePositionProblem(fen);
  const ready = problem === null && correctedSideToMove === null;
  // aiGame.starts.position.errors.positionCheckCorrected.white,
  // aiGame.starts.position.errors.positionCheckCorrected.black,
  // aiGame.starts.position.positionValid; the rest are composeErrorKey's.
  const captionKey = correctedSideToMove
    ? `aiGame.starts.position.errors.positionCheckCorrected.${correctedSideToMove === "w" ? "white" : "black"}`
    : problem !== null
      ? composeErrorKey(problem)
      : "aiGame.starts.position.positionValid";
  // An empty board is where a new puzzle starts: its line is the first
  // instruction, not a mistake, so it is grey like the valid one.
  const captionIsError = !ready && problem !== "positionEmpty";

  const goOn = () => router.push("/practice/puzzle/compose/solution");

  const handleNext = () => {
    if (!ready) return;
    if (isSolutionPlayable(fen, payload.solution)) {
      goOn();
      return;
    }
    Alert.alert(
      t("puzzleCompose.position.clearSolution.title"),
      t("puzzleCompose.position.clearSolution.message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("puzzleCompose.position.clearSolution.confirm"),
          style: "destructive",
          onPress: () => {
            composeSession.update({ solution: [] });
            goOn();
          },
        },
      ],
    );
  };

  return (
    <>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <DraftStatusLine
          status={sync}
          errorMessage={
            errorCode === null ? null : t(composeErrorKey(errorCode))
          }
          onRetry={() => void composeSession.flush()}
        />
        <PositionSetupFields position={position} flipped={flipped} />
      </ScrollView>
      <BottomBar>
        <BottomBarCaption
          style={captionIsError ? { color: colors.destructive } : undefined}
        >
          {t(captionKey)}
        </BottomBarCaption>
        <Button
          title={t("common.next")}
          icon="arrow-forward"
          onPress={handleNext}
          disabled={!ready}
          size="lg"
          fullWidth
          testID="compose-position-next"
        />
      </BottomBar>
    </>
  );
}

/** The form's shape while the account or the draft is being read. */
function PositionFormSkeleton() {
  return (
    <>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        scrollEnabled={false}
      >
        <SkeletonBlock height={touchTarget.actionSize} />
        <View style={styles.board}>
          <SkeletonBlock width="70%" height={touchTarget.actionSize} />
          <SkeletonBlock height={PALETTE_HEIGHT} style={styles.palette} />
          <SkeletonBlock height="auto" style={styles.boardSquare} />
          <SkeletonBlock height={PALETTE_HEIGHT} style={styles.palette} />
        </View>
        <SkeletonBlock height={touchTarget.actionSize} />
      </ScrollView>
      <BottomBar>
        <SkeletonText width="60%" lineHeight={20} />
        <SkeletonBlock height={52} />
      </BottomBar>
    </>
  );
}

/** A palette's row of keys with its padding and border. */
const PALETTE_HEIGHT = touchTarget.minSize + 2 * spacing.sm + 2;

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  offer: {
    padding: spacing.md,
  },
  board: {
    gap: spacing.sm,
  },
  palette: {
    width: "auto",
    marginHorizontal: boardBleed,
  },
  boardSquare: {
    aspectRatio: 1,
    maxWidth: 448,
    alignSelf: "center",
  },
});
