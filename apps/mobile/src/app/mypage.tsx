import { useMemo, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAccountRecovery } from "../auth/use-account-recovery";
import { refreshAccount, useAuth } from "../auth/use-auth";
import {
  Button,
  Card,
  ListIcon,
  ListRow,
  ListSection,
  SkeletonBlock,
  SkeletonListRow,
  SkeletonListSection,
  SkeletonText,
  TabScrollView,
} from "../components";
import { AvatarPicker } from "../features/account/AvatarPicker";
import { LevelProgress } from "../features/account/LevelProgress";
import { RecordCtaCard } from "../features/account/RecordCtaCard";
import { sampleExpActivity } from "../features/activity/activity-sample";
import {
  ExpActivitySection,
  ExpActivitySectionPreview,
  ExpActivitySectionSkeleton,
} from "../features/activity/ExpActivitySection";
import { openWebPage, openWebPageInApp } from "../lib/web-pages";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../theme";

/** The made-up Exp of the sample a guest sees under the sign-up card. */
const PREVIEW_TOTAL_EXP = 2480;

/**
 * Mypage, opened from the person icon at the right of the home header and
 * pushed on the root stack (the web's `/mypage`, in the mahjong app's
 * shape). It is a hub whose rows lead on — to My Records and from there to
 * a challenge — so it is a pushed page rather than a modal, and the back
 * button retraces the way.
 *
 * @description
 * - A player with an account and a username sees the heading — username,
 *   email, then the web mypage's level bar (`LevelProgress`: the level, the
 *   Exp through it and the Exp left to the next; the dojo rank is left to
 *   the dojo tab, as the web mypage leaves it out too) — then the EXP
 *   earned over the last week (`ExpActivitySection`, the web mypage's
 *   "Activity"), and rows into
 *   My Records (the web mypage's link of that name) and their own
 *   leaderboard ranks (the web home's "Your Rankings").
 * - A guest, or a player who has not chosen a username yet, sees the page
 *   they would get, faded, with the sign-up card laid over it
 *   (`GuestPreview`).
 * - Settings and Help & About are the last two rows, for everyone. Settings
 *   used to be the gear in the home header; the header now has one entry,
 *   here, as in the mahjong app. Help & About (the tutorial replay, the contact,
 *   legal and license pages) has its own page rather than a
 *   section in settings, so settings holds only what the player sets.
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
 * lives.
 *
 * @flow
 * 1. The records row opens My Records; the ranks row the user's rank per
 *    challenge
 * 2. A guest signs up or signs in from the card; a player without a username
 *    goes on to choose one
 * 3. The settings row opens settings; the help row the tutorial replay and
 *    the app's web pages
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

  return (
    <>
      <ProfileHeading
        username={account.username ?? ""}
        email={email}
        totalExp={account.totalExp ?? 0}
        avatar={<AvatarPicker avatarUrl={account.avatarUrl} />}
        footer={
          account.username ? (
            <ListRow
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
          ) : undefined
        }
      />
      {account.banned ? (
        <SuspendedNotice />
      ) : (
        <>
          <ExpActivitySection />
          <ListSection>
            <ListRow
              leading={<ListIcon ionicon="trophy-outline" />}
              title={t("records.title")}
              onPress={() => router.push("/records")}
              testID="mypage-records"
            />
            <ListRow
              leading={<ListIcon ionicon="podium-outline" />}
              title={t("ownRanks.title")}
              onPress={() => router.push("/ranks")}
              testID="mypage-ranks"
            />
          </ListSection>
        </>
      )}
    </>
  );
}

/**
 * What a suspended account sees in place of the activity chart and the
 * records and ranks rows.
 *
 * @description
 * The server refuses a suspended account on every mobile endpoint but
 * `/me` (403 `banned`), so the chart and the two pages behind the rows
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
        onPress={() =>
          openWebPageInApp("/contact", i18n.language, colors.primary)
        }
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
 * the name, the level bar, the web profile row), the activity panel, and
 * the records and ranks rows.
 */
function MypageSkeleton() {
  const { colors } = useTheme();
  return (
    <>
      <Card style={styles.heading}>
        <View style={styles.identity}>
          <SkeletonBlock
            width={AVATAR_SIZE}
            height={AVATAR_SIZE}
            radius={borderRadius.full}
          />
          <View style={styles.names}>
            <SkeletonText width="50%" lineHeight={24} />
          </View>
        </View>
        <View>
          <SkeletonText width="40%" lineHeight={19} style={styles.levelLine} />
          <SkeletonBlock height={8} radius={borderRadius.full} />
          <SkeletonText
            width="30%"
            lineHeight={16}
            style={styles.levelRemaining}
          />
        </View>
        <View style={styles.cardFooter}>
          <View
            style={[styles.separator, { backgroundColor: colors.rowSeparator }]}
          />
          <SkeletonListRow index={2} leadingSize={LIST_ICON_SIZE} />
        </View>
      </Card>
      <ExpActivitySectionSkeleton />
      <SkeletonListSection rows={2} leadingSize={LIST_ICON_SIZE} />
    </>
  );
}

/** `AvatarPicker`'s circle and `ListIcon`'s square, in points. */
const AVATAR_SIZE = 64;
const LIST_ICON_SIZE = 32;

/**
 * The heading card: the avatar and username over the level bar.
 *
 * @description
 * `footer` is a `ListRow` laid across the card's bottom edge under a
 * separator, as the last row of a `ListSection` is: the web profile link,
 * which shows the username and avatar of this card to other players, so it
 * sits with them rather than among the rows into the player's own records.
 * The card itself takes no tap, since the avatar is already the button
 * that changes the picture.
 */
function ProfileHeading({
  username,
  email,
  totalExp,
  avatar,
  footer,
}: {
  username: string;
  email?: string;
  totalExp: number;
  avatar: ReactNode;
  footer?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Card style={styles.heading}>
      <View style={styles.identity}>
        {avatar}
        <View style={styles.names}>
          <Text
            style={[styles.username, { color: colors.foreground }]}
            numberOfLines={1}
          >
            {username}
          </Text>
          {email ? (
            <Text
              style={[styles.email, { color: colors.mutedForeground }]}
              numberOfLines={1}
            >
              {email}
            </Text>
          ) : null}
        </View>
      </View>
      <LevelProgress totalExp={totalExp} />
      {footer ? (
        <View style={styles.cardFooter}>
          <View
            style={[styles.separator, { backgroundColor: colors.rowSeparator }]}
          />
          {footer}
        </View>
      ) : null}
    </Card>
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
  heading: {
    gap: spacing.md,
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  names: {
    flex: 1,
    gap: 2,
  },
  username: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
  },
  email: {
    fontSize: fontSize.sm,
  },
  // Out to the card's edges past its `md` padding, so the separator spans
  // the card and the row's pressed fill reaches its rounded bottom corners
  // (the card's corner less its 1px border).
  cardFooter: {
    marginHorizontal: -spacing.md,
    marginBottom: -spacing.md,
    borderBottomLeftRadius: borderRadius.lg - 1,
    borderBottomRightRadius: borderRadius.lg - 1,
    overflow: "hidden",
  },
  separator: {
    height: 1,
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
  // LevelProgress's caption and remaining line spacing.
  levelLine: {
    marginBottom: 6,
  },
  levelRemaining: {
    marginTop: spacing.xs,
  },
  failed: {
    alignItems: "center",
    gap: spacing.xs,
  },
});
