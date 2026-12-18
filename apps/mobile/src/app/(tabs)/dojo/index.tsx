import { useLayoutEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Href } from "expo-router";
import { useNavigation, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  EARNED_RANK_SLUGS,
  rankStanding,
} from "@blindfold-chess/features/dojo-ranks";

import {
  CelebrationMark,
  DoneMark,
  ListIcon,
  ListRow,
  ListSection,
} from "../../../components";
import { BeltBadge } from "../../../features/dojo/BeltBadge";
import {
  RankGoalCard,
  RankGoalCardSkeleton,
} from "../../../features/dojo/RankGoalCard";
import { RankLadder } from "../../../features/dojo/RankLadder";
import { RankRequirementList } from "../../../features/dojo/RankRequirementList";
import { RankStageProgress } from "../../../features/dojo/RankStageProgress";
import { useDojoJourney } from "../../../features/dojo/use-dojo-journey";
import {
  DOJO_GOAL_TARGET,
  DOJO_JOURNEY_TARGET,
  DOJO_LADDER_TARGET,
  DOJO_REQUIREMENTS_TARGET,
} from "../../../features/help/screen-tours";
import { ScreenTourSheet } from "../../../features/help/ScreenTourSheet";
import {
  TabTourScrollView,
  TourTarget,
} from "../../../features/help/TourSpotlight";
import { useOnboardingTour } from "../../../features/onboarding/hooks/useOnboardingTour";
import { HeaderIconButton } from "../../../navigation/HeaderIconButton";
import { fontSize, spacing, useTheme } from "../../../theme";

/**
 * Dojo (道場)
 *
 * @description
 * The belt ladder from 無級 to 初段, in the order the web's dojo reads:
 * the current rank over the ladder, the next goal with how far each of its
 * stages is (learn, practice, exam) and its requirements, then every rank
 * as one row of the road to black belt. A rank row opens the rank's own
 * screen (`dojo/ranks/[slug]`). An earned rank's row ends in the done mark
 * (`DoneMark`), as a met requirement's does; the next rank and those after
 * it keep their word ("Next", "Not yet").
 *
 * The rank is the signed-in account's highest one (`GET /me`); signed out
 * there is none, so the goal is 5kyu and a line under the ladder says an
 * account records it. The stages, and which requirements are met, come
 * from the rank's journey (`useDojoJourney`): the server's record of pages
 * read and best scores for a signed-in player, the device's own marks for
 * a signed-out one.
 *
 * 5kyu to 3kyu are earned with challenges the app has, and 2kyu with the
 * two problems of its exam, taken in the app (`dojo/exams/[rank]`). 1kyu
 * and 1dan ask for a won AI game, played in the app too: the game's result
 * report carries what the server grades, so their rows open the AI-game
 * setup.
 *
 * Between the next goal and the list of ranks, a section of one row opens
 * the learn index (`learn/index`: the guides by rank, the articles and the
 * columns), pushed on the root stack so Back returns here. It comes before
 * the ranks rather than after them because the rank rows pushed it
 * below the first screen, where a player looking for the guides did not
 * find it; above them it is seen without scrolling and is read out right
 * after the goal it serves. The index is not a tab: iOS folds
 * a tab bar of more than five tabs into "More", so the five are home, dojo,
 * play, practice and My Page, and the learn index is what the dojo's learn
 * stage reads, in rank order. The guides themselves open directly from the
 * next-step button, a rank's screen and a practice setup's related
 * articles, so a tab of its own would save only the one tap to the index.
 * The row sits in the tab rather than in the header, whose one button is
 * the tour's "?".
 *
 * @flow
 * 1. A requirement row of the next goal opens that module's setup (where
 *    the challenge starts), the rank's exam, or the AI-game setup
 * 2. A rank row opens the rank's screen
 * 3. The header's "?" opens the dojo's tour (`SCREEN_TOURS.dojo`: the
 *    ladder, the next goal, its requirements, the list of ranks), each page
 *    lighting up its part (`SCREEN_TOUR_TARGETS.dojo`) and scrolling to it
 *    when it is out of sight. The list of ranks is lit up by one row, the
 *    next rank's (1dan's once all are earned): the whole list never fits
 *    above the sheet.
 * 4. The learn row opens the learn index of guides and articles; the learn
 *    stage cell of the next goal opens it too
 */
export default function DojoTab() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const {
    highest,
    signedIn,
    rankKnown,
    nextRank: next,
    nextJourney,
  } = useDojoJourney();
  const tour = useOnboardingTour();
  const navigation = useNavigation();
  const openTour = tour.open;

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <HeaderIconButton
          icon="help-circle-outline"
          accessibilityLabel={t("common.help")}
          onPress={openTour}
          testID="header-help"
        />
      ),
    });
  }, [navigation, openTour, t]);

  return (
    <>
      <TabTourScrollView>
        <TourTarget id={DOJO_LADDER_TARGET}>
          <View style={styles.ladder}>
            <RankLadder highest={highest} />
            {/* Only once it is known: the session is still being read at
            launch, and a note that then vanishes moves the whole tab. */}
            {rankKnown && !signedIn && (
              <Text style={[styles.note, { color: colors.mutedForeground }]}>
                {t("dojo.signInNote")}{" "}
                <Text
                  accessibilityRole="link"
                  style={{ color: colors.linkPrimary }}
                  onPress={() => router.push("/sign-in")}
                >
                  {t("dojo.signInLink")}
                </Text>
              </Text>
            )}
          </View>
        </TourTarget>

        {!rankKnown ? (
          // The next goal is not known until the rank is: its placeholder
          // rather than 5kyu's card and requirements, which would be replaced.
          <RankGoalCardSkeleton />
        ) : next ? (
          <>
            <TourTarget id={DOJO_GOAL_TARGET}>
              <RankGoalCard slug={next} eyebrow={t("dojo.nextRank")}>
                {nextJourney && <RankStageProgress journey={nextJourney} />}
              </RankGoalCard>
            </TourTarget>
            {nextJourney && (
              <TourTarget id={DOJO_REQUIREMENTS_TARGET}>
                <RankRequirementList
                  journey={nextJourney}
                  title={t("dojo.requirementsTitle")}
                />
              </TourTarget>
            )}
          </>
        ) : (
          <TourTarget id={DOJO_GOAL_TARGET}>
            <RankGoalCard slug="1dan" standing="achieved">
              <View style={styles.allAchieved}>
                <Text style={[styles.note, { color: colors.foreground }]}>
                  {t("dojo.allAchieved")}
                </Text>
                <CelebrationMark size={18} />
              </View>
            </RankGoalCard>
          </TourTarget>
        )}

        <ListSection>
          <ListRow
            testID="dojo-learn"
            leading={<ListIcon ionicon="book-outline" />}
            title={t("learn.title")}
            subtitle={t("learn.description")}
            onPress={() => router.push("/learn")}
          />
        </ListSection>

        <ListSection title={t("dojo.journeyTitle")}>
          {EARNED_RANK_SLUGS.map((slug) => {
            const standing = rankStanding(slug, highest);
            const name = t(`ranks.names.${slug}`);
            const criteria = t(`ranks.criteria.${slug}`);
            // dojo.status.achieved, dojo.status.next, dojo.status.locked
            const status = t(`dojo.status.${standing}`);
            const earned = standing === "achieved";
            const row = (
              <ListRow
                key={slug}
                testID={`dojo-rank-${slug}`}
                leading={<BeltBadge slug={slug} />}
                title={name}
                subtitle={criteria}
                value={earned ? undefined : status}
                trailing={earned ? <DoneMark /> : undefined}
                accessibilityLabel={`${name}, ${criteria}, ${status}`}
                onPress={() => router.push(`/dojo/ranks/${slug}` as Href)}
              />
            );
            return slug === (next ?? "1dan") ? (
              <TourTarget key={slug} id={DOJO_JOURNEY_TARGET}>
                {row}
              </TourTarget>
            ) : (
              row
            );
          })}
        </ListSection>
      </TabTourScrollView>
      <ScreenTourSheet
        tour="dojo"
        visible={tour.visible}
        onClose={tour.close}
      />
    </>
  );
}

const styles = StyleSheet.create({
  ladder: {
    gap: spacing.sm,
  },
  note: {
    flexShrink: 1,
    fontSize: fontSize.sm,
    lineHeight: 21,
  },
  // The words, then the party popper after them.
  allAchieved: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
});
