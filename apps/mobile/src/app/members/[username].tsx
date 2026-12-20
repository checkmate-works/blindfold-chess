import { useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { ListRow, ListSection, Screen } from "../../components";
import { MemberAvatar } from "../../components/MemberAvatar";
import { BeltBadge } from "../../features/dojo/BeltBadge";
import {
  countryFlag,
  countryName,
  fetchMemberProfile,
  type MemberProfile,
} from "../../features/members/member-profile-api";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../../features/moderation";
import { useFetchedRecord } from "../../lib/use-fetched-record";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";

/**
 * Member Profile (プロフィール): another member's profile, pushed on the
 * root stack as `/members/<username>` from the member's name on a
 * leaderboard row, a featured problem's author line, or a comment under an
 * announcement. The app's counterpart of the identity header of the web's
 * `/u/[username]`.
 *
 * @description
 * It draws only what the server sends, and the server sends only what passed
 * a check when it was written: the two names, the avatar the image check
 * passed, the bio the text check passed, a flair of the allow-list, the
 * country, and the belt the dojo granted. The bio is plain text: no
 * Markdown and no link detection, so an address a member wrote cannot be
 * tapped. The timeline, the archives, followers and linked accounts stay
 * on the web, and the screen offers no way there: the app shows of a member
 * only what is filtered.
 *
 * Report and Block are behind the "⋯" beside the member's name
 * (`PlayerActionsSheet`), as on a leaderboard row. A block takes the
 * profile off the screen at once, in place, and the sheet's snackbar offers
 * Undo, which brings it back; the screen does not close on its own.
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
  const mayMeetMembers =
    auth.status === "signedIn" && typeof auth.account?.username === "string";
  const { state } = useFetchedRecord(
    `${username ?? ""}\n${mayMeetMembers ? "member" : "guest"}`,
    () =>
      mayMeetMembers && username
        ? fetchMemberProfile(username)
        : Promise.resolve("notFound" as const),
  );
  const [blockedId, setBlockedId] = useState<string | null>(null);
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);

  const profile = state !== null && typeof state !== "string" ? state : null;
  const shown = profile && profile.userId !== blockedId ? profile : null;
  const message =
    state === null
      ? null
      : state === "failed"
        ? t("memberProfile.loadFailed")
        : profile && !shown
          ? t("memberProfile.blocked", {
              name: profile.displayName || profile.username,
            })
          : state === "notFound"
            ? t("memberProfile.notFound")
            : null;

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen options={{ title: t("memberProfile.title") }} />
      {shown ? (
        <ProfileBody profile={shown} onActions={setActionsFor} />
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
        onBlocked={setBlockedId}
        onUnblocked={() => setBlockedId(null)}
      />
      <ModerationSnackbar />
    </Screen>
  );
}

function ProfileBody({
  profile,
  onActions,
}: {
  profile: MemberProfile;
  onActions: (player: ModeratedPlayer) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const name = profile.displayName || profile.username;
  const flag = profile.country ? countryFlag(profile.country) : null;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View
        style={[
          styles.identity,
          { backgroundColor: colors.card, borderColor: colors.panelBorder },
        ]}
      >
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
          <View style={styles.actions} />
        ) : (
          <Pressable
            onPress={() => onActions({ userId: profile.userId, name })}
            accessibilityRole="button"
            accessibilityLabel={t("leaderboard.actionsFor", { name })}
            testID="member-profile-actions"
            style={({ pressed }) => [
              styles.actions,
              { backgroundColor: pressed ? colors.muted : "transparent" },
            ]}
          >
            <Ionicons
              name="ellipsis-horizontal"
              size={20}
              color={colors.mutedForeground}
            />
          </Pressable>
        )}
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
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    paddingRight: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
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
  actions: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    borderRadius: borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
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
