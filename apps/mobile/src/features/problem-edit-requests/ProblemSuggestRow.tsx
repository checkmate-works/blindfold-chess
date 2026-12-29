import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { ListIcon, ListRow, ListSection } from "../../components";
import {
  OWN_PROBLEM_ROUTES,
  type OwnProblemKind,
} from "../own-problems/own-problems-api";

/**
 * The way from another member's problem to suggesting patterns for it: the
 * form while the viewer has no suggestion pending, the one they sent once
 * they have (a member has one at a time per problem, so the form would only
 * be refused).
 *
 * Shown to a signed-in member with a username on a problem that is not
 * theirs; the author's own way in, with the count of what is waiting, is a
 * row of `OwnProblemSection`. Whether a suggestion is pending arrives with
 * the author, after the page, so the row sits where that section does, near
 * the page's end, and appearing late moves nothing above it.
 */
export function ProblemSuggestRow({
  kind,
  id,
  pending,
}: {
  kind: OwnProblemKind;
  id: string;
  /** The viewer has a suggestion on this problem waiting for its author. */
  pending: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const routes = OWN_PROBLEM_ROUTES[kind].practice;
  return (
    <ListSection>
      <ListRow
        leading={<ListIcon ionicon="pricetags-outline" />}
        title={
          pending
            ? t("problemEditRequests.row.sent")
            : t("problemEditRequests.suggest.title")
        }
        subtitle={
          pending
            ? t("problemEditRequests.row.sentDescription")
            : t("problemEditRequests.row.suggestDescription")
        }
        onPress={() =>
          router.push({
            pathname: pending ? `${routes}/edit-requests` : `${routes}/suggest`,
            params: { id },
          })
        }
        testID={pending ? "problem-suggestion-sent" : "problem-suggest"}
      />
    </ListSection>
  );
}
