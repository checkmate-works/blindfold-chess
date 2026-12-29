import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { OwnContentMenu } from "../../components/OwnContentMenu";
import { postScreenNotice } from "../../navigation/screen-notice";
import {
  COMPOSE_KINDS,
  composeKindOf,
} from "../position-compose/compose-kinds";
import { deleteProblem } from "../position-compose/problem-edit-api";
import type { OwnProblemKind } from "./own-problems-api";

/**
 * Own Problem Actions (自分の問題の編集・削除): the "⋯" on the author line of
 * the viewer's own puzzle or position-memory problem, with Edit and Delete.
 *
 * This is the only way in. A "⋯" on the rows of the problem lists would be a
 * second one, on a row those lists share with other members' problems.
 */
export function OwnProblemMenu({
  kind,
  id,
  title,
  deleting,
  onDeletingChange,
  leave,
}: {
  kind: OwnProblemKind;
  id: string;
  title: string;
  /** The deletion is under way; held by the page, whose own rows wait too. */
  deleting: boolean;
  onDeletingChange: (deleting: boolean) => void;
  /** The problem is gone: close its page. */
  leave: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const composeKind = composeKindOf(kind);

  return (
    <OwnContentMenu
      title={title}
      editLabel={t("ownProblems.edit")}
      onEdit={() =>
        router.push({
          pathname: `${COMPOSE_KINDS[composeKind].routes.compose}/position`,
          params: { edit: id },
        })
      }
      deleteLabel={t("ownProblems.delete")}
      question={{
        // ownProblems.puzzle.deleteConfirm.title
        // ownProblems.memoryPosition.deleteConfirm.title
        title: t(`ownProblems.${kind}.deleteConfirm.title`),
        // ownProblems.puzzle.deleteConfirm.message
        // ownProblems.memoryPosition.deleteConfirm.message
        message: t(`ownProblems.${kind}.deleteConfirm.message`),
        // ownProblems.puzzle.deleteConfirm.confirm
        // ownProblems.memoryPosition.deleteConfirm.confirm
        confirm: t(`ownProblems.${kind}.deleteConfirm.confirm`),
      }}
      onDelete={async () => {
        onDeletingChange(true);
        const error = await deleteProblem(composeKind, id);
        onDeletingChange(false);
        return error === null ? null : t("ownProblems.deleteFailed");
      }}
      leave={leave}
      onDeleted={() =>
        postScreenNotice({ kind: "positionDeleted", as: composeKind })
      }
      busy={deleting}
      testIDPrefix="own-problem"
    />
  );
}
