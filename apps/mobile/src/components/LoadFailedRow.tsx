import { useTranslation } from "react-i18next";

import { ListRow } from "./List";

/**
 * The one row a list shows in place of its items when they could not be
 * read: what failed (`title`), and that a tap tries again. It carries no
 * chevron, since the tap leads nowhere.
 */
export function LoadFailedRow({
  title,
  onRetry,
  testID,
}: {
  readonly title: string;
  readonly onRetry: () => void;
  readonly testID: string;
}) {
  const { t } = useTranslation();
  return (
    <ListRow
      title={title}
      subtitle={t("common.tapToRetry")}
      accessory="none"
      onPress={onRetry}
      testID={testID}
    />
  );
}
