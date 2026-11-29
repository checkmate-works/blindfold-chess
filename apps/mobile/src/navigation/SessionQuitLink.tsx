import { useTranslation } from "react-i18next";

import { SessionTextAction } from "../components/SessionTextAction";
import { useQuitSession } from "./use-quit-session";

/**
 * The "Quit" link under a timed session's score, asking before it leaves.
 * It is drawn as `SessionTextAction`, the look training's Skip and End
 * share, so the two modes read the same. It does what the header's × does;
 * the link sits where the eye already is at the end of a run, as on the web.
 */
export function SessionQuitLink({ recorded }: { readonly recorded: boolean }) {
  const { t } = useTranslation();
  const handlePress = useQuitSession({ confirm: true, recorded });

  return (
    <SessionTextAction
      title={t("common.quit")}
      onPress={handlePress}
      testID="session-quit"
    />
  );
}
