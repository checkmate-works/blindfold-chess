import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { ListRow, ListSection, SectionTitle } from "../../components";
import { SharedGameCard } from "../shared-games/SharedGameCard";
import type { UseSharedGames } from "../shared-games/use-shared-games";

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
  list: { state, setLike },
  style,
}: {
  username: string;
  list: Pick<UseSharedGames, "state" | "setLike">;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  if (state.status !== "loaded" || state.games.length === 0) return null;

  return (
    <View style={[styles.cards, style]}>
      <SectionTitle>{t("memberProfile.games")}</SectionTitle>
      {state.games.slice(0, PROFILE_GAMES_SHOWN).map((game) => (
        <SharedGameCard
          key={game.id}
          game={game}
          setLike={setLike}
          showAuthor={false}
        />
      ))}
      {state.hasMore || state.games.length > PROFILE_GAMES_SHOWN ? (
        <ListSection>
          <ListRow
            title={t("memberProfile.gamesSeeAll")}
            onPress={() =>
              router.push({
                pathname: "/members/[username]/games",
                params: { username },
              })
            }
            testID="member-profile-games-all"
          />
        </ListSection>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cards: {
    gap: 12,
  },
});
