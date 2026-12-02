import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { serializeFenSessionParams } from "../fen/lib/route-params";
import { POSITION_MEMORY_TUTORIAL_FEN } from "../guides/content";
import { useHelpSheet } from "../help/ScreenHelp";
import { positionMemoryHelpPages } from "./help";

/** The web tutorial's memorisation clock, as a guide's link to it uses. */
const TUTORIAL_SECONDS = "60";

/**
 * Position memory's help sheet (`positionMemoryHelpPages`) for a screen's
 * header "?": `open` raises it, `sheet` is rendered as the screen's last
 * child. The tutorial page's button closes the sheet and starts a run on
 * the tutorial's position, with no `from` and no `id`, so nothing is
 * recorded and the result closes back onto the screen the help was opened
 * on.
 */
export function usePositionMemoryHelp() {
  const { t } = useTranslation();
  const router = useRouter();
  const help = useHelpSheet(
    positionMemoryHelpPages(t, {
      fen: POSITION_MEMORY_TUTORIAL_FEN,
      onTry: () => {
        help.close();
        router.push({
          pathname: "/practice/position-memory/session",
          params: {
            ...serializeFenSessionParams(POSITION_MEMORY_TUTORIAL_FEN),
            seconds: TUTORIAL_SECONDS,
          },
        });
      },
    }),
  );
  return help;
}
