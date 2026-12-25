import { RefreshControl } from "react-native";

import { mayHaveUsername } from "../../../auth/membership";
import { useAuth } from "../../../auth/use-auth";
import { RecordCtaCard } from "../../../features/account/RecordCtaCard";
import { HomeAnnouncements } from "../../../features/announcements/HomeAnnouncements";
import { NextRankCard } from "../../../features/dojo/NextRankCard";
import { FeedSection } from "../../../features/feed/FeedSection";
import { useFeed } from "../../../features/feed/use-feed";
import { HOME_GOAL_TARGET } from "../../../features/help/screen-tours";
import { ScreenTourSheet } from "../../../features/help/ScreenTourSheet";
import {
  TabTourScrollView,
  TourTarget,
} from "../../../features/help/TourSpotlight";
import { useOnboardingTour } from "../../../features/onboarding/hooks/useOnboardingTour";
import { DailyPuzzleCard } from "../../../features/puzzle/DailyPuzzleCard";
import {
  TopicPostOverlays,
  useTopicPostsController,
} from "../../../features/topics/TopicPostsList";
import { usePullToRefresh } from "../../../lib/use-pull-to-refresh";

/**
 * The home tab. A member's, top to bottom: the next rank to aim for with a
 * way into the dojo (`NextRankCard`, from the account's current rank), the
 * day's puzzle (`DailyPuzzleCard`, the web dashboard's "Daily Puzzle"), then
 * the timeline of what members posted, shared and achieved (`FeedSection`).
 *
 * The next rank leads because the rank ladder is what the app is built
 * around, and because the home tour points at the top card, so nothing may
 * move above it. The puzzle comes before the timeline as the one thing that
 * is new every day, a reason to open the app also on a day when nobody
 * posted. The announcements are not on a member's home: they have a tab of
 * their own behind the bell, with what is unread.
 *
 * Anyone who is not a member with a username in good standing (signed out,
 * no username chosen yet, suspended, or a build without accounts) gets the
 * home without the timeline: the next rank, the way into an account
 * (`RecordCtaCard`), the puzzle, then the latest announcements
 * (`HomeAnnouncements`). A screen that shows other members is closed to
 * those who can neither report nor block, and the timeline leaves no second
 * offer to sign up in its place, since the card already makes it. The server
 * has the last word: when it refuses the timeline, home falls back to this
 * one, whatever the account on the device says.
 *
 * While the stored session is being read, neither is known: the timeline's
 * placeholder is drawn, rather than announcements that a member would see
 * for a moment and lose.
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
 * way in: the header has no "?" (its trailing slot holds only the
 * notification bell), and the tour is seen again by replaying the
 * introduction.
 *
 * The scroll view stays the screen's first view, which the native header and
 * the tab bar look for to inset it. The timeline's sheets and snackbars are
 * its siblings after it; among them is the notice of a block, with its Undo,
 * that a published game's page leaves here when it closes.
 */
export default function HomeTab() {
  const tour = useOnboardingTour();
  const auth = useAuth();
  const posts = useTopicPostsController();
  const mayRead = mayHaveUsername(auth) && !auth.account?.banned;
  const feed = useFeed(mayRead, posts);
  const pullToRefresh = usePullToRefresh(feed.reload);
  const isMember = mayRead && feed.state.status !== "signUp";
  const showsFeed = isMember || auth.status === "loading";
  return (
    <>
      <TabTourScrollView
        refreshControl={
          isMember ? <RefreshControl {...pullToRefresh} /> : undefined
        }
      >
        <TourTarget id={HOME_GOAL_TARGET}>
          <NextRankCard />
        </TourTarget>
        {showsFeed ? null : <RecordCtaCard placement="home" />}
        <DailyPuzzleCard />
        {showsFeed ? (
          <FeedSection feed={feed} controller={posts} />
        ) : (
          <HomeAnnouncements />
        )}
      </TabTourScrollView>
      {isMember ? (
        <TopicPostOverlays
          controller={posts}
          onChanged={() => void feed.reload()}
        />
      ) : null}
      <ScreenTourSheet
        tour="home"
        visible={tour.visible}
        onClose={tour.close}
      />
    </>
  );
}
