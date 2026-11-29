import { CloseIconButton } from "./CloseIconButton";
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
 */
export function SessionCloseButton({
  confirm = false,
  recorded = false,
  onClose,
}: Props) {
  const handlePress = useQuitSession({ confirm, recorded, onClose });

  return <CloseIconButton onPress={handlePress} testID="session-close" />;
}
