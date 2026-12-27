import { useCallback, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import type { MobileChunkEditRequestAction } from "@blindfold-chess/features/mobile-api";

import { mayHaveUsername, viewerAvatarUrl } from "../../../auth/membership";
import { useAuth } from "../../../auth/use-auth";
import {
  Button,
  ListRow,
  ListSection,
  Screen,
  SkeletonListSection,
} from "../../../components";
import { MemberAvatar } from "../../../components/MemberAvatar";
import { MoreButton } from "../../../components/MoreButton";
import { InReviewBadge } from "../../../features/chunks/ChunkRow";
import {
  chunkErrorKey,
  fetchChunkEditRequests,
  resolveChunkEditRequest,
  type ChunkEditRequest,
  type ChunkEditRequests,
} from "../../../features/chunks/chunks-api";
import { ChunksSignUpOffer } from "../../../features/chunks/ChunksPanels";
import { MemberLink } from "../../../features/members/MemberLink";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../../../features/moderation";
import { memberName } from "../../../lib/member-name";
import { formatLocalDate } from "../../../lib/format-local-date";
import type { LoadResult } from "../../../lib/use-fetched-record";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../../theme";

/**
 * Edit Requests (修正提案): the pending suggestions on one chunk — the
 * web's list on the chunk's page. Pushed on the root stack from the chunk's
 * page. The chunk's author sees the requests other members sent and accepts
 * or rejects each; any other member sees only the one they sent, and can
 * withdraw it.
 *
 * @description
 * A request is text another member wrote, so the author is sent one only
 * once the text check has passed it, by a proposer the app can name, never
 * across a block, and never one the author has an open report on, itself or
 * its proposer.
 * The proposer's own request comes back at once, marked "In review" until
 * the check has passed it.
 *
 * Each request of another member has "⋯" for Report and Block. The report
 * names the request, so the moderators get its text and can remove it; Block
 * is on the proposer. A request reported or whose proposer is blocked goes
 * from the list at once, and a report leaves the proposer's others.
 *
 * Accepting writes the proposed text into the chunk, which the next reader
 * sees, so it asks first; so does rejecting, since neither can be taken
 * back. Withdrawing one's own asks too, for the same reason. The proposed
 * text is drawn as plain text: no Markdown, no link detection.
 */
export default function ChunkEditRequestsScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const isMember = mayHaveUsername(auth);
  const [answer, setAnswer] = useState<LoadResult<ChunkEditRequests> | null>(
    null,
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);
  // The members blocked and the requests reported on this screen go at once;
  // the server leaves them out of every later reading.
  const [hiddenUserIds, setHiddenUserIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [reportedIds, setReportedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const active = useRef(true);

  const load = useCallback(async () => {
    if (!slug) return;
    const result = await fetchChunkEditRequests(slug);
    if (!active.current) return;
    // A failed refresh keeps the requests already shown.
    setAnswer((prev) =>
      result === "failed" && prev !== null && typeof prev === "object"
        ? prev
        : result,
    );
  }, [slug]);

  useFocusEffect(
    useCallback(() => {
      active.current = true;
      if (isMember) void load();
      return () => {
        active.current = false;
      };
    }, [isMember, load]),
  );

  const hide = (userId: string) =>
    setHiddenUserIds((ids) => new Set(ids).add(userId));
  const unhide = (userId: string) =>
    setHiddenUserIds((ids) => {
      const next = new Set(ids);
      next.delete(userId);
      return next;
    });

  const resolve = (
    request: ChunkEditRequest,
    action: MobileChunkEditRequestAction,
  ) => {
    if (busyId !== null || !slug) return;
    // chunks.editRequests.confirm.{accept,reject,withdraw}.{title,message,confirm}
    const words = `chunks.editRequests.confirm.${action}` as const;
    Alert.alert(t(`${words}.title`), t(`${words}.message`), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t(`${words}.confirm`),
        style: action === "accept" ? "default" : "destructive",
        onPress: () => {
          setBusyId(request.id);
          void resolveChunkEditRequest(slug, request.id, action).then(
            (result) => {
              if (!active.current) return;
              setBusyId(null);
              if ("error" in result) {
                // chunks.errors.{titleRequired,titleTooLong,slugRequired,
                // slugTooLong,slugInvalid,slugTaken,descriptionTooLong,
                // descriptionRequired,cannotEditPublished,nothingProposed,
                // commentTooLong,alreadyHasPending,alreadyResolved,
                // chunkNotDraft,ownerCannotPropose,blocked,
                // termsAcceptanceRequired,rateLimited,notFound,signedOut,
                // offline,generic}
                Alert.alert(t(chunkErrorKey(result.error)));
              }
              void load();
            },
          );
        },
      },
    ]);
  };

  let body;
  if (auth.status === "loading") {
    body = null;
  } else if (!isMember) {
    body = <ChunksSignUpOffer />;
  } else if (answer === null) {
    body = <SkeletonListSection rows={2} subtitle />;
  } else if (typeof answer === "string") {
    body = (
      <ListSection>
        <ListRow
          title={
            answer === "notFound"
              ? t("chunks.detail.notFound")
              : t("chunks.detail.loadFailed")
          }
          subtitle={answer === "failed" ? t("chunks.tapToRetry") : undefined}
          accessory="none"
          onPress={answer === "failed" ? () => void load() : undefined}
          testID={`chunk-edit-requests-${answer}`}
        />
      </ListSection>
    );
  } else {
    const requests = answer.requests.filter(
      (r) =>
        !reportedIds.has(r.id) &&
        (r.proposer === null || !hiddenUserIds.has(r.proposer.userId)),
    );
    body = (
      <>
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          {answer.owner
            ? t("chunks.editRequests.ownerNote")
            : t("chunks.editRequests.proposerNote")}
        </Text>
        {requests.length === 0 ? (
          <ListSection>
            <ListRow
              title={t("chunks.editRequests.empty")}
              testID="chunk-edit-requests-empty"
            />
          </ListSection>
        ) : (
          requests.map((request) => (
            <EditRequestCard
              key={request.id}
              request={request}
              owner={answer.owner}
              busy={busyId === request.id}
              disabled={busyId !== null}
              onResolve={(action) => resolve(request, action)}
              onActions={setActionsFor}
            />
          ))
        )}
      </>
    );
  }

  return (
    <Screen edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>{body}</ScrollView>
      <PlayerActionsSheet
        player={actionsFor}
        onClose={() => setActionsFor(null)}
        onBlocked={hide}
        onUnblocked={unhide}
        onReported={(id) => setReportedIds((ids) => new Set(ids).add(id))}
      />
      <ModerationSnackbar />
    </Screen>
  );
}

const AVATAR_SIZE = 32;

/**
 * One request: who proposes it and when, what they propose for the title
 * and the description, their reason, and what the viewer can do with it.
 */
function EditRequestCard({
  request,
  owner,
  busy,
  disabled,
  onResolve,
  onActions,
}: {
  request: ChunkEditRequest;
  owner: boolean;
  busy: boolean;
  disabled: boolean;
  onResolve: (action: MobileChunkEditRequestAction) => void;
  onActions: (player: ModeratedPlayer) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const proposer = request.proposer;
  const name = proposer ? memberName(proposer) : t("leaderboard.you");
  const avatarUrl = proposer ? proposer.avatarUrl : viewerAvatarUrl(auth);
  const date = formatLocalDate(request.createdAt, i18n.language);
  const part = (label: string, text: string | null, testID: string) =>
    text === null ? null : (
      <View style={styles.part}>
        <Text style={[styles.partLabel, { color: colors.mutedForeground }]}>
          {label}
        </Text>
        {/* Plain text on purpose: no Markdown, no link detection. */}
        <Text
          style={[styles.partText, { color: colors.foreground }]}
          testID={testID}
        >
          {text}
        </Text>
      </View>
    );

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.panelBorder },
      ]}
      testID={`chunk-edit-request-${request.id}`}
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
          <InReviewBadge
            testID={`chunk-edit-request-${request.id}-in-review`}
          />
        ) : null}
        {proposer ? (
          <MoreButton
            onPress={() =>
              onActions({
                userId: proposer.userId,
                name,
                reportTarget: {
                  targetType: "chunk_edit_request",
                  targetId: request.id,
                },
              })
            }
            accessibilityLabel={t("leaderboard.actionsFor", { name })}
            testID={`chunk-edit-request-${request.id}-actions`}
          />
        ) : null}
      </View>
      {part(
        t("chunks.editRequests.proposedTitle"),
        request.proposedTitle,
        `chunk-edit-request-${request.id}-title`,
      )}
      {part(
        t("chunks.editRequests.proposedDescription"),
        request.proposedDescription,
        `chunk-edit-request-${request.id}-description`,
      )}
      {part(
        t("chunks.editRequests.reason"),
        request.comment,
        `chunk-edit-request-${request.id}-comment`,
      )}
      {owner && !request.self ? (
        <View style={styles.actions}>
          <Button
            title={t("chunks.editRequests.accept")}
            onPress={() => onResolve("accept")}
            loading={busy}
            disabled={disabled && !busy}
            style={styles.action}
            testID={`chunk-edit-request-${request.id}-accept`}
          />
          <Button
            title={t("chunks.editRequests.reject")}
            variant="outline"
            onPress={() => onResolve("reject")}
            disabled={disabled}
            style={styles.action}
            testID={`chunk-edit-request-${request.id}-reject`}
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
          testID={`chunk-edit-request-${request.id}-withdraw`}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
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
