import { PracticeIcon, isPracticeIconName } from "@blindfold-chess/icons";

import { useTheme, withAlpha } from "../theme";
import { ListIcon } from "./List";

/**
 * A practice's own icon in a list row's leading tile, for any list that
 * names a practice (My Records' challenge picker, Your Rankings, the
 * activity breakdown), so a practice is told by the same picture wherever
 * it is listed. A pale primary tile with a primary glyph, as the web's My
 * Records draws it, not a solid primary one: a solid tile reads as a filled
 * primary button, and these rows are lists, not a screen's main action.
 *
 * @param module - The registry's module id (`coordinate_quiz`), as stored
 *   with a result, a rank or an Exp event. One this build has no icon for
 *   (a practice only a newer web has) draws nothing, so a caller that lines
 *   rows up keeps its own empty slot.
 */
export function PracticeListIcon({ module }: { module: string }) {
  const { colors } = useTheme();
  if (!isPracticeIconName(module)) return null;
  return (
    <ListIcon tint={withAlpha(colors.primary, 0.1)}>
      <PracticeIcon name={module} size={20} color={colors.primary} />
    </ListIcon>
  );
}
