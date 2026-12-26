import { useTranslation } from "react-i18next";

import { ListRow } from "../../components";

/**
 * The last row of the timeline and of a list of posts while there are more:
 * reads the next page, says so while it is read, and offers another try
 * after a failure.
 */
export function LoadMoreRow({
  more,
  onPress,
  testID,
}: {
  readonly more: "idle" | "loading" | "failed";
  readonly onPress: () => void;
  readonly testID: string;
}) {
  const { t } = useTranslation();
  return (
    <ListRow
      title={
        more === "loading"
          ? t("records.loading")
          : more === "failed"
            ? t("sharedGames.list.loadMoreFailed")
            : t("sharedGames.list.loadMore")
      }
      accessory="none"
      disabled={more === "loading"}
      onPress={onPress}
      testID={testID}
    />
  );
}
