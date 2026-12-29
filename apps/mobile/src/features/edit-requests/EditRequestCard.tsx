import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { MobileLeaderboardPlayer } from "@blindfold-chess/features/mobile-api";

import { viewerAvatarUrl } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import { Button } from "../../components";
import { MemberAvatar } from "../../components/MemberAvatar";
import { MoreButton } from "../../components/MoreButton";
import { formatLocalDate } from "../../lib/format-local-date";
import { memberName } from "../../lib/member-name";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { InReviewBadge } from "../chunks/ChunkRow";
import { MemberLink } from "../members/MemberLink";
import type { ModeratedPlayer } from "../moderation";

/** What accepting, rejecting and withdrawing are called by the server. */
export type EditRequestAction = "accept" | "reject" | "withdraw";

/** What every kind of edit request has, whatever it proposes. */
export type EditRequestSummary = {
  readonly id: string;
  /** ISO 8601. */
  readonly createdAt: string;
  /** `null` for the viewer's own request. */
  readonly proposer: MobileLeaderboardPlayer | null;
  readonly self: boolean;
  /** False only on the viewer's own request the text check has not passed. */
  readonly checked: boolean;
};

const AVATAR_SIZE = 32;

/**
 * One edit request as a card: who proposes it and when, what they propose
 * (`children`, the part that differs between a chunk's request and a
 * problem's), and what the viewer can do with it. Shared by the two lists so
 * that a request reads, and is answered, the same way wherever it is.
 *
 * The rules of a place that shows another member are in the card, so a list
 * cannot leave one out. The proposer is drawn as a leaderboard row draws a
 * player and opens their profile. Another member's request has "⋯" for Report
 * and Block: the report names the request (`reportTargetType`), so the
 * moderators get its text and can remove that one, and Block is on the
 * proposer. The viewer's own request has no "⋯", and says "In review" until
 * the text check has passed it.
 *
 * The author of what the request is for accepts or rejects; the proposer
 * withdraws. Accept is the filled button because it is what the request asks
 * for; the list asks before any of the three, since none can be taken back.
 */
export function EditRequestCard({
  request,
  owner,
  busy,
  disabled,
  reportTargetType,
  onResolve,
  onActions,
  testID,
  children,
}: {
  request: EditRequestSummary;
  /** The viewer wrote what the request is for. */
  owner: boolean;
  /** This request is being answered. */
  busy: boolean;
  /** Some request of the list is being answered. */
  disabled: boolean;
  reportTargetType: "chunk_edit_request" | "position_edit_request";
  onResolve: (action: EditRequestAction) => void;
  /** "⋯" was pressed: open the sheet with Report and Block. */
  onActions: (player: ModeratedPlayer) => void;
  /** The prefix of the card's test ids, the request's id included. */
  testID: string;
  children: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const proposer = request.proposer;
  const name = proposer ? memberName(proposer) : t("leaderboard.you");
  const avatarUrl = proposer ? proposer.avatarUrl : viewerAvatarUrl(auth);
  const date = formatLocalDate(request.createdAt, i18n.language);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.panelBorder },
      ]}
      testID={testID}
    >
      <View style={styles.proposerLine}>
        <MemberLink
          username={proposer ? proposer.username : null}
          name={name}
          accessibilityLabel={`${name}, ${date}`}
          style={styles.proposer}
        >
          <MemberAvatar
            key={avatarUrl ?? ""}
            url={avatarUrl}
            size={AVATAR_SIZE}
          />
          <View style={styles.proposerText}>
            <Text
              style={[styles.name, { color: colors.foreground }]}
              numberOfLines={2}
            >
              {name}
            </Text>
            <Text style={[styles.date, { color: colors.mutedForeground }]}>
              {date}
            </Text>
          </View>
        </MemberLink>
        {request.self && !request.checked ? (
          <InReviewBadge testID={`${testID}-in-review`} />
        ) : null}
        {proposer ? (
          <MoreButton
            onPress={() =>
              onActions({
                userId: proposer.userId,
                name,
                reportTarget: {
                  targetType: reportTargetType,
                  targetId: request.id,
                },
              })
            }
            accessibilityLabel={t("leaderboard.actionsFor", { name })}
            testID={`${testID}-actions`}
          />
        ) : null}
      </View>
      {children}
      {owner && !request.self ? (
        <View style={styles.actions}>
          <Button
            title={t("chunks.editRequests.accept")}
            onPress={() => onResolve("accept")}
            loading={busy}
            disabled={disabled && !busy}
            style={styles.action}
            testID={`${testID}-accept`}
          />
          <Button
            title={t("chunks.editRequests.reject")}
            variant="outline"
            onPress={() => onResolve("reject")}
            disabled={disabled}
            style={styles.action}
            testID={`${testID}-reject`}
          />
        </View>
      ) : request.self ? (
        <Button
          title={t("chunks.editRequests.withdraw")}
          variant="outline"
          fullWidth
          onPress={() => onResolve("withdraw")}
          loading={busy}
          disabled={disabled && !busy}
          testID={`${testID}-withdraw`}
        />
      ) : null}
    </View>
  );
}

/**
 * One labelled part of what a request proposes. Text a member wrote goes in
 * `text` and is drawn plain on purpose: no Markdown, no link detection.
 * `children` is for a part that is not prose (a list of tags). Draws nothing
 * for a part the request does not have.
 */
export function EditRequestPart({
  label,
  text,
  testID,
  children,
}: {
  label: string;
  text?: string | null;
  testID?: string;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  if ((text === null || text === undefined) && !children) return null;
  return (
    <View style={styles.part}>
      <Text style={[styles.partLabel, { color: colors.mutedForeground }]}>
        {label}
      </Text>
      {text === null || text === undefined ? (
        children
      ) : (
        <Text
          style={[styles.partText, { color: colors.foreground }]}
          testID={testID}
        >
          {text}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  proposerLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
  },
  proposer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
    borderRadius: borderRadius.md,
  },
  proposerText: {
    flexShrink: 1,
  },
  name: {
    fontSize: fontSize.md,
    lineHeight: 20,
    fontWeight: fontWeight.medium,
  },
  date: {
    fontSize: fontSize.sm,
    lineHeight: 18,
  },
  part: {
    gap: 2,
  },
  partLabel: {
    fontSize: fontSize.sm,
    lineHeight: 18,
    fontWeight: fontWeight.medium,
  },
  partText: {
    fontSize: fontSize.md,
    lineHeight: 22,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  action: {
    flex: 1,
  },
});
