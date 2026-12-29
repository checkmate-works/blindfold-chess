import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { ListIcon, ListRow, ListSection } from "../../components";
import { OWN_PROBLEM_ROUTES, type OwnProblemKind } from "./own-problems-api";

/**
 * The author's own section on the page of a problem they published: the way
 * to the pattern suggestions other members sent for it.
 *
 * It is a row of the page and not of the author line's "⋯"
 * (`OwnProblemMenu`, with Edit and Delete), because its subtitle says how
 * many suggestions wait for an answer, which the author would not learn from
 * a closed menu. The edit history is not a row of this section: anyone who
 * sees the problem can open it, from a row of the page itself.
 *
 * Whose problem it is arrives with the author, after the page. The section
 * therefore goes near the page's end, under everything of the problem itself,
 * so that appearing late it moves nothing above it.
 */
export function OwnProblemSection({
  kind,
  id,
  pendingEditRequests,
  disabled,
}: {
  kind: OwnProblemKind;
  id: string;
  /** The pattern suggestions of other members that wait for an answer. */
  pendingEditRequests: number;
  /** The problem is being deleted: its page is about to close. */
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <ListSection>
      <ListRow
        leading={<ListIcon ionicon="pricetags-outline" />}
        title={t("problemEditRequests.title")}
        subtitle={
          pendingEditRequests > 0
            ? t("problemEditRequests.row.pendingCount", {
                count: pendingEditRequests,
              })
            : t("problemEditRequests.row.nonePending")
        }
        onPress={() =>
          router.push({
            pathname: `${OWN_PROBLEM_ROUTES[kind].practice}/edit-requests`,
            params: { id },
          })
        }
        disabled={disabled}
        testID="own-problem-edit-requests"
      />
    </ListSection>
  );
}
