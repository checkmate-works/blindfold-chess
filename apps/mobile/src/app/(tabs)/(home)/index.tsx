import { RefreshControl, StyleSheet } from "react-native";

import { mayHaveUsername } from "../../../auth/membership";
import { useAuth } from "../../../auth/use-auth";
import { TabScrollView } from "../../../components/TabScrollView";
import { RecordCtaCard } from "../../../features/account/RecordCtaCard";
import { HomeAnnouncements } from "../../../features/announcements/HomeAnnouncements";
import { FeedSection } from "../../../features/feed/FeedSection";
import { useFeed } from "../../../features/feed/use-feed";
import { VsAiCard } from "../../../features/game-history/VsAiCard";
import { ScreenTourSheet } from "../../../features/help/ScreenTourSheet";
import { useOnboardingTour } from "../../../features/onboarding/hooks/useOnboardingTour";
import { ModerationSnackbar } from "../../../features/moderation";
import { usePullToRefresh } from "../../../lib/use-pull-to-refresh";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";

/**
 * The home tab. At its top, for everyone, is the way back into the AI game
 * left last (`VsAiCard`), as on the web's home. Under it a member has the
 * timeline of what members posted, shared and achieved (`FeedSection`), from
 * edge to edge. The announcements are not on it: they have a tab of their own
 * behind the bell, with what is unread.
 *
 * Anyone who is not a member with a username in good standing (signed out,
 * no username chosen yet, suspended, or a build without accounts) gets the
 * home without the timeline: the way into an account (`RecordCtaCard`), then
 * the latest announcements (`HomeAnnouncements`). A screen that shows other
 * members is closed to those who can neither report nor block, and the
 * timeline leaves no second offer to sign up in its place, since the card
 * already makes it. The server has the last word: when it refuses the
 * timeline, home falls back to this one, whatever the account on the device
 * says.
 *
 * While the stored session is being read, neither is known: the timeline's
 * placeholder is drawn, rather than announcements that a member would see
 * for a moment and lose.
 *
 * The next rank to aim for is in the dojo tab and the day's puzzle at the
 * top of the puzzles (`app/practice/puzzle/index.tsx`). Both had a card over
 * the timeline, which pushed it below the first screen of a phone, so the AI
 * game's stays the only one, and low. The player's username, rank, level and
 * EXP head the mypage tab. Replaying the introduction lives in Help & About,
 * a row of the mypage tab.
 *
 * The introduction, read to its last slide, lands here with the home
 * tour up (`useOnboardingTour`, `SCREEN_TOURS.home`): what the tabs hold and
 * where mypage is. No part of this screen is lit up for it, since the tab
 * bar is the OS's own. That is the tour's only way in: the header has no "?"
 * (its trailing slot holds only the notification bell), and the tour is seen
 * again by replaying the introduction.
 *
 * The scroll view stays the screen's first view, which the native header and
 * the tab bar look for to inset it. The snackbars are its siblings after it.
 * They say what was done on a page the timeline opened, once that page has
 * closed: a block, with its Undo, or the viewer's own post deleted. The
 * screen notice is drawn for everyone, since a game resumed from here closes
 * back onto home and says that it was saved.
 */
export default function HomeTab() {
  const tour = useOnboardingTour();
  const auth = useAuth();
  const mayRead = mayHaveUsername(auth) && !auth.account?.banned;
  const feed = useFeed(mayRead);
  const pullToRefresh = usePullToRefresh(feed.reload);
  const isMember = mayRead && feed.state.status !== "signUp";
  const showsFeed = isMember || auth.status === "loading";
  return (
    <>
      <TabScrollView
        refreshControl={
          isMember ? <RefreshControl {...pullToRefresh} /> : undefined
        }
        contentContainerStyle={showsFeed ? styles.timeline : undefined}
      >
        <VsAiCard edgeToEdge={showsFeed} />
        {showsFeed ? (
          <FeedSection feed={feed} />
        ) : (
          <>
            <RecordCtaCard placement="home" />
            <HomeAnnouncements />
          </>
        )}
      </TabScrollView>
      <ScreenNoticeSnackbar />
      {isMember ? <ModerationSnackbar /> : null}
      <ScreenTourSheet
        tour="home"
        visible={tour.visible}
        onClose={tour.close}
      />
    </>
  );
}

const styles = StyleSheet.create({
  timeline: {
    paddingHorizontal: 0,
    paddingTop: 0,
    gap: 0,
  },
});
