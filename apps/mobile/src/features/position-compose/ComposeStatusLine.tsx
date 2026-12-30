import { useTranslation } from "react-i18next";

import type { ComposeState } from "./compose-session";
import { composeErrorKey } from "./compose-validation";
import { DraftStatusLine } from "./DraftStatusLine";
import { composeSessions } from "./use-compose-session";

/**
 * The `DraftStatusLine` of the problem being written, the same at the top of
 * each step: how its last save went, in the composer's words
 * for the error, with Retry saving it again at once. Nothing, and no room
 * kept for it, while a published problem is edited: that is never saved by
 * itself.
 */
export function ComposeStatusLine({ state }: { state: ComposeState }) {
  const { t } = useTranslation();
  if (state.target !== null) return null;
  return (
    <DraftStatusLine
      status={state.sync}
      // The keys are listed at `composeErrorKey`.
      errorMessage={
        state.errorCode === null ? null : t(composeErrorKey(state.errorCode))
      }
      onRetry={() => void composeSessions[state.kind].flush()}
    />
  );
}
