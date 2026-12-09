import { RecordCtaCard } from "../../../features/account/RecordCtaCard";
import { HomeAnnouncements } from "../../../features/announcements/HomeAnnouncements";
import { NextRankCard } from "../../../features/dojo/NextRankCard";
import { HOME_GOAL_TARGET } from "../../../features/help/screen-tours";
import { ScreenTourSheet } from "../../../features/help/ScreenTourSheet";
import {
  TabTourScrollView,
  TourTarget,
} from "../../../features/help/TourSpotlight";
import { useOnboardingTour } from "../../../features/onboarding/hooks/useOnboardingTour";
import { DailyPuzzleCard } from "../../../features/puzzle/DailyPuzzleCard";

/**
 * The home tab, top to bottom: the next rank to aim for with a way into the
 * dojo (`NextRankCard`, from the account's current rank), the way into an
 * account for a player without a finished one (`RecordCtaCard`), the day's
 * puzzle (`DailyPuzzleCard`, the web dashboard's "Daily Puzzle"), then the
 * latest announcements (`HomeAnnouncements`).
 *
 * The order puts the one thing to do now first: the rank ladder is what the
 * app is built around, so the next rank leads. The account card comes
 * straight after it, since an account is what keeps that progress. The
 * daily puzzle follows as a standalone extra for the day rather than a step
 * towards the rank. Announcements come last: they are there to be noticed,
 * not acted on, and both they and the puzzle disappear when there is none.
 *
 * The player's username, rank, level and EXP are not repeated here: the
 * mypage tab already heads with them.
 * `NextRankCard`'s contents belong to the dojo feature; this screen only
 * decides where it sits.
 *
 * Home lists no practices and no AI game: the next-rank card already points
 * at the next practice, and the play tab sits in the middle of the tab bar,
 * with a badge counting the games left in progress. Replaying the
 * introduction lives in Help & About, a row of the mypage tab.
 *
 * The introduction, read to its last slide, lands here with the home
 * tour up (`useOnboardingTour`, `SCREEN_TOURS.home`): what the top card is,
 * what the tabs hold, where mypage is. Only the top card is lit up while its
 * page is open (`SCREEN_TOUR_TARGETS.home`); the tab bar, where the tabs and
 * the mypage tab are, is not, being under the sheet. That is the tour's only
 * way in: the header has no "?" (its right side is left empty, as the play
 * and practice tabs' are), and the tour is seen again by replaying the
 * introduction.
 */
export default function HomeTab() {
  const tour = useOnboardingTour();
  return (
    <>
      <TabTourScrollView>
        <TourTarget id={HOME_GOAL_TARGET}>
          <NextRankCard />
        </TourTarget>
        <RecordCtaCard placement="home" />
        <DailyPuzzleCard />
        <HomeAnnouncements />
      </TabTourScrollView>
      <ScreenTourSheet
        tour="home"
        visible={tour.visible}
        onClose={tour.close}
      />
    </>
  );
}
