import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { EMPTY_BOARD_FEN } from "@blindfold-chess/features/chess-core/fen";
import type { PositionDraftSummary } from "@blindfold-chess/features/position-draft";

import {
  BoardThumb,
  BottomSheet,
  FormError,
  ListIcon,
  ListRow,
  ListSection,
} from "../../components";
import { MoreButton } from "../../components/MoreButton";
import { OwnContentActions } from "../../components/OwnContentActions";
import { confirmDelete } from "../../lib/confirm-delete";
import { formatLocalDate } from "../../lib/format-local-date";
import { useMountedRef } from "../../lib/use-mounted-ref";
import { feedbackColors, spacing } from "../../theme";
import { COMPOSE_KINDS } from "./compose-kinds";
import { composeErrorKey } from "./compose-validation";

/** What a draft is called: its title, or its kind's word for one without. */
function useDraftTitle(): (draft: PositionDraftSummary) => string {
  const { t } = useTranslation();
  // puzzleCompose.drafts.untitled, memoryCompose.drafts.untitled
  return ({ title, kind }) =>
    title ?? t(`${COMPOSE_KINDS[kind].words}.drafts.untitled`);
}

/**
 * One draft in the list of drafts: its board (an empty one before a
 * position is set up), its title, when it last changed, and a "⋯".
 *
 * A draft this app cannot read is drawn faded with the reason and does not
 * open, rather than being hidden: it is the member's work, and another
 * version of the app or the web may still open it. Its "⋯" stays, since it
 * takes one of the member's draft places until it is deleted.
 *
 * The "⋯" is beside the `ListRow`, not inside it: a control nested in a
 * pressable row cannot be reached by a screen reader.
 */
export function DraftRow({
  draft,
  onOpen,
  onActions,
}: {
  draft: PositionDraftSummary;
  onOpen: () => void;
  onActions: () => void;
}) {
  const { t, i18n } = useTranslation();
  const title = useDraftTitle()(draft);
  const date = formatLocalDate(draft.updatedAt, i18n.language);
  // positionCompose.drafts.unreadable.{newerVersion,invalid}
  const reason = draft.readable
    ? null
    : t(
        `positionCompose.drafts.unreadable.${draft.unreadableReason ?? "invalid"}`,
      );

  return (
    <View style={styles.row}>
      <View style={styles.main}>
        <ListRow
          leading={<BoardThumb fen={draft.fen ?? EMPTY_BOARD_FEN} />}
          title={title}
          subtitle={reason === null ? date : `${date} · ${reason}`}
          accessory="none"
          onPress={draft.readable ? onOpen : undefined}
          disabled={!draft.readable}
          testID={`${draft.kind}-draft-${draft.id}`}
        />
      </View>
      <MoreButton
        onPress={onActions}
        accessibilityLabel={t("positionCompose.drafts.actionsFor", { title })}
        testID={`${draft.kind}-draft-${draft.id}-actions`}
      />
    </View>
  );
}

/**
 * The sheet a draft's "⋯" opens: Open and Delete, or Delete alone for a
 * draft this app cannot read. Deleting asks first, as nothing takes it back,
 * and a failure is said in the sheet, which stays open to try again.
 */
export function DraftActionsSheet({
  draft,
  onClose,
  onOpen,
  onDelete,
}: {
  /** The draft the sheet is about; `null` closes it. */
  draft: PositionDraftSummary | null;
  onClose: () => void;
  onOpen: (draft: PositionDraftSummary) => void;
  /** Deletes the draft: `null` once it is gone, otherwise the error name. */
  onDelete: (draft: PositionDraftSummary) => Promise<string | null>;
}) {
  const { t } = useTranslation();
  const titleOf = useDraftTitle();
  const mounted = useMountedRef();

  // What the sheet shows stays while it slides away after `draft` turns null.
  // The deletion and its failure carry their draft's id: the sheet can be
  // closed during one and opened for another draft before it ends.
  const [openedFor, setOpenedFor] = useState(draft);
  const [shown, setShown] = useState(draft);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [failure, setFailure] = useState<{
    readonly id: string;
    readonly message: string;
  } | null>(null);
  if (draft !== openedFor) {
    setOpenedFor(draft);
    if (draft) {
      setShown(draft);
      setFailure(null);
    }
  }
  const busy = deletingId !== null;
  const error =
    failure !== null && failure.id === shown?.id ? failure.message : null;

  const askToDelete = (target: PositionDraftSummary) =>
    confirmDelete(
      t,
      {
        title: t("positionCompose.drafts.deleteConfirm.title"),
        message: t("positionCompose.drafts.deleteConfirm.message"),
        confirm: t("positionCompose.drafts.delete"),
      },
      () => {
        setDeletingId(target.id);
        setFailure(null);
        void onDelete(target).then((code) => {
          if (!mounted.current) return;
          setDeletingId(null);
          if (code === null) return;
          // The keys are listed at `composeErrorKey`.
          setFailure({ id: target.id, message: t(composeErrorKey(code)) });
        });
      },
    );

  return (
    <BottomSheet
      visible={draft !== null}
      onClose={onClose}
      title={shown === null ? "" : titleOf(shown)}
    >
      {shown === null ? null : shown.readable ? (
        <OwnContentActions
          editLabel={t("positionCompose.drafts.open")}
          deleteLabel={t("positionCompose.drafts.delete")}
          onEdit={() => onOpen(shown)}
          onDelete={() => askToDelete(shown)}
          busy={busy}
          error={error}
          testIDPrefix={`${shown.kind}-draft`}
          errorTestID={`${shown.kind}-draft-error`}
        />
      ) : (
        <View style={styles.actions}>
          <ListSection>
            <ListRow
              title={t("positionCompose.drafts.delete")}
              leading={
                <ListIcon ionicon="trash-outline" tint={feedbackColors.error} />
              }
              accessory="none"
              onPress={() => askToDelete(shown)}
              disabled={busy}
              testID={`${shown.kind}-draft-delete`}
            />
          </ListSection>
          {error !== null && (
            <FormError message={error} testID={`${shown.kind}-draft-error`} />
          )}
        </View>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: spacing.xs,
  },
  main: {
    flex: 1,
  },
  actions: {
    gap: spacing.md,
  },
});
