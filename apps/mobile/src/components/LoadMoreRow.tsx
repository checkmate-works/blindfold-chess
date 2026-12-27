import { ActivityIndicator } from "react-native";
import { useTranslation } from "react-i18next";

import { useTheme } from "../theme";
import { ListRow } from "./List";

/**
 * The last row of a list read a page at a time, drawn while there are more
 * pages: a tap reads the next one, and after a failure tries it again.
 *
 * The row keeps its words and size while the page loads, with the spinner in
 * its trailing slot: nothing moves.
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
  const { colors } = useTheme();
  return (
    <ListRow
      title={t(more === "failed" ? "common.loadMoreFailed" : "common.loadMore")}
      accessory="none"
      trailing={
        more === "loading" ? (
          <ActivityIndicator color={colors.mutedForeground} />
        ) : undefined
      }
      disabled={more === "loading"}
      onPress={onPress}
      testID={testID}
    />
  );
}
