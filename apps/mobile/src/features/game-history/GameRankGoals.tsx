import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { GAME_RANK_GOALS } from "@blindfold-chess/features/dojo-journey";

import { ListRow, ListSection } from "../../components";
import { BeltBadge } from "../dojo/BeltBadge";
import { requirementLabel } from "../dojo/requirements";

/**
 * The ranks a win against the engine earns, one row each with its belt, its
 * name and what the win needs, opening the rank's page. The web's `/games`
 * has the same two under its list.
 *
 * @description
 * It goes after the list, not over it: the controls above a list (the side
 * switch, the order) act on the list, and a rank among them reads as one
 * more of them. Shown to everyone, whatever rank they hold, as on the web.
 */
export function GameRankGoals() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <ListSection title={t("gameHistory.rankGoals")}>
      {GAME_RANK_GOALS.map(({ rank, requirement }) => (
        <ListRow
          key={rank}
          leading={<BeltBadge slug={rank} />}
          // ranks.names.1kyu, ranks.names.1dan
          title={t(`ranks.names.${rank}`)}
          subtitle={requirementLabel(requirement, t)}
          onPress={() => router.push(`/dojo/ranks/${rank}`)}
          testID={`game-rank-${rank}`}
        />
      ))}
    </ListSection>
  );
}
