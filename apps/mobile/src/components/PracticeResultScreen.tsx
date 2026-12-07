import { Screen } from "./Screen";
import { useCallback, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, ScrollView, View } from "react-native";
import type { ScrollViewInstance, ViewInstance } from "react-native";
import type { Href } from "expo-router";
import type { EarnedRankSlug } from "@blindfold-chess/features/dojo-ranks";
import { useTranslation } from "react-i18next";

import { BottomBar } from "./BottomBar";
import { Button } from "./Button";
import { ModeButtonRow } from "./ModeButtonRow";
import { ResultMistakesContext, type ResultMistakes } from "./result-mistakes";
import { useCloseSession } from "../navigation/use-close-session";
import { spacing } from "../theme";

/** The footer's ways out; see `PracticeResultScreenProps.exits`. */
export type ResultExits =
  | { kind: "menu" }
  | { kind: "exam"; rank: EarnedRankSlug; passed: boolean }
  | { kind: "guide"; onPlayAgain: () => void }
  | { kind: "puzzle"; onPlayAgain: () => void }
  | { kind: "game"; onPlayAgain: () => void; onBackToGame: () => void }
  | { kind: "featuredProblem"; onBackToList: () => void };

type PracticeResultScreenProps = {
  /**
   * The feature's setup screen. "Play again" closes the session modal, which
   * normally reveals this screen underneath; the href is the fallback when
   * the modal was opened without it (deep link, restored process).
   */
  setupHref: Href;
  /**
   * Which ways out the footer offers (default `"menu"`). Every kind keeps
   * "Play again"; they differ in what stands beside it:
   *
   * - `"menu"` — "Back to menu", which pops the setup too.
   * - `"exam"` — one button. Until the answer has passed it is "Play
   *   again", back to the exam's problem page the run was started from
   *   ("Back to menu" would pop the exam's screens out from under the
   *   player). Once it has passed (`passed`, from `ExamVerdictCard`), the
   *   same problem again is no next step, so the button becomes "Back to
   *   the <rank> exam" and pops the problem's page too, landing on the
   *   exam's list with the problem marked passed and the others still to
   *   take. A pass that completes the exam grants the rank, which
   *   `RankUpSheet` announces over the result. The puzzle exam's result
   *   draws the same footer (`ExamResultFooterButton`).
   * - `"guide"` — the session was opened from a guide's link card, over the
   *   guide: the primary button closes back to the guide ("Back to guide"),
   *   and "Play again" replays the problem in place (`onPlayAgain`), since
   *   closing the modal reveals the guide, not the practice's setup.
   * - `"puzzle"` — the same for a puzzle's position, memorised from the
   *   puzzle's page without solving it: "Back to Puzzle" closes back to
   *   that page, and "Play again" replays the position in place.
   * - `"game"` — the session was opened from inside an AI game, on top of
   *   it in the same stack: the primary button goes back to the game
   *   (`onBackToGame`), and "Play again" replays the problem in place, since
   *   closing the modal would leave the game.
   * - `"featuredProblem"` — the run was a featured position-memory problem
   *   opened from its page: Try Again (the primary button) closes back onto
   *   the problem's page, and Back to List (`onBackToList`) returns to the
   *   list it was picked from. Side by side like every other kind: stacked
   *   full-width, the two buttons took two footer rows from the result.
   */
  exits?: ResultExits;
  /** The result card rendered under the title. */
  children: ReactNode;
};

/**
 * Shared layout for every practice result screen: the result card, with the
 * ways out pinned to the bottom in the setup footer's `ModeButtonRow` —
 * normally "Back to menu" on the left (outlined) and "Play again" on the
 * right (filled), so the footer keeps the shape it had before the run
 * (`exits` names the exam and guide variants). The title
 * is the header's (registered in `moduleSessionScreens`).
 *
 * The labels and where each button goes are owned here, not by the
 * modules, so every result screen reads and behaves the same and a change
 * to either is made once.
 *
 * The screen also holds the hand-off between the score's "Incorrect" count
 * and a problem list (`ResultMistakesContext`), since it owns the scroll
 * both sit in.
 *
 * A challenge's result keeps the web result page's order: the score card,
 * then `ChallengeRecordStatus` (the EXP card and "Your record", or the
 * sign-in row), then the problem details and the related articles where
 * the module has them. The rest of that page is deliberately not ported:
 * its leaderboard preview shows other players, which the app never does,
 * and its native ad and its grid of the other practices in the module's
 * band are left out too.
 */
export function PracticeResultScreen({
  setupHref,
  exits = { kind: "menu" },
  children,
}: PracticeResultScreenProps) {
  const { close, closeToMenu } = useCloseSession(setupHref);
  const mistakes = useResultMistakesHandOff();

  return (
    <Screen edges={[]}>
      <ScrollView
        ref={mistakes.scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
      >
        <ResultMistakesContext.Provider value={mistakes.value}>
          <View ref={mistakes.contentRef} collapsable={false}>
            {children}
          </View>
        </ResultMistakesContext.Provider>
      </ScrollView>

      <BottomBar>
        <ResultFooter exits={exits} close={close} closeToMenu={closeToMenu} />
      </BottomBar>
    </Screen>
  );
}

/** The footer's buttons for one kind of `exits`. */
function ResultFooter({
  exits,
  close,
  closeToMenu,
}: {
  exits: ResultExits;
  close: () => void;
  closeToMenu: () => void;
}) {
  const { t } = useTranslation();
  switch (exits.kind) {
    case "guide":
      return (
        <ModeButtonRow
          secondary={{
            title: t("practiceResult.playAgain"),
            icon: "refresh",
            onPress: exits.onPlayAgain,
            testID: "result-play-again",
          }}
          primary={{
            title: t("practiceResult.backToGuide"),
            icon: "book-outline",
            onPress: close,
            testID: "result-back-to-guide",
          }}
        />
      );
    case "puzzle":
      return (
        <ModeButtonRow
          secondary={{
            title: t("practiceResult.playAgain"),
            icon: "refresh",
            onPress: exits.onPlayAgain,
            testID: "result-play-again",
          }}
          primary={{
            title: t("practiceResult.backToPuzzle"),
            icon: "extension-puzzle-outline",
            // The run was started from the memorize setup pushed over the
            // puzzle's page, so both come off: the modal and that setup.
            onPress: closeToMenu,
            testID: "result-back-to-puzzle",
          }}
        />
      );
    case "game":
      return (
        <ModeButtonRow
          secondary={{
            title: t("practiceResult.playAgain"),
            icon: "refresh",
            onPress: exits.onPlayAgain,
            testID: "result-play-again",
          }}
          primary={{
            title: t("practiceResult.backToGame"),
            icon: "arrow-undo",
            onPress: exits.onBackToGame,
            testID: "result-back-to-game",
          }}
        />
      );
    case "featuredProblem":
      return (
        <ModeButtonRow
          secondary={{
            title: t("positionMemory.result.backToList"),
            icon: "list",
            onPress: exits.onBackToList,
            testID: "result-back-to-list",
          }}
          primary={{
            title: t("positionMemory.result.tryAgain"),
            icon: "refresh",
            onPress: close,
            testID: "result-try-again",
          }}
        />
      );
    case "exam":
      return (
        <ExamResultFooterButton
          rank={exits.rank}
          passed={exits.passed}
          retryLabel={t("practiceResult.playAgain")}
          retryTestID="result-play-again"
          close={close}
          closeToMenu={closeToMenu}
        />
      );
    case "menu":
      return (
        <ModeButtonRow
          secondary={{
            title: t("practiceResult.backToMenu"),
            icon: "list",
            onPress: closeToMenu,
            testID: "result-back-to-menu",
          }}
          primary={{
            title: t("practiceResult.playAgain"),
            icon: "refresh",
            onPress: close,
            testID: "result-play-again",
          }}
        />
      );
  }
}

/**
 * The one button under a dojo exam problem's result: retry the problem
 * until the answer passes, then back to the exam's list (popping the
 * problem's page with the modal). See `ResultExits`' `"exam"`.
 */
export function ExamResultFooterButton({
  rank,
  passed,
  retryLabel,
  retryTestID,
  close,
  closeToMenu,
}: {
  readonly rank: EarnedRankSlug;
  readonly passed: boolean;
  readonly retryLabel: string;
  readonly retryTestID: string;
  readonly close: () => void;
  readonly closeToMenu: () => void;
}) {
  const { t } = useTranslation();
  return passed ? (
    <Button
      title={t("dojo.exam.backToExam", { rank: t(`ranks.names.${rank}`) })}
      icon="school-outline"
      size="lg"
      fullWidth
      onPress={closeToMenu}
      testID="result-back-to-exam"
    />
  ) : (
    <Button
      title={retryLabel}
      icon="refresh"
      size="lg"
      fullWidth
      onPress={close}
      testID={retryTestID}
    />
  );
}

/** The gap left above a view scrolled to the top: the content's padding. */
const SCROLL_TO_MARGIN = spacing.lg;

/**
 * One registered "open the missed problems" handler, and a scroll that puts
 * a view inside the result at the top of the screen.
 */
function useResultMistakesHandOff() {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const contentRef = useRef<ViewInstance>(null);
  const [handler, setHandler] = useState<(() => void) | undefined>(undefined);

  const register = useCallback((next: () => void) => {
    setHandler(() => next);
    return () =>
      setHandler((current) => (current === next ? undefined : current));
  }, []);

  const scrollTo = useCallback((view: ViewInstance | null) => {
    const content = contentRef.current;
    if (!view || !content) return;
    view.measureLayout(content, (_x, y) => {
      // `y` is from the top of the content wrapper, which sits under the
      // scroll content's padding.
      scrollRef.current?.scrollTo({
        y: Math.max(y + spacing.lg - SCROLL_TO_MARGIN, 0),
        animated: true,
      });
    });
  }, []);

  const value = useMemo<ResultMistakes>(
    () => ({ reveal: handler, register, scrollTo }),
    [handler, register, scrollTo],
  );
  return { scrollRef, contentRef, value };
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  // Top-aligned, not centred: the result grows after it first renders (the
  // EXP and record cards replace the "saving" line once the finish request
  // returns, the sign-in row appears once auth settles). Centred, every such
  // growth moved the score already on screen up by half of it.
  content: {
    padding: spacing.lg,
  },
});
