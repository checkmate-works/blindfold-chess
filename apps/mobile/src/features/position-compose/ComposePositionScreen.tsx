import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  EMPTY_PLACEMENT,
  isBoardEmpty,
  toPositionKey,
} from "@blindfold-chess/features/chess-core/fen";
import type { PositionDraftKind } from "@blindfold-chess/features/position-draft";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import {
  BottomBar,
  BottomBarCaption,
  Button,
  Screen,
  SkeletonBlock,
  SkeletonText,
} from "../../components";
import { ScreenMessage } from "../../components/ScreenMessage";
import { PositionSetupFields } from "../ai-game/components/PositionSetupFields";
import {
  usePositionStart,
  type PositionStart,
} from "../ai-game/hooks/usePositionStart";
import { useFlipHeaderButton } from "../fen/components";
import { COMPOSE_KINDS } from "./compose-kinds";
import type { ComposeOpenResult, ComposeState } from "./compose-session";
import {
  composeErrorKey,
  composePositionProblem,
  openFailureCode,
} from "./compose-validation";
import { ComposeSignUpOffer } from "./ComposeSignUpOffer";
import { ComposeStatusLine } from "./ComposeStatusLine";
import { isSolutionPlayable } from "../puzzle-compose/solution-line";
import {
  composeSessions,
  useComposeConflictAlert,
  useComposeSession,
} from "./use-compose-session";
import { useLeaveSessionWhenRemoved } from "./use-leave-session";
import { boardBleed, spacing, touchTarget, useTheme } from "../../theme";

/**
 * Problem Composer (問題を作る): writing a puzzle or a position-memory
 * problem, and this, its first step, the position. Opened with nothing for a
 * new one, or with `draft`, the id of a draft to go on with. With `edit`, the
 * id of a published problem being edited, it is no step but the screen
 * `EditProblemScreen` opens to change the position alone; `edit` counts when
 * both are there.
 *
 * @description
 * **Each step is a route pushed on the root stack:** the position (this
 * screen), a puzzle's solution (`compose/solution`), and the details with the
 * Publish button (`compose/details`, which pushes `compose/themes` and
 * `compose/chunks` to choose tags). A position-memory problem has no
 * solution, so its position leads straight to the details; what else follows
 * from that is at `COMPOSE_KINDS`.
 *
 * The title, the description and the tags come last: the board editor alone
 * fills a screen, and a title is easier to write once the rest is there. The
 * web has the same steps in the same order. The steps are
 * routes so that the system's own way back (the swipe, Android's back) moves
 * between them as it is. Two other shapes were turned down: one route that
 * switches between steps would have to take the back gesture over, and a
 * nested stack with a provider leaves it uncertain that publishing can leave
 * the nested stack and put the problem's page in its place.
 *
 * **The problem lives in the kind's compose session, not in these screens.**
 * This one starts it, once, when it opens, and ends it when it is removed
 * from the stack, which is when the composer as a whole is left. Leaving a
 * new problem or a draft is never held up or asked about: the session saves
 * by itself and the screen landed on says the draft was kept. After a
 * publish or a delete the session is over before the screens close; this one
 * then draws nothing and does not start another.
 *
 * **For a published problem the button is Done** and goes back to the
 * editing screen, which has the one button that saves. The session there is
 * not this screen's: it neither starts nor ends it, and going back keeps the
 * position as it is on the board, as choosing a tag does. Opened with an
 * `edit` that is not being edited (a reload), it gives way to that screen.
 * When the solution had to be cleared, Done leads to the solution instead,
 * which takes this screen's place: a puzzle without one cannot be saved.
 *
 * **Next** needs a position `composePositionProblem` finds nothing wrong
 * with. For a puzzle it also stays off while the line asks for the other
 * side to move (`correctedSideToMove`: the side not to move is in check,
 * which no game reaches), as in the game from a position. The first check
 * alone lets such a position through, because chess.js loads it. To
 * remember, such a position is as good as any, and the server and the web
 * take it.
 *
 * **Turning the board** only changes how a puzzle's author sees it; whose
 * move it is has a control of its own. For position memory there is no such
 * control, and the button sets the FEN's side to move, which is the side the
 * board is seen from wherever the problem is shown.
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
export function ComposePositionScreen({ kind }: { kind: PositionDraftKind }) {
  const { draft, edit } = useLocalSearchParams<{
    draft?: string;
    edit?: string;
  }>();
  const auth = useAuth();
  const session = useComposeSession(kind);

  useComposeConflictAlert(kind);
  useLeaveSessionWhenRemoved(kind, edit === undefined);

  return (
    <Screen edges={[]}>
      {auth.status === "loading" ? (
        <PositionFormSkeleton />
      ) : !mayHaveUsername(auth) ? (
        <View style={styles.offer}>
          <ComposeSignUpOffer kind={kind} />
        </View>
      ) : edit !== undefined ? (
        <EditedPosition kind={kind} positionId={edit} session={session} />
      ) : (
        <PositionStep kind={kind} draft={draft} session={session} />
      )}
    </Screen>
  );
}

/** The position of a published problem, while `EditProblemScreen` has it open. */
function EditedPosition({
  kind,
  positionId,
  session,
}: {
  readonly kind: PositionDraftKind;
  readonly positionId: string;
  readonly session: ComposeState | null;
}) {
  const router = useRouter();
  const open = session?.target?.positionId === positionId;
  // Only on arrival: a session that ends under the screen was saved or left,
  // and whoever did that is closing these screens.
  const [missing] = useState(!open);
  useEffect(() => {
    if (!missing) return;
    router.replace({
      pathname: `${COMPOSE_KINDS[kind].routes.compose}/edit`,
      params: { id: positionId },
    });
  }, [missing, router, kind, positionId]);
  return open ? <PositionForm session={session} /> : null;
}

/** Whether `draft`, or a new problem without it, is being written already. */
function isBeingWritten(
  kind: PositionDraftKind,
  draft: string | undefined,
): boolean {
  const session = composeSessions[kind].getState();
  // A published problem still in the session is neither a new one nor a
  // draft: drawn as either, it would take what the author enters as changes
  // to what is published.
  if (session === null || session.target !== null) return false;
  return draft === undefined || session.link?.draftId === draft;
}

/** Starts or opens the problem once, and draws the form when it is there. */
function PositionStep({
  kind,
  draft,
  session,
}: {
  readonly kind: PositionDraftKind;
  readonly draft: string | undefined;
  readonly session: ComposeState | null;
}) {
  const { t } = useTranslation();
  // What the screen was opened for. A later value would leave the problem
  // being written for another one under the author's hands.
  const [asked] = useState(draft);
  const [start, setStart] = useState<"starting" | ComposeOpenResult>(() =>
    isBeingWritten(kind, asked) ? "ok" : "starting",
  );

  useEffect(() => {
    if (start !== "starting") return;
    const begin = async (): Promise<ComposeOpenResult> => {
      if (asked !== undefined) return composeSessions[kind].open(asked);
      await composeSessions[kind].startNew();
      return "ok";
    };
    void begin().then(setStart);
  }, [kind, asked, start]);

  if (start === "starting") return <PositionFormSkeleton />;
  if (start !== "ok") {
    return (
      <ScreenMessage
        // The keys are listed at `composeErrorKey`.
        message={t(composeErrorKey(openFailureCode(start)))}
        testID="compose-open-failed"
      />
    );
  }
  return session === null ? null : <PositionForm session={session} />;
}

/** The FEN the session is to hold: none at all while no piece is placed. */
function composedFen({ fen }: PositionStart): string {
  // An empty board with its side to move would count as content, and make a
  // draft of a problem nobody has started.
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
function useSessionPosition(
  kind: PositionDraftKind,
  sessionFen: string,
): PositionStart {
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
    // Compared without the move counters: the form has no control for them
    // and always writes `0 1`.
    if (toPositionKey(shownFen) !== toPositionKey(agreed.current)) {
      agreed.current = shownFen;
      composeSessions[kind].update({ fen: shownFen });
    }
  }, [kind, sessionFen, shownFen, applyFen, setBoard]);

  return position;
}

function PositionForm({ session }: { readonly session: ComposeState }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { kind, payload } = session;
  const { hasSolution, routes } = COMPOSE_KINDS[kind];
  const position = useSessionPosition(kind, payload.fen);
  const { sideToMove, setSideToMove } = position;
  const flipped = hasSolution ? session.flipped : sideToMove === "b";
  const correctedSideToMove = hasSolution ? position.correctedSideToMove : null;
  const fen = composedFen(position);

  const flip = useCallback(() => {
    // A puzzle's session holds the view, so that all its steps agree.
    if (hasSolution) composeSessions[kind].setFlipped(!flipped);
    else setSideToMove(flipped ? "w" : "b");
  }, [hasSolution, kind, flipped, setSideToMove]);
  useFlipHeaderButton(flip);

  const problem = composePositionProblem(kind, fen);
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

  const editing = session.target !== null;
  const goOn = () => {
    if (editing) router.back();
    else
      router.push(`${routes.compose}/${hasSolution ? "solution" : "details"}`);
  };

  const handleNext = () => {
    if (!ready) return;
    if (!hasSolution || isSolutionPlayable(fen, payload.solution)) {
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
            composeSessions[kind].update({ solution: [] });
            if (editing) router.replace(`${routes.compose}/solution`);
            else goOn();
          },
        },
      ],
    );
  };

  return (
    <>
      {editing && (
        // Without the "1/3" the step has while a problem is being written.
        <Stack.Screen options={{ title: t("positionCompose.edit.position") }} />
      )}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
      >
        <ComposeStatusLine state={session} />
        <PositionSetupFields
          position={position}
          flipped={flipped}
          boardOnly={!hasSolution}
        />
      </ScrollView>
      <BottomBar>
        <BottomBarCaption
          style={captionIsError ? { color: colors.destructive } : undefined}
        >
          {t(captionKey)}
        </BottomBarCaption>
        <Button
          title={editing ? t("positionCompose.edit.done") : t("common.next")}
          icon={editing ? undefined : "arrow-forward"}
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
        <SkeletonBlock height={ENTRY_SWITCH_HEIGHT} />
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

/** The switch between the board and the FEN box: a segment and its track. */
const ENTRY_SWITCH_HEIGHT = touchTarget.actionSize + 2 * spacing.xs;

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
