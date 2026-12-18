import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "../../../components/Button";
import { fontSize, fontWeight, spacing, useTheme } from "../../../theme";
import {
  MovePracticePager,
  type MovePracticeCard,
} from "../../help/MovePracticePager";
import { ButtonInput } from "../components/ButtonInput";
import { checkTypedMove, type TypedMoveResult } from "./check-typed-move";
import { KEYBOARD_PRACTICE_TARGETS } from "./examples";
import { KeyCaps } from "./KeyCaps";

/**
 * The least height of a card's answer slot, which holds "Show an example",
 * the answer's heading over its keys, or nothing. At the default text size
 * the heading's line (14pt, about 17pt high), the gap under it (4pt) and a
 * row of keys (32pt) come to about 53pt, more than a ghost button's 48pt,
 * so neither filling of the slot changes a card's height.
 */
const ANSWER_MIN_HEIGHT = 56;

/**
 * Keypad practice (キーボード入力の練習): moves to type on the SAN keypad,
 * one at a time, each judged as the game would play it. Shown inside the
 * keyboard help's sheet, opened from one of its pages on that page's move
 * (`initialIndex`).
 *
 * @description
 * The keypad is the real `ButtonInput`, the same four key rows
 * (`MoveKeyRows`) the game's dock draws, so the keys practised are the keys
 * played. The dock's own footer is not copied: tapping the field for the
 * device keyboard would cover the sheet, and sharing the footer would mean
 * taking `MoveInputDock` apart; the help's editing page tells of the device
 * keyboard and of holding ⌫ instead.
 *
 * A task is given in words, with where the pieces stand when two of a kind
 * could go ("Knights on b1 and f3 can both reach d2…"), not as the SAN to
 * copy. In a game the player knows the move and not how to type it;
 * copying the answer would skip deciding how to say which piece moves.
 * The keys of the answer (`KeyCaps`) come up only after a miss or when the
 * player asks for them, and stay until the player moves to another task.
 *
 * No board is drawn: the keypad's four rows and its field take most of a
 * sheet that stops at 85% of the screen, and a board on top would push the
 * keys off a small phone. The task's words carry what a board would show.
 *
 * Judging is `checkTypedMove`, by the move the input plays, so every
 * spelling the game accepts is right here too. Like the game, a refused
 * input stays in the field to be corrected; a key pressed clears only the
 * verdict. Nothing typed here reaches the game.
 *
 * Only the tasks' cards turn sideways (`MovePracticePager`); the verdict
 * and the keypad stay fixed below them. A keypad inside the swiping row
 * would turn the card under the finger pressing its keys. The keypad is
 * built afresh for each task (`key={current}`, needed because two tasks
 * can share a position and React would otherwise keep the field), so a
 * move half typed is dropped as the card turns, and the verdict and the
 * shown answer are cleared with it. A task answered correctly stays marked
 * until the practice closes, since the cards can be visited in any order.
 *
 * Every card's answer slot keeps the same least height
 * (`ANSWER_MIN_HEIGHT`), whether it holds the button, the keys or nothing.
 * The row of cards is as tall as its tallest card, so a card that grew
 * when its answer came up would push the keypad below it down, away from
 * the player's finger.
 */
export function KeyboardPractice({
  initialIndex = 0,
}: {
  /** The task shown first; the help opens the practice on its page's move. */
  initialIndex?: number;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const [current, setCurrent] = useState(initialIndex);
  const [solved, setSolved] = useState<ReadonlySet<number>>(() => new Set());
  const [result, setResult] = useState<TypedMoveResult | null>(null);
  const [answerShown, setAnswerShown] = useState(false);
  const target = KEYBOARD_PRACTICE_TARGETS[current];

  const turnTo = (index: number) => {
    setCurrent(index);
    setResult(null);
    setAnswerShown(false);
  };
  const submit = (input: string) => {
    const checked = checkTypedMove(target, input);
    setResult(checked);
    if (checked.kind === "matched") {
      setSolved((done) => new Set(done).add(current));
    } else {
      setAnswerShown(true);
    }
  };
  const verdict = result && verdictText(t, result);

  const renderCard = (index: number, { shown, titleRef }: MovePracticeCard) => {
    const { key, typed, fen } = KEYBOARD_PRACTICE_TARGETS[index];
    // keyboardHelp.tasks.piece, keyboardHelp.tasks.pawn,
    // keyboardHelp.tasks.pieceTakes, keyboardHelp.tasks.pawnTakes,
    // keyboardHelp.tasks.checkOmitted, keyboardHelp.tasks.castleShort,
    // keyboardHelp.tasks.castleLong, keyboardHelp.tasks.promotion,
    // keyboardHelp.tasks.byFile, keyboardHelp.tasks.byRank,
    // keyboardHelp.tasks.bySquare
    const task = t(`keyboardHelp.tasks.${key}`);
    return (
      <>
        <Text
          ref={titleRef}
          style={[styles.task, { color: colors.foreground }]}
        >
          {task}
        </Text>
        <View style={styles.answerSlot}>
          {shown && answerShown && (
            <View
              style={styles.answer}
              accessible
              accessibilityLabel={t("keyboardHelp.exampleLabel", {
                description: t("keyboardHelp.practice.answer"),
                typed,
              })}
            >
              <Text
                style={[styles.answerLabel, { color: colors.mutedForeground }]}
              >
                {t("keyboardHelp.practice.answer")}
              </Text>
              <KeyCaps typed={typed} fen={fen} />
            </View>
          )}
          {shown && !answerShown && !solved.has(index) && (
            <Button
              title={t("keyboardHelp.practice.showAnswer")}
              variant="ghost"
              onPress={() => setAnswerShown(true)}
            />
          )}
        </View>
      </>
    );
  };

  return (
    <View style={styles.root}>
      <Text style={[styles.inset, { color: colors.mutedForeground }]}>
        {t("keyboardHelp.practice.hint")}
      </Text>
      <MovePracticePager
        count={KEYBOARD_PRACTICE_TARGETS.length}
        current={current}
        onChange={turnTo}
        renderCard={renderCard}
        solved={solved}
      />
      <View accessibilityLiveRegion="polite" style={styles.inset}>
        {!!verdict && (
          <Text style={[styles.verdict, { color: colors.foreground }]}>
            {verdict}
          </Text>
        )}
      </View>
      <View style={styles.inset}>
        <ButtonInput
          key={current}
          fen={target.fen}
          onSubmit={submit}
          onEdit={() => setResult(null)}
        />
      </View>
    </View>
  );
}

function verdictText(
  t: ReturnType<typeof useTranslation>["t"],
  result: TypedMoveResult,
): string {
  switch (result.kind) {
    case "matched":
      return t("keyboardHelp.practice.matched");
    case "otherMove":
      return t("keyboardHelp.practice.otherMove", { move: result.san });
    case "ambiguous":
      return t("keyboardHelp.practice.ambiguous", {
        candidates: result.candidates.join(" / "),
      });
    case "notAMove":
      return t("keyboardHelp.practice.notAMove");
  }
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  inset: { paddingHorizontal: spacing.lg },
  task: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    textAlign: "center",
  },
  answerSlot: {
    minHeight: ANSWER_MIN_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  answer: { alignItems: "center", gap: spacing.xs },
  answerLabel: { fontSize: fontSize.sm },
  verdict: { fontSize: fontSize.md, fontWeight: fontWeight.semibold },
});
