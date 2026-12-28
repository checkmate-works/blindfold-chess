import { DraftsScreen } from "../../../features/position-compose/DraftsScreen";

/**
 * Position Memory Drafts (ポジションの記憶の下書き): the position-memory problems
 * the member has begun and not published.
 *
 * @flow Opened from the sheet of the problem list's "+" (`./index`) and from
 * the member's published problems (`./mine`); also where the composer is left
 * to when it was opened from here.
 */
export default function MemoryDraftsRoute() {
  return <DraftsScreen kind="memory" />;
}
