import { useState } from "react";

/**
 * What a bottom sheet is open for, kept after it closes: the screen unsets
 * `target` to close the sheet, and the sheet goes on drawing the last one
 * while it slides away.
 *
 * `onOpen` runs during the render in which a new target arrives, to start
 * the sheet over for it, so it may only set state of the same component. It
 * does not run for a target already there on the first render.
 *
 * @returns The target to draw (`null` before the first opening), and a setter
 *   for a sheet that turns itself into another one, such as Edit from a menu.
 */
export function useSheetTarget<T>(
  target: T | null,
  onOpen: (target: T) => void,
) {
  const [openedFor, setOpenedFor] = useState(target);
  const [shown, setShown] = useState(target);
  if (target !== openedFor) {
    setOpenedFor(target);
    if (target !== null) {
      setShown(target);
      onOpen(target);
    }
  }
  return [shown, setShown] as const;
}
