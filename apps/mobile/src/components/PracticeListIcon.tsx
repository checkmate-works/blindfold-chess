import { PracticeIcon, isPracticeIconName } from "@blindfold-chess/icons";

import { ListIcon, useListIconGlyph } from "./List";

/**
 * A practice's own icon in a list row's leading tile, for any list that
 * names a practice (My Records' challenge picker, Your Rankings, the
 * activity breakdown), so a practice is told by the same picture wherever
 * it is listed. `ListIcon`'s blue tone, as the web's My Records draws it:
 * a pale tile with the glyph in the brand's blue, in both themes. Not
 * `primary`, which is a warm white in dark mode and drew these tiles as
 * grey as the plain rows' beside them.
 *
 * @param module - The registry's module id (`coordinate_quiz`), as stored
 *   with a result, a rank or an Exp event. One this build has no icon for
 *   (a practice only a newer web has) draws nothing, so a caller that lines
 *   rows up keeps its own empty slot.
 */
export function PracticeListIcon({ module }: { module: string }) {
  const glyph = useListIconGlyph("blue");
  if (!isPracticeIconName(module)) return null;
  return (
    <ListIcon tone="blue">
      <PracticeIcon name={module} size={20} color={glyph} />
    </ListIcon>
  );
}
