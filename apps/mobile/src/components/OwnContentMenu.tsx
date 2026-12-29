import { useRef, useState } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";

import { confirmDelete } from "../lib/confirm-delete";
import { useMountedRef } from "../lib/use-mounted-ref";
import { BottomSheet } from "./BottomSheet";
import { MoreButton } from "./MoreButton";
import { OwnContentActions } from "./OwnContentActions";

type Props = {
  /** The title of what the viewer published: the sheet's heading. */
  readonly title: string;
  readonly editLabel: string;
  /** Opens the form; absent for what can no longer be edited. */
  readonly onEdit?: () => void;
  readonly deleteLabel: string;
  /** What is asked before the deletion (`confirmDelete`). */
  readonly question: Parameters<typeof confirmDelete>[1];
  /** Deletes it: `null` once it is gone, otherwise why not, to be shown. */
  readonly onDelete: () => Promise<string | null>;
  /** It is gone: close its page. Not called when the page already is. */
  readonly leave: () => void;
  /** It is gone, and the page with it: post the notice that says so. */
  readonly onDeleted: () => void;
  /** Something is under way on the page: neither row answers. */
  readonly busy: boolean;
  /** The button is `<prefix>-own-actions`, the rows as `OwnContentActions`. */
  readonly testIDPrefix: string;
};

/**
 * The "⋯" on the author line of what the viewer published themself (a puzzle,
 * a position-memory problem, a chunk, a game), on its own page, with the
 * sheet it opens: Edit and Delete.
 *
 * @description
 * It stands where another member's page has the "⋯" for Report and Block, and
 * where the web has its "⋯" menu with the same two actions. Neither is what
 * the author opens the page for, and a button as wide as the screen for the
 * one that cannot be undone drew the eye away from the content. A sheet and
 * not the web's dropdown, because every other "⋯" of the app opens one, and a
 * failed deletion can be explained in it, beside the row to try again with.
 *
 * The sheet can be closed while the deletion runs. A failure is then said in
 * an alert: the player would otherwise believe it was deleted.
 *
 * What the author has to notice stays on the page and out of this menu: how
 * many suggestions wait for an answer, and settling a chunk.
 *
 * The page closes before the notice is posted: it draws notices itself, and
 * only once it is leaving does it let the screen under it take this one. A
 * page the player left during the deletion must not go back a second time.
 */
export function OwnContentMenu({
  title,
  editLabel,
  onEdit,
  deleteLabel,
  question,
  onDelete,
  leave,
  onDeleted,
  busy,
  testIDPrefix,
}: Props) {
  const { t } = useTranslation();
  const mounted = useMountedRef();
  const [open, setOpen] = useState(false);
  // Read when the deletion is answered, which can be after the sheet closed.
  const isOpen = useRef(open);
  isOpen.current = open;
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setError(null);
    const failure = await onDelete();
    if (failure === null) {
      if (mounted.current) {
        setOpen(false);
        leave();
      }
      onDeleted();
      return;
    }
    if (mounted.current && isOpen.current) setError(failure);
    else Alert.alert(failure);
  };

  return (
    <>
      <MoreButton
        onPress={() => {
          setError(null);
          setOpen(true);
        }}
        accessibilityLabel={t("common.actionsFor", { title })}
        testID={`${testIDPrefix}-own-actions`}
      />
      <BottomSheet visible={open} onClose={() => setOpen(false)} title={title}>
        <OwnContentActions
          editLabel={editLabel}
          deleteLabel={deleteLabel}
          onEdit={
            onEdit &&
            (() => {
              // The sheet closes first: a screen pushed while it is up would
              // open underneath it on iOS.
              setOpen(false);
              onEdit();
            })
          }
          onDelete={() => confirmDelete(t, question, () => void remove())}
          busy={busy}
          error={error}
          testIDPrefix={testIDPrefix}
          errorTestID={`${testIDPrefix}-delete-error`}
        />
      </BottomSheet>
    </>
  );
}
