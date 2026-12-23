import { useTranslation } from "react-i18next";

import { ListIcon, ListRow, ListSection } from "../../components";
import { openWebPage } from "../../lib/web-pages";
import { OWN_PROBLEM_ROUTES, type OwnProblemKind } from "./own-problems-api";

/**
 * The way from the viewer's own problem to its page on the web, where it is
 * edited and deleted and where its comments are: the app has none of these.
 * It is the last thing on the problem's page, so that arriving with the
 * author, after the page, it moves nothing.
 */
export function OwnProblemWebSection({
  kind,
  id,
}: {
  kind: OwnProblemKind;
  id: string;
}) {
  const { t, i18n } = useTranslation();
  return (
    <ListSection>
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
  );
}
