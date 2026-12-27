import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { MobileLeaderboardPlayer } from "@blindfold-chess/features/mobile-api";
import { isMedalRank } from "@blindfold-chess/icons";

import { MedalMark, SkeletonBlock, SkeletonText } from "../../components";
import { MemberAvatar } from "../../components/MemberAvatar";
import { memberName } from "../../lib/member-name";
import { fontSize, fontWeight, touchTarget, useTheme } from "../../theme";
import { MemberLink } from "../members/MemberLink";

/** What every ranking's row has: a rank, whose row it is, and who is on it. */
export type RankedRowEntry = {
  rank: number;
  self: boolean;
  player: MobileLeaderboardPlayer | null;
};

type Props = {
  entry: RankedRowEntry;
  /** The line under the name: a challenge's misses and time, the Exp's level. */
  details: string;
  /** The number at the row's end: the score, or the Exp. */
  value: string;
  /**
   * The signed-in account's own avatar, drawn on the viewer's own row
   * (`entry.self`) in place of anything the server sent: the server sends
   * that row without a player.
   */
  selfAvatarUrl?: string | null;
  /** Called just before the row opens the member's profile. */
  onOpenMember?: () => void;
};

/**
 * The name a row shows: "You" on the viewer's own row (the server sends no
 * player for it), "Anonymous player" for a member whose profile is private,
 * and otherwise the display name, or the username when there is none.
 */
export function useEntryName(): (entry: RankedRowEntry) => string {
  const { t } = useTranslation();
  return (entry) =>
    entry.self
      ? t("leaderboard.you")
      : entry.player
        ? memberName(entry.player)
        : t("leaderboard.anonymous");
}

/**
 * One row of a ranking of members, a challenge board's (`LeaderboardRow`)
 * or the Exp ranking's (`ExpLeaderboardRow`): the rank (a medal for the top
 * three, as on the web), the member's avatar, the member's name, `details`
 * under it and `value` at the end. Tapping another member's row opens their
 * profile, which is where Report and Block are.
 *
 * @description
 * The names and the avatar are the only things of another member the app
 * draws (here and on a featured problem's author line, `useProblemByline`),
 * because each passes a check when it is written: the username and
 * display name their word checks, the avatar the server's image check at
 * upload. The server sends `player.avatarUrl` only for an avatar that
 * passed; an unchecked or flagged one, or one from an older server that
 * sends no such field, arrives as null or absent, and the row draws the
 * neutral person icon instead (`MemberAvatar`), as it does for an anonymous
 * row (a private profile, sent without a player) and for an image that fails
 * to load. Rows of members either side has blocked never arrive at all.
 *
 * The viewer's own row draws `selfAvatarUrl`, the account's avatar as the
 * app already holds it, and never the server's: the server sends that row
 * with `player: null`, and a member's own picture is their own content,
 * shown to them whether or not it passed the check, as mypage does.
 *
 * The avatar is decoration: the row's accessibility label stays the rank,
 * name, value and details, since the name already says who the row is.
 *
 * Tapping another member's row opens their profile (`MemberLink`), and
 * Report and Block are there rather than in a button on the row: the row
 * shows nothing of the member but their name and avatar, so a report made
 * from it would be about the member, which is exactly what the profile's
 * report is about. App Store Guideline 1.2 asks for a way to report and to
 * block, not for one on every row, and the note under each ranking
 * (`leaderboard.note`) says where it is. The viewer's own row and an
 * anonymous one (a private profile, sent without a player) open nothing.
 *
 * The rank, name and numbers are read as one element by a screen reader. The
 * viewer's own row is tinted with the soft blue the app already uses for its
 * accent tiles, as the web tints the signed-in member's row, not with
 * `primary`, which means the main action.
 *
 * Every row is at least a touch target plus padding tall, whether or not it
 * can be tapped, and `RankedPlayerRowSkeleton` takes the same room, so rows
 * arriving do not move the list.
 */
export function RankedPlayerRow({
  entry,
  details,
  value,
  selfAvatarUrl,
  onOpenMember,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const nameOf = useEntryName();
  const name = nameOf(entry);
  const rank = t("ownRanks.rank", { rank: entry.rank });
  const player = entry.player;
  const avatarUrl = entry.self ? selfAvatarUrl : player?.avatarUrl;

  return (
    <View
      style={[
        styles.row,
        entry.self && { backgroundColor: colors.accentBlueSoft },
      ]}
      testID={entry.self ? "leaderboard-row-self" : undefined}
    >
      <MemberLink
        username={entry.self ? null : (player?.username ?? null)}
        name={name}
        onOpen={onOpenMember}
        style={styles.info}
        accessibilityLabel={[rank, name, value, details].join(", ")}
        testID={player ? `leaderboard-open-${player.userId}` : undefined}
      >
        {isMedalRank(entry.rank) ? (
          // The podium draws a medal as the web does; the row's label
          // still reads the rank.
          <View style={styles.rankSlot} testID="leaderboard-medal">
            <MedalMark rank={entry.rank} size={MEDAL_SIZE} />
          </View>
        ) : (
          <Text
            style={[styles.rank, { color: colors.mutedForeground }]}
            maxFontSizeMultiplier={1.5}
          >
            {rank}
          </Text>
        )}
        {/* Keyed by the URL so that a new picture gets another try after an
            earlier one failed to load. */}
        <MemberAvatar
          key={avatarUrl ?? ""}
          url={avatarUrl}
          size={AVATAR_SIZE}
          testID="leaderboard-avatar"
        />
        <View style={styles.texts}>
          <Text
            style={[
              styles.name,
              entry.self && styles.nameSelf,
              { color: colors.foreground },
            ]}
          >
            {name}
          </Text>
          <Text style={[styles.details, { color: colors.mutedForeground }]}>
            {details}
          </Text>
        </View>
        <Text style={[styles.value, { color: colors.foreground }]}>
          {value}
        </Text>
      </MemberLink>
    </View>
  );
}

/** A placeholder of `RankedPlayerRow`'s shape and height. */
export function RankedPlayerRowSkeleton({ index = 0 }: { index?: number }) {
  return (
    <View style={styles.row}>
      <View style={styles.info}>
        <View style={styles.rankSlot}>
          <SkeletonBlock width={24} height={12} />
        </View>
        <SkeletonBlock
          width={AVATAR_SIZE}
          height={AVATAR_SIZE}
          radius={AVATAR_SIZE / 2}
        />
        <View style={styles.texts}>
          <SkeletonText
            width={index % 2 === 0 ? "60%" : "45%"}
            lineHeight={NAME_LINE}
          />
          <SkeletonText width="35%" lineHeight={DETAILS_LINE} />
        </View>
        <SkeletonBlock width={28} height={12} />
      </View>
    </View>
  );
}

/** The name's and the details' line heights, which the skeleton copies. */
const NAME_LINE = 20;
const DETAILS_LINE = 18;
/**
 * The avatar's side: smaller than a touch target, so it is the target and
 * not the picture that sets the row's height.
 */
const AVATAR_SIZE = 32;
/** The podium's medal, in the rank's slot. */
const MEDAL_SIZE = 24;
/** Wide enough for "#999" beside the names, so they line up. */
const RANK_WIDTH = 40;
const ROW_PADDING = 8;

const styles = StyleSheet.create({
  // `ListRow`'s side padding.
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: ROW_PADDING,
    minHeight: touchTarget.actionSize + ROW_PADDING * 2,
  },
  // The part that is tapped. The two lines of text are 40pt tall, short of a
  // touch target, so it takes the target's height itself.
  info: {
    flex: 1,
    minHeight: touchTarget.actionSize,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rank: {
    minWidth: RANK_WIDTH,
    fontSize: 15,
    fontWeight: fontWeight.semibold,
    fontVariant: ["tabular-nums"],
  },
  rankSlot: {
    width: RANK_WIDTH,
  },
  texts: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 15,
    lineHeight: NAME_LINE,
    fontWeight: fontWeight.medium,
  },
  nameSelf: {
    fontWeight: fontWeight.bold,
  },
  details: {
    fontSize: 13,
    lineHeight: DETAILS_LINE,
  },
  value: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    fontVariant: ["tabular-nums"],
  },
});
