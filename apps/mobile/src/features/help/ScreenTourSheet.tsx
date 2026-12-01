import { useTranslation } from "react-i18next";

import { PagedSheet } from "./PagedSheet";
import { screenTourPages, type ScreenTour } from "./screen-tours";

type Props = {
  tour: ScreenTour;
  visible: boolean;
  onClose: () => void;
};

/** A screen's tour (`SCREEN_TOURS`), one page at a time in a bottom sheet. */
export function ScreenTourSheet({ tour, visible, onClose }: Props) {
  const { t } = useTranslation();
  return (
    <PagedSheet
      pages={screenTourPages(t, tour)}
      visible={visible}
      onClose={onClose}
    />
  );
}
