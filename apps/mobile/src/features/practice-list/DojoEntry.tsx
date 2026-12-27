import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  currentStageCount,
  type RankJourney,
} from "@blindfold-chess/features/dojo-journey";
import type { RankSlug } from "@blindfold-chess/features/dojo-ranks";

import { ListRow, ListSection, SkeletonText } from "../../components";
import { LIST_FOOTNOTE_LINE } from "../../components/Skeleton";
import { BeltBadge } from "../dojo/BeltBadge";
import { stageValue } from "../dojo/RankStageProgress";

/**
 * The way into the dojo at the top of the practice tab: one row with the
 * next goal's belt, and under "Dojo" the rank to aim for and how far the
 * stage in progress is ("Next goal: 5th Kyū · Learn 2 / 5"). The web's
 * practice page has the same row (its file of the same name), under the
 * section title that every web page opens with.
 *
 * @description
 * The row is named after the dojo, not after the goal, so that it has
 * something to show to every player: once 1dan is held there is no next
 * goal, and only the line under the name changes to say so. A card that was
 * itself the goal used to sit on home and had nothing left to say there.
 *
 * It is one row, not the dojo's card with its stages and next-step button:
 * a card that tall pushes the practices off the first screen. The next step
 * can also be a guide or an AI game, which are not on this list, so it is
 * the dojo that leads on to it.
 *
 * Until the rank is known the line is a placeholder and the badge the
 * unranked one, rather than 5kyu's, which would then change. The row
 * already opens the dojo.
 *
 * `navigate` rather than `push`: it switches to the dojo while the dojo is
 * a tab.
 */
export function DojoEntry({
  highest,
  nextJourney,
  rankKnown,
}: {
  readonly highest: RankSlug | undefined;
  /** The journey of the rank to aim for; undefined once 1dan is held. */
  readonly nextJourney: RankJourney | undefined;
  readonly rankKnown: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const count = nextJourney && currentStageCount(nextJourney);
  const status = nextJourney
    ? [
        t("dojo.entry.goal", { rank: t(`ranks.names.${nextJourney.rank}`) }),
        // dojo.stages.learn, dojo.stages.practice, dojo.stages.exam
        count && `${t(`dojo.stages.${count.stage}`)} ${stageValue(count, t)}`,
      ]
        .filter(Boolean)
        .join(" · ")
    : t("dojo.entry.allAchieved", {
        rank: t(`ranks.names.${highest ?? "1dan"}`),
      });

  return (
    <ListSection>
      <ListRow
        leading={
          <BeltBadge
            slug={rankKnown ? (nextJourney?.rank ?? "1dan") : "mukyu"}
          />
        }
        title={t("tabs.dojo")}
        subtitle={rankKnown ? status : undefined}
        footnote={
          rankKnown ? undefined : (
            <SkeletonText width="60%" lineHeight={LIST_FOOTNOTE_LINE} />
          )
        }
        onPress={() => router.navigate("/dojo")}
        testID="practice-dojo"
      />
    </ListSection>
  );
}
