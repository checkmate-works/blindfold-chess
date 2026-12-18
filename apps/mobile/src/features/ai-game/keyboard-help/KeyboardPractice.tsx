import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "../../../components/Button";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../../theme";
import { ButtonInput } from "../components/ButtonInput";
import { checkTypedMove, type TypedMoveResult } from "./check-typed-move";
import { KEYBOARD_PRACTICE_TARGETS } from "./examples";
import { KeyCaps } from "./KeyCaps";

/**
 * Keypad practice (キーボード入力の練習): moves to type on the SAN keypad,
 * one at a time, each judged as the game would play it. Shown inside the
 * keyboard help's sheet.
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
 * player asks for them, and stay for the rest of that task.
 *
 * No board is drawn: the keypad's four rows and its field take most of a
 * sheet that stops at 85% of the screen, and a board on top would push the
 * keys off a small phone. The task's words carry what a board would show.
 *
 * Judging is `checkTypedMove`, by the move the input plays, so every
 * spelling the game accepts is right here too. Like the game, a refused
 * input stays in the field to be corrected; a key pressed clears only the
 * verdict. Nothing typed here reaches the game.
 */
export function KeyboardPractice() {
  const [index, setIndex] = useState(0);
  return (
    <Attempt
      key={index}
      index={index}
      next={() => setIndex((index + 1) % KEYBOARD_PRACTICE_TARGETS.length)}
    />
  );
}

// Remounted per task (`key`), so the field, the verdict and the shown
// answer start empty even when two tasks share a position.
function Attempt({ index, next }: { index: number; next: () => void }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const target = KEYBOARD_PRACTICE_TARGETS[index];
  const [result, setResult] = useState<TypedMoveResult | null>(null);
  const [answerShown, setAnswerShown] = useState(false);
  const [solved, setSolved] = useState(false);
  const submit = (input: string) => {
    const checked = checkTypedMove(target, input);
    setResult(checked);
    if (checked.kind === "matched") setSolved(true);
    else setAnswerShown(true);
  };
  // keyboardHelp.tasks.piece, keyboardHelp.tasks.pawn,
  // keyboardHelp.tasks.pieceTakes, keyboardHelp.tasks.pawnTakes,
  // keyboardHelp.tasks.checkOmitted, keyboardHelp.tasks.castleShort,
  // keyboardHelp.tasks.castleLong, keyboardHelp.tasks.promotion,
  // keyboardHelp.tasks.byFile, keyboardHelp.tasks.byRank,
  // keyboardHelp.tasks.bySquare
  const task = t(`keyboardHelp.tasks.${target.key}`);
  const verdict = result && verdictText(t, result);
  const last = index + 1 === KEYBOARD_PRACTICE_TARGETS.length;
  return (
    <View style={{ gap: spacing.md }}>
      <Text style={{ color: colors.mutedForeground }}>
        {t("keyboardHelp.practice.hint")}
      </Text>
      <View style={[styles.card, { backgroundColor: colors.muted }]}>
        <Text style={{ color: colors.mutedForeground }}>
          {index + 1} / {KEYBOARD_PRACTICE_TARGETS.length}
        </Text>
        <Text style={[styles.task, { color: colors.foreground }]}>{task}</Text>
        {answerShown && (
          <View
            style={styles.answer}
            accessible
            accessibilityLabel={t("keyboardHelp.exampleLabel", {
              description: t("keyboardHelp.practice.answer"),
              typed: target.typed,
            })}
          >
            <Text
              style={[styles.answerLabel, { color: colors.mutedForeground }]}
            >
              {t("keyboardHelp.practice.answer")}
            </Text>
            <KeyCaps typed={target.typed} fen={target.fen} />
          </View>
        )}
      </View>
      <View accessibilityLiveRegion="polite">
        {!!verdict && (
          <Text style={[styles.verdict, { color: colors.foreground }]}>
            {verdict}
          </Text>
        )}
      </View>
      <ButtonInput
        fen={target.fen}
        onSubmit={submit}
        onEdit={() => setResult(null)}
      />
      {!answerShown && !solved && (
        <Button
          title={t("keyboardHelp.practice.showAnswer")}
          variant="ghost"
          onPress={() => setAnswerShown(true)}
        />
      )}
      <Button
        title={
          last
            ? t("keyboardHelp.practice.restart")
            : t("keyboardHelp.practice.next")
        }
        variant={solved ? "primary" : "outline"}
        onPress={next}
      />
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
  card: {
    alignItems: "center",
    padding: spacing.lg,
    gap: spacing.sm,
    borderRadius: borderRadius.md,
  },
  task: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    textAlign: "center",
  },
  answer: { alignItems: "center", gap: spacing.xs },
  answerLabel: { fontSize: fontSize.sm },
  verdict: { fontSize: fontSize.md, fontWeight: fontWeight.semibold },
});
