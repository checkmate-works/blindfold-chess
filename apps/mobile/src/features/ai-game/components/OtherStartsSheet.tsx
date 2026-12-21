import type Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  BottomSheet,
  ListIcon,
  ListRow,
  ListSection,
} from "../../../components";

/** One way to start a game other than from the standard position. */
type OtherStart = {
  /** Names its title and description under `aiGame.starts.<kind>`. */
  readonly kind: string;
  /** The screen that chooses the start and opens the setup screen with it. */
  readonly href: Href;
  readonly icon: keyof typeof Ionicons.glyphMap;
};

/**
 * The rows of the sheet, in the order they are listed: a set-up position,
 * an opening, a PGN, the order of the web's new-game page. A new way to
 * start is one more entry here, with its `title` and `description` under
 * `aiGame.starts.<kind>` in every dictionary.
 */
const OTHER_STARTS: readonly OtherStart[] = [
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
 * Other Ways to Start (ほかの始め方): the sheet behind the play tab's quiet
 * "Other ways to start" under "Start a game", one row per way to start a
 * game from somewhere other than the standard position, each with an icon
 * and one line on what it does. A row closes the sheet, then opens that
 * way's screen; the screen chooses the start and opens the usual setup
 * screen (`/play/ai-game`) with it, where colour and strength are chosen as
 * for any game.
 *
 * @description
 * These are kept off the setup screen on purpose. In 2026-11 a "how to
 * start" choice was placed at the top of the setup screen, and on a phone a
 * choice most games never use pushed the settings every game needs (colour,
 * strength, the blindfold level) down the screen; it was taken out, and the
 * same shape is not to come back, neither as that block nor as a toggle on
 * the setup screen that reveals it. Nor is the web's page of one card per
 * way copied in front of the setup: that would put an extra screen before
 * every standard game, which stays one tap from the play tab.
 *
 * Nothing here needs an account: every start is worked out on the device,
 * so a signed-out player has the same rows.
 */
export function OtherStartsSheet({ visible, onClose }: Props) {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("aiGame.starts.otherStarts")}
    >
      <ListSection>
        {OTHER_STARTS.map(({ kind, href, icon }) => (
          <ListRow
            key={kind}
            // aiGame.starts.position.title, aiGame.starts.opening.title,
            // aiGame.starts.pgn.title
            title={t(`aiGame.starts.${kind}.title`)}
            // aiGame.starts.position.description,
            // aiGame.starts.opening.description, aiGame.starts.pgn.description
            subtitle={t(`aiGame.starts.${kind}.description`)}
            leading={<ListIcon ionicon={icon} />}
            onPress={() => {
              onClose();
              router.push(href);
            }}
            testID={`other-start-${kind}`}
          />
        ))}
      </ListSection>
    </BottomSheet>
  );
}
