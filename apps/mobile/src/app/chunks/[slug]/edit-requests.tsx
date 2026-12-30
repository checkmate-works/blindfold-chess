import { useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import type { MobileChunkEditRequestAction } from "@blindfold-chess/features/mobile-api";

import { mayHaveUsername } from "../../../auth/membership";
import { useAuth } from "../../../auth/use-auth";
import {
  ListRow,
  ListSection,
  Screen,
  SkeletonListSection,
} from "../../../components";
import {
  chunkErrorKey,
  fetchChunkEditRequests,
  resolveChunkEditRequest,
  type ChunkEditRequest,
  type ChunkEditRequests,
} from "../../../features/chunks/chunks-api";
import { ChunksSignUpOffer } from "../../../features/chunks/ChunksPanels";
import {
  EditRequestCard,
  EditRequestPart,
} from "../../../features/edit-requests/EditRequestCard";
import { useResolveEditRequest } from "../../../features/edit-requests/use-resolve-edit-request";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../../../features/moderation";
import { useHiddenByMe } from "../../../features/moderation/use-hidden-by-me";
import { isHiddenHere } from "../../../features/topic-comments/comment-thread";
import { useFocusedRead } from "../../../lib/use-focused-read";
import { fontSize, spacing, useTheme } from "../../../theme";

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
  const { result: answer, reload } = useFocusedRead<ChunkEditRequests>(
    isMember && slug ? slug : null,
    () => fetchChunkEditRequests(slug),
  );
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);
  const { hidden, onBlocked, onUnblocked, onReported } = useHiddenByMe();
  const { busyId, resolve } = useResolveEditRequest({
    send: (requestId, action) =>
      resolveChunkEditRequest(slug ?? "", requestId, action),
    // chunks.editRequests.confirm.{accept,reject,withdraw}.{title,message,confirm}
    confirmWords: (action) => ({
      title: t(`chunks.editRequests.confirm.${action}.title`),
      message: t(`chunks.editRequests.confirm.${action}.message`),
      confirm: t(`chunks.editRequests.confirm.${action}.confirm`),
    }),
    // chunks.errors.{titleRequired,titleTooLong,slugRequired,slugTooLong,
    // slugInvalid,slugTaken,descriptionTooLong,descriptionRequired,
    // cannotEditPublished,nothingProposed,commentTooLong,alreadyHasPending,
    // alreadyResolved,chunkNotDraft,ownerCannotPropose,blocked,
    // termsAcceptanceRequired,rateLimited,notFound,signedOut,offline,generic}
    errorMessage: (code) => t(chunkErrorKey(code)),
    reload,
  });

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
          subtitle={answer === "failed" ? t("common.tapToRetry") : undefined}
          accessory="none"
          onPress={answer === "failed" ? reload : undefined}
          testID={`chunk-edit-requests-${answer}`}
        />
      </ListSection>
    );
  } else {
    const requests = answer.requests.filter(
      (r) => !isHiddenHere({ id: r.id, author: r.proposer }, hidden),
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
            <ChunkEditRequestCard
              key={request.id}
              request={request}
              owner={answer.owner}
              busy={busyId === request.id}
              disabled={busyId !== null}
              onResolve={(action) => resolve(request.id, action)}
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
        onBlocked={onBlocked}
        onUnblocked={onUnblocked}
        onReported={onReported}
      />
      <ModerationSnackbar />
    </Screen>
  );
}

/**
 * One request: what it proposes for the title and the description, and the
 * proposer's reason, inside the card every edit request is drawn as.
 */
function ChunkEditRequestCard({
  request,
  ...card
}: {
  request: ChunkEditRequest;
  owner: boolean;
  busy: boolean;
  disabled: boolean;
  onResolve: (action: MobileChunkEditRequestAction) => void;
  onActions: (player: ModeratedPlayer) => void;
}) {
  const { t } = useTranslation();
  const testID = `chunk-edit-request-${request.id}`;
  return (
    <EditRequestCard
      request={request}
      reportTargetType="chunk_edit_request"
      testID={testID}
      {...card}
    >
      <EditRequestPart
        label={t("chunks.editRequests.proposedTitle")}
        text={request.proposedTitle}
        testID={`${testID}-title`}
      />
      <EditRequestPart
        label={t("chunks.editRequests.proposedDescription")}
        text={request.proposedDescription}
        testID={`${testID}-description`}
      />
      <EditRequestPart
        label={t("chunks.editRequests.reason")}
        text={request.comment}
        testID={`${testID}-comment`}
      />
    </EditRequestCard>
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
});
