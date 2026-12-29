import { useState } from "react";
import { useTranslation } from "react-i18next";

import { FloatingActionButton } from "../../../components";
import { NewGameSheet } from "./NewGameSheet";

/**
 * The "+" of the lists of games: opens the ways to start a new one
 * (`NewGameSheet`).
 *
 * @description
 * It means a new game wherever it is drawn. The play tab's "Shared games" side
 * has the button that publishes one in its place (`PublishGameButton`), with a
 * mark of its own: a "+" that changed its meaning with the side would be
 * pressed by mistake. It is not stopped when the device's game limit is reached: the
 * setup screen every start ends on stops the game and says why.
 */
export function NewGameButton() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <FloatingActionButton
        icon="add"
        onPress={() => setOpen(true)}
        accessibilityLabel={t("aiGame.starts.newGame")}
        testID="new-game"
      />
      <NewGameSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}
