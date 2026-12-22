import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { StyleProp, ViewStyle } from "react-native";

import { ListRow, ListSection } from "../../components";
import type { ModeratedPlayer } from "../moderation";
import { SharedGameRow } from "../shared-games/SharedGameRow";
import type { SharedGamesState } from "../shared-games/use-shared-games";

/** How many games the profile itself lists; the rest are a screen away. */
export const PROFILE_GAMES_SHOWN = 3;

/**
 * The published games on a member's profile: the newest three, and "See
 * all" when there are more, which opens the member's games on a screen of
 * their own (`/members/[username]/games`).
 *
 * It draws nothing until the games are there, and nothing at all for a
 * member without any or when they could not be read: the profile is
 * complete without them, so their failure is not the profile's. No skeleton
 * holds its place, as whether there will be a section is not known; it is
 * therefore the profile's last part, where arriving late moves nothing.
 */
export function MemberGamesSection({
  username,
  state,
  onActions,
  style,
}: {
  username: string;
  state: SharedGamesState;
  onActions: (player: ModeratedPlayer) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  if (state.status !== "loaded" || state.games.length === 0) return null;

  return (
    <ListSection title={t("memberProfile.games")} style={style}>
      {state.games.slice(0, PROFILE_GAMES_SHOWN).map((game) => (
        <SharedGameRow
          key={game.id}
          game={game}
          onActions={onActions}
          showAuthor={false}
        />
      ))}
      {state.hasMore || state.games.length > PROFILE_GAMES_SHOWN ? (
        <ListRow
          key="all"
          title={t("memberProfile.gamesSeeAll")}
          onPress={() =>
            router.push({
              pathname: "/members/[username]/games",
              params: { username },
            })
          }
          testID="member-profile-games-all"
        />
      ) : null}
    </ListSection>
  );
}
