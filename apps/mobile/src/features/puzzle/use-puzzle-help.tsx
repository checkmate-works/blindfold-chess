import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import { useHelpSheet } from "../help/ScreenHelp";
import { puzzleHelpPages } from "./help";

/**
 * The puzzles' help sheet (`puzzleHelpPages`) for a screen's header "?":
 * `open` raises it, `sheet` is rendered as the screen's last child.
 */
export function usePuzzleHelp() {
  const { t } = useTranslation();
  const pages = useMemo(() => puzzleHelpPages(t), [t]);
  return useHelpSheet(pages);
}
