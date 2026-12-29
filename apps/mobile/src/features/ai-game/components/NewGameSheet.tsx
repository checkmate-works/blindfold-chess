import type { IoniconsIconName } from "@react-native-vector-icons/ionicons";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  BottomSheet,
  ListIcon,
  ListRow,
  ListSection,
} from "../../../components";

/** One way to start a game. */
type GameStart = {
  /** Names its title and description under `aiGame.starts.<kind>`. */
  readonly kind: string;
  /**
   * The setup screen, or the screen that chooses the start and opens the
   * setup screen with it.
   */
  readonly href: Href;
  readonly icon: IoniconsIconName;
};

/**
 * The rows of the sheet, in the order they are listed: the standard game,
 * which most games are, then a set-up position, an opening, a PGN, the order
 * of the web's new-game page. A new way to start is one more entry here, with
 * its `title` and `description` under `aiGame.starts.<kind>` in every
 * dictionary.
 */
const GAME_STARTS: readonly GameStart[] = [
  {
    kind: "standard",
    href: "/play/ai-game",
    icon: "play-outline",
  },
  {
    kind: "position",
    href: "/play/ai-game/position",
    icon: "grid-outline",
  },
  {
    kind: "opening",
    href: "/play/ai-game/opening",
    icon: "book-outline",
  },
  {
    kind: "pgn",
    href: "/play/ai-game/pgn",
    icon: "document-text-outline",
  },
];

type Props = {
  readonly visible: boolean;
  readonly onClose: () => void;
};

/**
 * New Game (新しい対局): the sheet behind the "+" of the lists of games
 * (`NewGameButton`), one row per way to start a game, each with an icon and
 * one line on what it does. A row closes the sheet, then opens the setup
 * screen (`/play/ai-game`), where colour and strength are chosen, or first
 * the screen that chooses where the game starts from.
 *
 * @description
 * The ways other than the standard game are kept off the setup screen on
 * purpose. In 2026-11 a "how to start" choice was placed at the top of the
 * setup screen, and on a phone a choice most games never use pushed the
 * settings every game needs (colour, strength, the blindfold level) down the
 * screen; it was taken out, and the same shape is not to come back, neither
 * as that block nor as a toggle on the setup screen that reveals it.
 *
 * The sheet costs the standard game one tap, which used to have a button of
 * its own on the play tab. That was given up so that adding is the same "+"
 * on every list of the app and the web; home's card (`VsAiCard`) still opens
 * the setup screen at once.
 *
 * Nothing here needs an account: every start is worked out on the device,
 * so a signed-out player has the same rows.
 */
export function NewGameSheet({ visible, onClose }: Props) {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("aiGame.starts.newGame")}
    >
      <ListSection>
        {GAME_STARTS.map(({ kind, href, icon }) => (
          <ListRow
            key={kind}
            // aiGame.starts.standard.title, aiGame.starts.position.title,
            // aiGame.starts.opening.title, aiGame.starts.pgn.title
            title={t(`aiGame.starts.${kind}.title`)}
            // aiGame.starts.standard.description,
            // aiGame.starts.position.description,
            // aiGame.starts.opening.description, aiGame.starts.pgn.description
            subtitle={t(`aiGame.starts.${kind}.description`)}
            leading={<ListIcon ionicon={icon} />}
            onPress={() => {
              onClose();
              router.push(href);
            }}
            testID={`new-game-${kind}`}
          />
        ))}
      </ListSection>
    </BottomSheet>
  );
}
