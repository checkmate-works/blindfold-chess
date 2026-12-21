import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { spacing } from "../theme";

/**
 * How many points of the window's bottom the on-screen keyboard covers: its
 * height while it is up on iOS, 0 otherwise.
 *
 * A screen whose actions are pinned to the bottom edge (a `BottomBar`) pads
 * itself by this so the actions stay above the keyboard: without it a
 * multi-line text box leaves the player typing with the screen's only
 * button out of sight, and nothing on the keyboard closes it (Return adds a
 * line).
 *
 * @description
 * iOS only. iOS lays the keyboard over the window and leaves the layout as
 * it is; Android resizes the window itself (Expo's default
 * `softwareKeyboardLayoutMode`, "resize"), so the bottom edge is already
 * above the keyboard there and padding by its height as well would leave a
 * keyboard-sized gap.
 *
 * The value follows `keyboardWillShow` / `keyboardWillHide`, which fire as
 * the keyboard starts to move, so the padding changes with it and not after
 * it has landed.
 */
export function useKeyboardCover(): number {
  const [cover, setCover] = useState(0);

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const shown = Keyboard.addListener("keyboardWillShow", (event) =>
      setCover(event.endCoordinates.height),
    );
    const hidden = Keyboard.addListener("keyboardWillHide", () => setCover(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  return cover;
}

/**
 * The bottom padding that lifts a screen's `BottomBar` just above the
 * keyboard: 0 while the keyboard is down.
 *
 * It is what the keyboard covers, less the home indicator's inset (the bar
 * pads that itself, in its own colour, and the keyboard already covers
 * it), plus a small gap so the bar's buttons do not touch the keys. It goes
 * on the `Screen` that holds the bar; that screen leaves the bottom edge
 * out of its safe area, as `BottomBar` asks, so its bottom is the window's.
 */
export function useKeyboardBottomPadding(): number {
  const cover = useKeyboardCover();
  const insets = useSafeAreaInsets();
  return cover > 0 ? Math.max(0, cover - insets.bottom) + spacing.sm : 0;
}
