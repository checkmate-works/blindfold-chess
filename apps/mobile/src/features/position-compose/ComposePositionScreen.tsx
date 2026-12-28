import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import {
  useLocalSearchParams,
  useNavigation,
  usePreventRemove,
  useRouter,
} from "expo-router";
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
  publishedProblemError,
} from "./compose-validation";
import { ComposeSignUpOffer } from "./ComposeSignUpOffer";
import { ComposeStatusLine } from "./ComposeStatusLine";
import { isSolutionPlayable } from "../puzzle-compose/solution-line";
import {
  composeSessions,
  useComposeConflictAlert,
  useComposeSession,
} from "./use-compose-session";
import { postScreenNotice } from "../../navigation/screen-notice";
import { boardBleed, spacing, touchTarget, useTheme } from "../../theme";

/**
 * Problem Composer (問題を作る): writing a puzzle or a position-memory
 * problem, and this, its first step, the position. Opened with nothing for a
 * new one, with `draft`, the id of a draft to go on with, or with `edit`, the
 * id of a published problem of the member's own to change. `edit` counts when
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
 * **Leaving a published problem with changes asks first.** They are in the
 * session's memory and nowhere else: an edit is not saved by itself, neither
 * as a draft nor on the device, so leaving loses it for good, and what
 * cannot be taken back is what the app asks about beforehand (the article
 * editor does the same). With nothing changed there is nothing to lose and
 * no question. Either way no notice follows: nothing was kept that it could
 * tell of, and what was dropped the author has just confirmed. The question
 * belongs to this screen because its removal is what ends the session; going
 * back from a later step to this one loses nothing.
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
  useLeaveSessionWhenRemoved(kind);

  return (
    <Screen edges={[]}>
      {session !== null && session.target !== null && (
        <DiscardQuestion kind={kind} changed={session.target.changed} />
      )}
      {auth.status === "loading" ? (
        <PositionFormSkeleton />
      ) : !mayHaveUsername(auth) ? (
        <View style={styles.offer}>
          <ComposeSignUpOffer kind={kind} />
        </View>
      ) : (
        <PositionStep kind={kind} asked={{ draft, edit }} session={session} />
      )}
    </Screen>
  );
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
function useLeaveSessionWhenRemoved(kind: PositionDraftKind): void {
  const navigation = useNavigation();
  useEffect(() => {
    const unsubscribe = navigation.addListener("removed", () => {
      if (composeSessions[kind].leave() === "draft") {
        postScreenNotice({ kind: "positionDraftSaved" });
      }
    });
    return () => queueMicrotask(unsubscribe);
  }, [navigation, kind]);
}

/**
 * Asks before the screen is removed while a published problem has changes
 * that were not saved. It draws nothing, and is there only during an edit: a
 * new problem and a draft are never asked about.
 *
 * Whether to ask is looked up in the store, not in `changed`: saving ends the
 * session and closes the screens at once, which can come before this screen
 * is drawn again without its changes. Asked then, the author would be
 * offered to discard what was just saved.
 */
function DiscardQuestion({
  kind,
  changed,
}: {
  readonly kind: PositionDraftKind;
  readonly changed: boolean;
}) {
  const { t } = useTranslation();
  const [leaving, setLeaving] = useState(false);
  usePreventRemove(changed && !leaving, ({ repeat }) => {
    if (composeSessions[kind].getState()?.target?.changed !== true) {
      repeat();
      return;
    }
    Alert.alert(
      t("positionCompose.edit.discardConfirm.title"),
      t("positionCompose.edit.discardConfirm.message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("positionCompose.edit.discardConfirm.confirm"),
          style: "destructive",
          onPress: () => {
            setLeaving(true);
            repeat();
          },
        },
      ],
    );
  });
  return null;
}

/** Why nothing was opened, as a code `composeErrorKey` has words for. */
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

/** What the route's params ask for; with neither, a new problem. */
type Asked = {
  readonly draft: string | undefined;
  readonly edit: string | undefined;
};

/** Whether what the params ask for is being edited already. */
function isBeingEdited(
  kind: PositionDraftKind,
  { draft, edit }: Asked,
): boolean {
  const session = composeSessions[kind].getState();
  if (session === null) return false;
  if (edit !== undefined) return session.target?.positionId === edit;
  // A published problem still in the session is neither a new one nor a
  // draft: drawn as either, it would take what the author enters as changes
  // to what is published.
  if (session.target !== null) return false;
  return draft === undefined || session.link?.draftId === draft;
}

/** Starts or opens the problem once, and draws the form when it is there. */
function PositionStep({
  kind,
  asked: params,
  session,
}: {
  readonly kind: PositionDraftKind;
  readonly asked: Asked;
  readonly session: ComposeState | null;
}) {
  const { t } = useTranslation();
  // What the screen was opened for. A later value would leave the problem
  // being edited for another one under the author's hands.
  const [asked] = useState(params);
  const [start, setStart] = useState<"starting" | ComposeOpenResult>(() =>
    isBeingEdited(kind, asked) ? "ok" : "starting",
  );

  useEffect(() => {
    if (start !== "starting") return;
    const begin = async (): Promise<ComposeOpenResult> => {
      const { draft, edit } = asked;
      if (edit !== undefined) return composeSessions[kind].openPublished(edit);
      if (draft !== undefined) return composeSessions[kind].open(draft);
      await composeSessions[kind].startNew();
      return "ok";
    };
    void begin().then(setStart);
  }, [kind, asked, start]);

  if (start === "starting") return <PositionFormSkeleton />;
  if (start !== "ok") {
    const failure = OPEN_FAILURES[start];
    const code =
      asked.edit === undefined ? failure : publishedProblemError(failure);
    return (
      <ScreenMessage
        // The keys are listed at `composeErrorKey`.
        message={t(composeErrorKey(code))}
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

  const goOn = () =>
    router.push(`${routes.compose}/${hasSolution ? "solution" : "details"}`);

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
