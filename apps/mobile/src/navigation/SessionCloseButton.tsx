import { useIsFocused } from "expo-router";

import { CloseIconButton } from "./CloseIconButton";
import { useHardwareBack } from "./use-hardware-back";
import { useQuitSession } from "./use-quit-session";

type Props = {
  /**
   * Ask before leaving. Timed sessions pass true: closing one throws away
   * the run. Results and training runs lose nothing and close at once.
   */
  confirm?: boolean;
  /** Finishing the run would be recorded; see `useQuitSession`. */
  recorded?: boolean;
  /** Runs instead of the default close (e.g. a session's own finish). */
  onClose?: () => void;
};

/**
 * The × that leaves the full-screen session modal (`useCloseSession`).
 *
 * A full-screen modal has no swipe to dismiss and no back chevron, so every
 * screen in `(session)` shows this button in its header or, for the
 * header-less timed sessions, in its own top row. The hit area is the platform's
 * minimum even though the glyph is smaller.
 *
 * On Android the system's back button leaves the modal too, without
 * pressing anything. Where this button asks first (`confirm`), the back
 * button is given the same handler while the screen is in front, so a timed
 * run cannot be thrown away by one press, and the screen it closes onto
 * still gets its "Session quit" notice. Where the button closes at once,
 * the back button is left to the navigator, which lands on the same screen.
 */
export function SessionCloseButton({
  confirm = false,
  recorded = false,
  onClose,
}: Props) {
  const handlePress = useQuitSession({ confirm, recorded, onClose });
  const isFocused = useIsFocused();
  useHardwareBack(handlePress, confirm && isFocused);

  return <CloseIconButton onPress={handlePress} testID="session-close" />;
}
