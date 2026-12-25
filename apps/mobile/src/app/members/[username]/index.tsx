import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { hasUsername } from "../../../auth/membership";
import { useAuth } from "../../../auth/use-auth";
import { ListRow, ListSection, Screen } from "../../../components";
import { MemberAvatar } from "../../../components/MemberAvatar";
import { MoreButton } from "../../../components/MoreButton";
import { MemberArticlesSection } from "../../../features/articles/MemberArticlesSection";
import {
  useMemberArticles,
  type MemberArticlesState,
} from "../../../features/articles/use-member-articles";
import { BeltBadge } from "../../../features/dojo/BeltBadge";
import {
  countryFlag,
  countryName,
  fetchMemberProfile,
  type MemberProfile,
} from "../../../features/members/member-profile-api";
import { MemberFollowButton } from "../../../features/members/MemberFollowButton";
import { MemberGamesSection } from "../../../features/members/MemberGamesSection";
import { useMemberFollow } from "../../../features/members/use-member-follow";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../../../features/moderation";
import {
  useSharedGames,
  type SharedGamesSource,
  type SharedGamesState,
} from "../../../features/shared-games/use-shared-games";
import { useFetchedRecord } from "../../../lib/use-fetched-record";
import { memberName } from "../../../lib/member-name";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../../theme";

/**
 * Member Profile (プロフィール): another member's profile, pushed on the
 * root stack as `/members/<username>` from the member's name on a
 * leaderboard row, a featured problem's author line, a published game, or a
 * comment. The app's counterpart of the identity header and the games of the
 * web's `/u/[username]`.
 *
 * @description
 * It draws only what the server sends, and the server sends only what passed
 * a check when it was written: the two names, the avatar the image check
 * passed, the bio the text check passed, a flair of the allow-list, the
 * country, and the belt the dojo granted. The bio is plain text: no
 * Markdown and no link detection, so an address a member wrote cannot be
 * tapped. The timeline, the other archives and linked accounts stay on the
 * web, and the screen offers no way there: the app shows of a member only
 * what is filtered. Following and unfollowing the member are here, but the
 * lists of who follows whom and their counts stay on the web too: each list
 * would be one more place that shows other members, with its own way to
 * Report and Block to keep. Nor does the screen say that the member follows
 * the viewer.
 *
 * The Follow button is in the name card, under the name
 * (`MemberFollowButton`). The viewer's own profile has none. Nor is it drawn
 * when the server is too old to say whether the viewer follows the member: a
 * press could not know which way to go. A press shows at once and
 * goes back, with the reason, if the server refuses it (`useMemberFollow`).
 * A block cuts the follows between the two in both directions and its Undo
 * lifts only the block, so the profile Undo brings back says "Follow". This
 * component holds that state, not the profile's body, which is unmounted
 * while the member is blocked and would come back with the state first
 * fetched.
 *
 * The member's published games are in the app too, under the bio: the
 * newest three, and "See all" only when there are more, which opens
 * `/members/<username>/games`. Not the web's tabs with their counts: this
 * is one short page with too little on it to divide, and the whole list
 * here would push the rank and the bio out of sight. The rows leave out the
 * author, who would be the same on each and link to this very profile. A
 * member without games has no section, and games that could not be read take
 * only the section away, never the profile. The one answer that does is
 * "not found": the games' route gives it for the members the profile's own
 * does, so it means the member may no longer be shown, as when the viewer
 * blocked them on a game's page opened from here and came back.
 *
 * The articles the member wrote are the last section, by the same rules as
 * the games: the newest three, "See all" when there are more
 * (`/members/<username>/articles`), no section for a member without any.
 * It is the way to a member's article, which the articles list does not
 * hold. An article is reported from its own page, which its row opens.
 *
 * Report and Block are behind the "⋯" beside the member's name
 * (`PlayerActionsSheet`), about the member. A game is reported from its own
 * page, which its row opens. A block takes the profile off the screen at
 * once, in place, and the sheet's snackbar offers Undo, which brings it
 * back; the screen does not close on its own. The same `ModerationSnackbar`
 * shows the notice a game's page leaves when it closes on a block of its
 * author.
 *
 * Only a signed-in member with a username can open it (the server refuses
 * anyone else, who could neither report nor block); every member the viewer
 * may not be shown — unknown, deleted, private, suspended, or in a block
 * either way — reads the same "not available", so the screen never says a
 * member blocked the viewer. The whole body is the profile, so it waits
 * behind a centred spinner.
 */
export default function MemberProfileScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const mayMeetMembers = hasUsername(auth);
  const { state } = useFetchedRecord(
    `${username ?? ""}\n${mayMeetMembers ? "member" : "guest"}`,
    () =>
      mayMeetMembers && username
        ? fetchMemberProfile(username)
        : Promise.resolve("notFound" as const),
  );
  const profile = state !== null && typeof state !== "string" ? state : null;
  const follow = useMemberFollow(profile);
  const [blockedId, setBlockedId] = useState<string | null>(null);
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);

  const unblocked = profile && profile.userId !== blockedId ? profile : null;
  const gamesSource = useMemo<SharedGamesSource>(
    () => ({ kind: "member", username: username ?? "" }),
    [username],
  );
  const games = useSharedGames(gamesSource, unblocked !== null);
  const articles = useMemberArticles(username ?? "", unblocked !== null);
  const gone = games.state.status === "notFound";
  const shown = gone ? null : unblocked;
  const message =
    state === null
      ? null
      : state === "failed"
        ? t("memberProfile.loadFailed")
        : profile && !unblocked
          ? t("memberProfile.blocked", {
              name: memberName(profile),
            })
          : state === "notFound" || gone
            ? t("memberProfile.notFound")
            : null;

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen options={{ title: t("memberProfile.title") }} />
      {shown ? (
        <ProfileBody
          profile={shown}
          games={games.state}
          articles={articles.state}
          following={follow.following}
          onToggleFollow={follow.press}
          onActions={setActionsFor}
        />
      ) : (
        <View style={styles.center}>
          {message === null ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : (
            <Text
              style={[styles.message, { color: colors.foreground }]}
              testID="member-profile-message"
            >
              {message}
            </Text>
          )}
        </View>
      )}
      <PlayerActionsSheet
        player={actionsFor}
        onClose={() => setActionsFor(null)}
        onBlocked={(id) => {
          setBlockedId(id);
          follow.clear();
        }}
        onUnblocked={() => setBlockedId(null)}
      />
      <ModerationSnackbar />
    </Screen>
  );
}

function ProfileBody({
  profile,
  games,
  articles,
  following,
  onToggleFollow,
  onActions,
}: {
  profile: MemberProfile;
  games: SharedGamesState;
  articles: MemberArticlesState;
  /** `null` when the server did not say: no Follow button then. */
  following: boolean | null;
  onToggleFollow: () => void;
  onActions: (player: ModeratedPlayer) => void;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const name = memberName(profile);
  const flag = profile.country ? countryFlag(profile.country) : null;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View
        style={[
          styles.identity,
          { backgroundColor: colors.card, borderColor: colors.panelBorder },
        ]}
      >
        <View style={styles.identityRow}>
          <MemberAvatar
            key={profile.avatarUrl ?? ""}
            url={profile.avatarUrl}
            size={AVATAR_SIZE}
            testID="member-profile-avatar"
          />
          <View style={styles.names}>
            <Text
              accessibilityRole="header"
              style={[styles.name, { color: colors.foreground }]}
              testID="member-profile-name"
            >
              {profile.flair ? `${name} ${profile.flair}` : name}
            </Text>
            <Text style={[styles.username, { color: colors.mutedForeground }]}>
              {`@${profile.username}`}
            </Text>
          </View>
          {profile.self ? (
            <View style={styles.actionsSpace} />
          ) : (
            <MoreButton
              onPress={() => onActions({ userId: profile.userId, name })}
              accessibilityLabel={t("leaderboard.actionsFor", { name })}
              testID="member-profile-actions"
            />
          )}
        </View>
        {!profile.self && following !== null ? (
          <MemberFollowButton
            name={name}
            following={following}
            onPress={onToggleFollow}
          />
        ) : null}
      </View>

      {profile.rankSlug || flag ? (
        <ListSection style={styles.section}>
          {profile.rankSlug ? (
            <ListRow
              key="rank"
              // ranks.names.<RankSlug>: ranks.names.mukyu, ranks.names.5kyu,
              // ranks.names.4kyu, ranks.names.3kyu, ranks.names.2kyu,
              // ranks.names.1kyu, ranks.names.1dan
              title={t(`ranks.names.${profile.rankSlug}`)}
              subtitle={t("memberProfile.rank")}
              leading={<BeltBadge slug={profile.rankSlug} />}
              accessory="none"
            />
          ) : null}
          {flag && profile.country ? (
            <ListRow
              key="country"
              title={countryName(profile.country, i18n.language)}
              subtitle={t("memberProfile.country")}
              leading={
                <Text
                  style={styles.flag}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  {flag}
                </Text>
              }
              accessory="none"
            />
          ) : null}
        </ListSection>
      ) : null}

      {profile.bio ? (
        <ListSection title={t("memberProfile.bio")} style={styles.section}>
          <Text
            style={[styles.bio, { color: colors.foreground }]}
            testID="member-profile-bio"
          >
            {profile.bio}
          </Text>
        </ListSection>
      ) : null}

      {/* Always there, before the games that may arrive late: whether the
          member has posts is not asked for here, and their list says so
          when there are none. */}
      <ListSection style={styles.section}>
        <ListRow
          title={t("topics.memberPosts")}
          onPress={() =>
            router.push({
              pathname: "/members/[username]/posts",
              params: { username: profile.username },
            })
          }
          testID="member-profile-posts"
        />
      </ListSection>

      <MemberGamesSection
        username={profile.username}
        state={games}
        style={styles.section}
      />
      <MemberArticlesSection
        username={profile.username}
        state={articles}
        style={styles.section}
      />
    </ScrollView>
  );
}

const AVATAR_SIZE = 64;

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  message: {
    fontSize: fontSize.md,
    textAlign: "center",
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
  },
  identity: {
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
  },
  /**
   * Reaches into the card's right padding, so that the "⋯", whose glyph sits
   * in the middle of a wider touch target, ends `spacing.xs` from the edge
   * while the button below keeps the card's padding on both sides.
   */
  identityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginRight: spacing.xs - spacing.md,
  },
  names: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
  },
  username: {
    fontSize: fontSize.sm,
  },
  /** The room the "⋯" takes, kept on a row that has none. */
  actionsSpace: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
  },
  section: {
    marginTop: spacing.lg,
  },
  flag: {
    fontSize: 24,
  },
  bio: {
    fontSize: fontSize.md,
    lineHeight: 22,
    padding: spacing.md,
  },
});
