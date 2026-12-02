import { useCallback, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { HeaderIconButton } from "../../navigation/HeaderIconButton";
import { PagedSheet, type SheetPage } from "./PagedSheet";

/**
 * The header's "?" on a screen that is not a practice setup screen (a
 * puzzle's or a position-memory problem's list, page or session), where
 * `PracticeSetupScreen` does not draw one. It looks and reads as that
 * screen's "?" does.
 */
export function HelpHeaderButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <HeaderIconButton
      icon="help-circle-outline"
      accessibilityLabel={t("common.help")}
      onPress={onPress}
      testID="header-help"
    />
  );
}

/**
 * A help sheet (`PagedSheet`) a screen opens from its header's "?":
 * `open` raises it on its first page, and `sheet` is the element to render
 * as the screen's last child. `close` takes it down, for a page whose
 * picture leads somewhere (a "try it" button) and has to close the sheet
 * before it goes.
 */
export function useHelpSheet(pages: readonly SheetPage[]): {
  open: () => void;
  close: () => void;
  sheet: ReactNode;
} {
  const [visible, setVisible] = useState(false);
  // Stable, so a screen can hand them to its header options as a dependency.
  const open = useCallback(() => setVisible(true), []);
  const close = useCallback(() => setVisible(false), []);
  return {
    open,
    close,
    sheet: <PagedSheet pages={pages} visible={visible} onClose={close} />,
  };
}
