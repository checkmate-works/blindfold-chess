import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { isKnownProfileVisibility } from "../../../auth/account";
import { useAccountRecovery } from "../../../auth/use-account-recovery";
import { refreshAccount, useAuth } from "../../../auth/use-auth";
import {
  Button,
  Card,
  ListIcon,
  ListRow,
  ListSection,
  SkeletonListSection,
  TabScrollView,
} from "../../../components";
import { AvatarPicker } from "../../../features/account/AvatarPicker";
import {
  PROFILE_LIST_ICON_SIZE,
  ProfileHeading,
  ProfileHeadingSkeleton,
} from "../../../features/account/ProfileHeading";
import { ProfileVisibilitySheet } from "../../../features/account/ProfileVisibilitySheet";
import { RecordCtaCard } from "../../../features/account/RecordCtaCard";
import { sampleExpActivity } from "../../../features/activity/activity-sample";
import {
  ExpActivitySection,
  ExpActivitySectionPreview,
  ExpActivitySectionSkeleton,
} from "../../../features/activity/ExpActivitySection";
import {
  PublishedSection,
  PublishedSectionSkeleton,
} from "../../../features/own-problems/PublishedSection";
import { openWebPage } from "../../../lib/web-pages";
import { fontSize, fontWeight, spacing, useTheme } from "../../../theme";

/** The made-up Exp of the sample a guest sees under the sign-up card. */
const PREVIEW_TOTAL_EXP = 2480;

/**
 * Mypage, the last bottom tab (the web's `/mypage`, in the mahjong app's
 * shape). The route sits in the `(tabs)` group, which the URL leaves out,
 * so it is still `/mypage`; its stack is a `TabStack`, so its header is the
 * large left-aligned title every tab's entry screen has. It is a hub whose
 * rows lead on — to My Records and from there to a challenge, to the
 * ranks, settings and Help & About — and those pages are pushed on the
 * root stack, above the tabs, not on this tab's stack: the tab bar hides on
 * them as on every other detail, and the back button comes back here.
 *
 * What a guest sees is decided in `MypageBody`, and the tab is there for
 * everyone: it is never hidden from a guest or swapped for a sign-in
 * screen, because settings and Help & About, which a guest needs too, are
 * reached only from here.
 *
 * @description
 * - A player with an account and a username sees the heading — username,
 *   email, then the web mypage's level bar (`LevelProgress`: the level, the
 *   Exp through it and the Exp left to the next; the dojo rank is left to
 *   the dojo tab, as the web mypage leaves it out too) — then the EXP
 *   earned over the last week (`ExpActivitySection`, the web mypage's
 *   "Activity"), what they have published (`PublishedSection`), and rows into
 *   what they have liked, My Records (the web mypage's link of that name), the leaderboards
 *   with their own ranks (the web home's "Your Rankings"), and the members
 *   they have blocked.
 * - A guest, or a player who has not chosen a username yet, sees the page
 *   they would get, faded, with the sign-up card (or, for the latter, the
 *   username card) laid over it (`GuestPreview`), then the settings and
 *   Help & About rows.
 * - A build without accounts shows only the settings and Help & About rows.
 * - Settings and Help & About are the last two rows, for everyone: this tab
 *   is the one way into them, as in the mahjong app. Help & About (the
 *   tutorial replay, the contact, legal and license pages) has its own page
 *   rather than a section in settings, so settings holds only what the
 *   player sets.
 *   Sign-in and sign-up open in the account modal over this page and close
 *   back onto it.
 *
 * The heading's avatar is the one profile field the app edits besides the
 * username, the two the web's sign-up asks for (`AvatarPicker`). The player
 * sees only their own picture here; other players see it on the web, and
 * the app shows no other player (see apps/mobile/CLAUDE.md), so it needs
 * none of the reporting and blocking that showing it to others would. The
 * rest of the profile (display name, bio, links) stays on the web: the
 * heading card's last row opens the player's public profile (`/u/<username>`)
 * in the browser, where the web's profile, with its posts and followers,
 * lives. The row above it sets who may see that profile
 * (`ProfileVisibilitySheet`). While it is private the web row is hidden:
 * the page then answers only the player, and only in a browser signed in to
 * the same account, so for most players the row would open a "not found"
 * page, and a link to a "public profile" reads as if the profile were
 * public. It comes back as soon as the player makes the profile public.
 *
 * @flow
 * 1. The records row opens My Records; the ranks row the user's rank per
 *    challenge
 * 2. A guest signs up or signs in from the card; a player without a username
 *    goes on to choose one
 * 3. The settings row opens settings; the help row the tutorial replay and
 *    the app's web pages; on iOS, the support row the support page
 */
export default function MypageScreen() {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <TabScrollView contentContainerStyle={styles.content}>
      <MypageBody />
      <ListSection>
        <ListRow
          leading={<ListIcon ionicon="settings-outline" />}
          title={t("tabs.settings")}
          onPress={() => router.push("/settings")}
          testID="mypage-settings"
        />
        <ListRow
          leading={<ListIcon ionicon="help-circle-outline" />}
          title={t("about.title")}
          onPress={() => router.push("/about")}
          testID="mypage-about"
        />
      </ListSection>
    </TabScrollView>
  );
}

function MypageBody() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { status, account, accountError, email } = useAuth();
  const [visibilitySheetOpen, setVisibilitySheetOpen] = useState(false);
  // Until `/me` answers in this run, every focus asks again. The device's
  // copy stays drawn meanwhile, even after a failed request: last launch's
  // profile is closer to the truth than a placeholder or an error, and the
  // answer replaces it in place once the network is back.
  useAccountRecovery();

  // A build without accounts has nothing to show above settings.
  if (status === "unavailable") return null;
  // Placeholders of the signed-in page's shape while the session or the
  // account is being read. With the device's copy of the account
  // (`account-snapshot.ts`) a returning player rarely sees them.
  if (status === "loading") return <MypageSkeleton />;
  if (status === "signedIn" && account === undefined) {
    return accountError ? (
      <LoadFailed onRetry={() => void refreshAccount()} />
    ) : (
      <MypageSkeleton />
    );
  }
  if (status === "signedOut" || account?.username === null) {
    return <GuestPreview />;
  }
  if (!account) return null;

  // Shown only for a value this build can set, from a server that sends it,
  // and not to a suspended account, which the server refuses to change.
  const visibility =
    !account.banned && isKnownProfileVisibility(account.profileVisibility)
      ? account.profileVisibility
      : undefined;

  return (
    <>
      <ProfileHeading
        username={account.username ?? ""}
        email={email}
        totalExp={account.totalExp ?? 0}
        avatar={<AvatarPicker avatarUrl={account.avatarUrl} />}
        footer={
          account.username
            ? [
                visibility ? (
                  <ListRow
                    key="visibility"
                    leading={
                      <ListIcon
                        ionicon={
                          visibility === "private"
                            ? "lock-closed-outline"
                            : "earth-outline"
                        }
                      />
                    }
                    title={t("mypage.profileVisibility.row")}
                    // Values: mypage.profileVisibility.public,
                    // mypage.profileVisibility.private
                    value={t(`mypage.profileVisibility.${visibility}`)}
                    onPress={() => setVisibilitySheetOpen(true)}
                    testID="mypage-profile-visibility"
                  />
                ) : null,
                account.profileVisibility === "private" ? null : (
                  <ListRow
                    key="web-profile"
                    leading={<ListIcon ionicon="person-circle-outline" />}
                    title={t("mypage.webProfile")}
                    accessory="external"
                    onPress={() =>
                      openWebPage(
                        `/u/${encodeURIComponent(account.username ?? "")}`,
                        i18n.language,
                      )
                    }
                    testID="mypage-web-profile"
                  />
                ),
              ]
            : undefined
        }
      />
      {visibility ? (
        <ProfileVisibilitySheet
          visible={visibilitySheetOpen}
          visibility={visibility}
          onClose={() => setVisibilitySheetOpen(false)}
        />
      ) : null}
      {account.banned ? (
        <SuspendedNotice />
      ) : (
        <>
          <ExpActivitySection />
          <PublishedSection />
          <ListSection>
            {/* No count: a like made on the web can be on something the app
                may not show, so a total would not match the list. */}
            <ListRow
              leading={<ListIcon ionicon="heart-outline" />}
              title={t("liked.title")}
              onPress={() => router.push("/liked")}
              testID="mypage-liked"
            />
            <ListRow
              leading={<ListIcon ionicon="trophy-outline" />}
              title={t("records.title")}
              onPress={() => router.push("/records")}
              testID="mypage-records"
            />
            <ListRow
              leading={<ListIcon ionicon="podium-outline" />}
              title={t("leaderboard.title")}
              onPress={() => router.push("/ranks")}
              testID="mypage-ranks"
            />
            {/* A provisional entry: the topics have no place on the home
                tab or the tab bar yet. */}
            <ListRow
              leading={<ListIcon ionicon="chatbubbles-outline" />}
              title={t("topics.title")}
              onPress={() => router.push("/topics")}
              testID="mypage-topics"
            />
            {/* The operator's articles, which need no account; here until
                the home screen and the tabs give them a place. */}
            <ListRow
              leading={<ListIcon ionicon="newspaper-outline" />}
              title={t("articles.title")}
              onPress={() => router.push("/articles")}
              testID="mypage-articles"
            />
            {/* The member's own articles and the way to write one. The
                screen says so when writing is not open to the member. */}
            <ListRow
              leading={<ListIcon ionicon="create-outline" />}
              title={t("articles.write.listTitle")}
              onPress={() => router.push("/my-articles")}
              testID="mypage-my-articles"
            />
            {/* A stand-in entry: where the chunks open from until they
                have a place of their own in the app. */}
            <ListRow
              leading={<ListIcon ionicon="extension-puzzle-outline" />}
              title={t("chunks.title")}
              onPress={() => router.push("/chunks")}
              testID="mypage-chunks"
            />
            {/* Where a block is taken back, wherever it was made.
                Not shown to a suspended account, which the server refuses
                on every endpoint behind it. */}
            <ListRow
              leading={<ListIcon ionicon="ban-outline" />}
              title={t("moderation.blockedPlayers.title")}
              onPress={() => router.push("/blocked-players")}
              testID="mypage-blocked-players"
            />
          </ListSection>
        </>
      )}
    </>
  );
}

/**
 * What a suspended account sees in place of the activity chart, the
 * published section and the liked, records, ranks and blocked members rows.
 *
 * @description
 * The server refuses a suspended account on every mobile endpoint but
 * `/me` (403 `banned`), so the chart and the pages behind the rows
 * could only draw their "couldn't load" state with a retry that never
 * works, which reads as a fault of the app. Practice and AI games still
 * run, since they are graded on the device and open to a signed-out player
 * anyway; what the suspension takes away is recording. The notice says
 * that, and its button opens the contact page, the only way to appeal.
 */
function SuspendedNotice() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  return (
    <Card style={styles.suspended}>
      <Text
        testID="mypage-suspended"
        style={[styles.suspendedTitle, { color: colors.foreground }]}
        accessibilityRole="header"
      >
        {t("mypage.suspended.title")}
      </Text>
      <Text
        style={[styles.suspendedMessage, { color: colors.mutedForeground }]}
      >
        {t("mypage.suspended.message")}
      </Text>
      <Button
        title={t("mypage.suspended.contact")}
        variant="secondary"
        size="sm"
        onPress={() => openWebPage("/contact", i18n.language)}
        testID="mypage-suspended-contact"
      />
    </Card>
  );
}

/**
 * Mypage for a player who has no records here yet (signed out, or signed
 * in without a username): a faded sample of the signed-in page's top, the
 * heading and the activity chart in the same order, with the sign-up card
 * (`RecordCtaCard`, worded for mypage) laid over it.
 *
 * @description
 * The sample used to sit under the card, so the picture of the page put
 * the card first and the heading second, the other way round from what
 * the player got after signing up, and the card, the full home-tab one,
 * outweighed the picture it was explaining. Laid over the sample, the
 * card is the one thing to read and the page around it is the promise.
 * The records and ranks rows are left out: faded rows read as buttons
 * that do not work, and they picture nothing.
 *
 * The card's height, not the sample's, is the floor of the block: with
 * system text enlarged the card can outgrow the sample, and a card laid
 * over it absolutely would then run into the rows below. Its measured
 * height sets the block's `minHeight`; until it is measured the sample
 * alone sets it, which is taller at every ordinary text size, so nothing
 * moves when the measurement lands.
 *
 * The sample takes no taps and is hidden from screen readers, which reach
 * the card alone. The activity is `sampleExpActivity`, a made-up week on
 * this week's dates, drawn by the real chart without asking the server.
 */
function GuestPreview() {
  const { t } = useTranslation();
  const [ctaHeight, setCtaHeight] = useState(0);
  const activity = useMemo(() => sampleExpActivity(new Date()), []);

  return (
    <View style={[styles.guest, { minHeight: ctaHeight + spacing.md }]}>
      <View
        style={styles.preview}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID="mypage-preview"
      >
        <ProfileHeading
          username={t("mypage.preview.username")}
          totalExp={PREVIEW_TOTAL_EXP}
          avatar={<AvatarPicker avatarUrl={null} />}
        />
        <ExpActivitySectionPreview activity={activity} />
      </View>
      <View style={styles.ctaLayer} pointerEvents="box-none">
        <View
          onLayout={(e) => setCtaHeight(e.nativeEvent.layout.height)}
          testID="mypage-cta"
        >
          <RecordCtaCard placement="mypage" />
        </View>
      </View>
    </View>
  );
}

/**
 * The signed-in page's placeholder: the heading card (the avatar's circle,
 * the name, the level bar, the web profile row), the activity panel, the
 * published section, and the liked, records, ranks and blocked members rows.
 */
function MypageSkeleton() {
  return (
    <>
      <ProfileHeadingSkeleton />
      <ExpActivitySectionSkeleton />
      <PublishedSectionSkeleton />
      <SkeletonListSection rows={8} leadingSize={PROFILE_LIST_ICON_SIZE} />
    </>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.failed}>
      <Text style={{ color: colors.destructive }}>
        {t("mypage.loadFailed")}
      </Text>
      <Button
        title={t("mypage.retry")}
        variant="ghost"
        size="sm"
        onPress={onRetry}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
  },
  suspended: {
    gap: spacing.sm,
  },
  suspendedTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  suspendedMessage: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  guest: {
    overflow: "hidden",
  },
  // Same layout as the real page, faded so it reads as a sample.
  preview: {
    gap: spacing.lg,
    opacity: 0.4,
  },
  // Over the sample, a little in from its edges so the card reads as laid
  // on top rather than as one more panel of the page. It sits at the
  // bottom, over the activity's breakdown rows, the part that pictures
  // least: centred, it cut through the "Activity" heading and hid the
  // week's total.
  ctaLayer: {
    ...StyleSheet.absoluteFill,
    justifyContent: "flex-end",
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
  },
  failed: {
    alignItems: "center",
    gap: spacing.xs,
  },
});
