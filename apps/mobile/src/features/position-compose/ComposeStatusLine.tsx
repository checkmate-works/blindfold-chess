import { useTranslation } from "react-i18next";

import type { ComposeState } from "./compose-session";
import { composeErrorKey } from "./compose-validation";
import { DraftStatusLine } from "./DraftStatusLine";
import { composeSessions } from "./use-compose-session";

/**
 * The `DraftStatusLine` of the problem being written, the same at the top of
 * each step: how its last save went, in the composer's words
 * for the error, with Retry saving it again at once.
 */
export function ComposeStatusLine({ state }: { state: ComposeState }) {
  const { t } = useTranslation();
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
