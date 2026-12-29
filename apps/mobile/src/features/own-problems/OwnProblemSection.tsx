import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  Button,
  FormError,
  ListIcon,
  ListRow,
  ListSection,
} from "../../components";
import { confirmDelete } from "../../lib/confirm-delete";
import { useMountedRef } from "../../lib/use-mounted-ref";
import { openWebPage } from "../../lib/web-pages";
import { postScreenNotice } from "../../navigation/screen-notice";
import { spacing } from "../../theme";
import {
  COMPOSE_KINDS,
  composeKindOf,
} from "../position-compose/compose-kinds";
import { deleteProblem } from "../position-compose/problem-edit-api";
import { OWN_PROBLEM_ROUTES, type OwnProblemKind } from "./own-problems-api";

/**
 * Own Problem Actions (自分の問題の編集・削除): what the author of a published
 * problem can do with it, on the problem's own page: edit it, open it on the
 * web, delete it.
 *
 * The order is that of a chunk's page: the ways on first, and under them,
 * apart from the rows, the red button for what cannot be undone. Because it
 * cannot, the deletion asks first; once done, the page closes and the screen
 * it lands on says so.
 *
 * The way to the web stays beside Edit because the edit requests other members
 * send are only there, and its subtitle names just those. The edit history is
 * not a row of this section: anyone who sees the problem can open it, from a
 * row of the page itself.
 *
 * This is the only way in. A "⋯" on the rows of the problem lists would be a
 * second one, on a row those lists share with other members' problems.
 *
 * Whose problem it is arrives with the author, after the page. The section
 * therefore goes near the page's end, under everything of the problem itself,
 * so that appearing late it moves nothing above it.
 */
export function OwnProblemSection({
  kind,
  id,
  onDeleted,
}: {
  kind: OwnProblemKind;
  id: string;
  /** The problem is gone: close its page. */
  onDeleted: () => void;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const mounted = useMountedRef();
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const composeKind = composeKindOf(kind);

  const remove = async () => {
    setDeleting(true);
    setFailed(false);
    const error = await deleteProblem(composeKind, id);
    if (error !== null) {
      if (!mounted.current) return;
      setDeleting(false);
      setFailed(true);
      return;
    }
    // The page closes before the notice is posted: it draws notices itself,
    // and only once it is leaving does it let the screen under it take this
    // one. A page the player already left must not go back a second time.
    if (mounted.current) onDeleted();
    postScreenNotice({ kind: "positionDeleted", as: composeKind });
  };

  const askToRemove = () =>
    confirmDelete(
      t,
      {
        // ownProblems.puzzle.deleteConfirm.title
        // ownProblems.memoryPosition.deleteConfirm.title
        title: t(`ownProblems.${kind}.deleteConfirm.title`),
        // ownProblems.puzzle.deleteConfirm.message
        // ownProblems.memoryPosition.deleteConfirm.message
        message: t(`ownProblems.${kind}.deleteConfirm.message`),
        // ownProblems.puzzle.deleteConfirm.confirm
        // ownProblems.memoryPosition.deleteConfirm.confirm
        confirm: t(`ownProblems.${kind}.deleteConfirm.confirm`),
      },
      () => void remove(),
    );

  return (
    <View style={styles.section}>
      <ListSection>
        <ListRow
          leading={<ListIcon ionicon="create-outline" />}
          title={t("ownProblems.edit")}
          onPress={() =>
            router.push({
              pathname: `${COMPOSE_KINDS[composeKind].routes.compose}/position`,
              params: { edit: id },
            })
          }
          disabled={deleting}
          testID="own-problem-edit"
        />
        <ListRow
          leading={<ListIcon ionicon="globe-outline" />}
          title={t("ownProblems.openOnWeb")}
          subtitle={t("ownProblems.openOnWebDescription")}
          accessory="external"
          onPress={() =>
            openWebPage(
              `${OWN_PROBLEM_ROUTES[kind].practice}/${encodeURIComponent(id)}`,
              i18n.language,
            )
          }
          testID="own-problem-web"
        />
      </ListSection>
      <Button
        title={t("ownProblems.delete")}
        variant="destructive"
        fullWidth
        onPress={askToRemove}
        loading={deleting}
        testID="own-problem-delete"
      />
      {failed ? (
        <FormError
          message={t("ownProblems.deleteFailed")}
          testID="own-problem-delete-error"
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.md,
  },
});
