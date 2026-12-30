import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { GAME_RANK_GOALS } from "@blindfold-chess/features/dojo-journey";
import { rankStanding } from "@blindfold-chess/features/dojo-ranks";

import { useAuth } from "../../auth/use-auth";
import { ListRow, ListSection } from "../../components";
import { BeltBadge } from "../dojo/BeltBadge";
import { StandingPill } from "../dojo/RankGoalCard";
import { parseHighestRank, requirementLabel } from "../dojo/requirements";

/**
 * The ranks a win against the engine earns, one row each with its belt, its
 * name and what the win needs, opening the rank's page. The web's `/games`
 * has the same two under its list.
 *
 * @description
 * It goes after the list, not over it: the controls above a list (the side
 * switch, the order) act on the list, and a rank among them reads as one
 * more of them. Shown to everyone, whatever rank they hold, as on the web; a
 * rank the player holds carries the "Earned" pill. The pill has the word and
 * not only the done mark of the dojo's list, because the other row here says
 * nothing of its standing that would explain a bare mark.
 */
export function GameRankGoals() {
  const { t } = useTranslation();
  const router = useRouter();
  const { status, account } = useAuth();
  const highest =
    status === "signedIn" ? parseHighestRank(account?.highestRank) : undefined;
  return (
    <ListSection title={t("gameHistory.rankGoals")}>
      {GAME_RANK_GOALS.map(({ rank, requirement }) => {
        const earned = rankStanding(rank, highest) === "achieved";
        // ranks.names.1kyu, ranks.names.1dan
        const name = t(`ranks.names.${rank}`);
        const needs = requirementLabel(requirement, t);
        return (
          <ListRow
            key={rank}
            leading={<BeltBadge slug={rank} />}
            title={name}
            subtitle={needs}
            trailing={earned ? <StandingPill standing="achieved" /> : undefined}
            accessibilityLabel={
              earned
                ? `${name}, ${needs}, ${t("dojo.status.achieved")}`
                : undefined
            }
            onPress={() => router.push(`/dojo/ranks/${rank}`)}
            testID={`game-rank-${rank}`}
          />
        );
      })}
    </ListSection>
  );
}
