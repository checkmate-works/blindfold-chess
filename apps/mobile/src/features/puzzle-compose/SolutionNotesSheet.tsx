import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  PUZZLE_NOTE_MAX_LENGTH,
  type PositionDraftSolutionMove,
} from "@blindfold-chess/features/position-draft";

import { BottomSheet, Button, TextField } from "../../components";
import { spacing } from "../../theme";
import { numberedSolutionMoves } from "./SolutionStrip";

/**
 * Solution Notes Sheet (手順のメモ): a note for each move of the solution, all
 * optional, in a sheet because a field under every move does not fit beside
 * the board on a phone.
 *
 * There is nothing to submit: each change goes straight to the puzzle, which
 * saves itself, so closing the sheet in any way keeps what was written.
 */
export function SolutionNotesSheet({
  visible,
  fen,
  solution,
  onChangeNote,
  onClose,
}: {
  visible: boolean;
  /** The puzzle's starting position. */
  fen: string;
  solution: readonly PositionDraftSolutionMove[];
  /** The note of the move at `index` now reads `note`. */
  onChangeNote: (index: number, note: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const labels = numberedSolutionMoves(fen, solution);
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("puzzleCompose.solution.notes")}
      footer={
        <Button
          title={t("common.close")}
          onPress={onClose}
          variant="secondary"
          fullWidth
          testID="solution-notes-close"
        />
      }
    >
      <View style={styles.fields}>
        {solution.map(({ note }, index) => (
          <TextField
            key={index}
            label={labels[index]}
            requirement={{
              kind: "optional",
              text: t("account.setupUsername.optional"),
            }}
            value={note}
            onChangeText={(text) => onChangeNote(index, text)}
            maxLength={PUZZLE_NOTE_MAX_LENGTH}
            multiline
            textAlignVertical="top"
            testID={`solution-note-${index}`}
          />
        ))}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  fields: {
    gap: spacing.lg,
    paddingBottom: spacing.sm,
  },
});
