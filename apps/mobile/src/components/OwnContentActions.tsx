import { StyleSheet, View } from "react-native";

import { feedbackColors, spacing } from "../theme";
import { FormError } from "./FormError";
import { ListIcon, ListRow, ListSection } from "./List";

type Props = {
  readonly editLabel: string;
  readonly deleteLabel: string;
  /** Absent for what can only be deleted: there is no Edit row then. */
  readonly onEdit?: () => void;
  /** Asks first (`confirmDelete`): nothing takes a deletion back. */
  readonly onDelete: () => void;
  /** A deletion is under way: neither row answers. */
  readonly busy: boolean;
  /** Why the last deletion failed; `null` for none. */
  readonly error: string | null;
  /** The rows are `<prefix>-edit` and `<prefix>-delete`. */
  readonly testIDPrefix: string;
  readonly errorTestID: string;
};

/** Edit and Delete for what the viewer wrote, in the sheet its "⋯" opens. */
export function OwnContentActions({
  editLabel,
  deleteLabel,
  onEdit,
  onDelete,
  busy,
  error,
  testIDPrefix,
  errorTestID,
}: Props) {
  return (
    <View style={styles.actions}>
      <ListSection>
        {onEdit ? (
          <ListRow
            title={editLabel}
            leading={<ListIcon ionicon="create-outline" />}
            onPress={onEdit}
            disabled={busy}
            testID={`${testIDPrefix}-edit`}
          />
        ) : null}
        <ListRow
          title={deleteLabel}
          leading={
            <ListIcon ionicon="trash-outline" tint={feedbackColors.error} />
          }
          accessory="none"
          onPress={onDelete}
          disabled={busy}
          testID={`${testIDPrefix}-delete`}
        />
      </ListSection>
      {error !== null && <FormError message={error} testID={errorTestID} />}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    gap: spacing.md,
  },
});
