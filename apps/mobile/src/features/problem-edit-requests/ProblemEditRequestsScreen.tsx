import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import {
  Button,
  ListRow,
  ListSection,
  Screen,
  SectionTitle,
  SkeletonListSection,
} from "../../components";
import { useFocusedRead } from "../../lib/use-focused-read";
import { ScreenNoticeSnackbar } from "../../navigation/ScreenNoticeSnackbar";
import { fontSize, spacing, useTheme } from "../../theme";
import {
  EditRequestCard,
  EditRequestPart,
} from "../edit-requests/EditRequestCard";
import { useResolveEditRequest } from "../edit-requests/use-resolve-edit-request";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../moderation";
import { useHiddenByMe } from "../moderation/use-hidden-by-me";
import {
  OWN_PROBLEM_ROUTES,
  type OwnProblemKind,
} from "../own-problems/own-problems-api";
import { isHiddenHere } from "../topic-comments/comment-thread";
import { ProblemEditRequestsSignUpOffer } from "./ProblemEditRequestsSignUpOffer";
import { ProblemTagList } from "./ProblemTagList";
import {
  fetchProblemEditRequests,
  problemEditRequestErrorKey,
  resolveProblemEditRequest,
  type ProblemEditRequests,
} from "./problem-edit-requests-api";

/**
 * Pattern Suggestions (パターンの提案): the pending suggestions on one puzzle
 * or position-memory problem, each proposing themes and chunks to add to it;
 * the web's `/practice/<kind>/[id]/suggestions`. Pushed on the root stack
 * from the problem's page or from a notification. The problem's author sees
 * the suggestions other members sent and accepts or rejects each; any other
 * member sees only the one they sent, and can withdraw it.
 *
 * @description
 * The tags the problem has now come first: what a suggestion would add reads
 * against them, and the problem's page itself does not list them.
 *
 * A suggestion's reason is text another member wrote, so the author is sent
 * one only once the text check has passed it, by a proposer the app can
 * name, never across a block, and never one the author has an open report
 * on, itself or its proposer. The proposer's own comes back at once, marked
 * "In review" until the check has passed it. A suggestion without a reason
 * has no text to check and is sent at once.
 *
 * Each suggestion of another member has "⋯" for Report and Block. The report
 * names the suggestion, so the moderators get its reason and can remove it;
 * Block is on the proposer. One reported, or whose proposer is blocked, goes
 * from the list at once.
 *
 * Accepting adds the proposed tags to the problem, which every reader sees,
 * so it asks first; so do rejecting and withdrawing, since none can be taken
 * back. A member who has no suggestion pending is offered the form from
 * here, as one who has withdrawn theirs may want to send another.
 */
export function ProblemEditRequestsScreen({ kind }: { kind: OwnProblemKind }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const auth = useAuth();
  const isMember = mayHaveUsername(auth);
  const problem = { kind, id: id ?? "" };
  const { result: answer, reload } = useFocusedRead<ProblemEditRequests>(
    isMember && id ? `${kind}|${id}|${i18n.language}` : null,
    () => fetchProblemEditRequests(problem, i18n.language),
  );
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);
  const { hidden, onBlocked, onUnblocked, onReported } = useHiddenByMe();
  const { busyId, resolve } = useResolveEditRequest({
    send: (requestId, action) =>
      resolveProblemEditRequest(problem, requestId, action),
    // problemEditRequests.confirm.{accept,reject,withdraw}.{title,message,confirm}
    confirmWords: (action) => ({
      title: t(`problemEditRequests.confirm.${action}.title`),
      message: t(`problemEditRequests.confirm.${action}.message`),
      confirm: t(`problemEditRequests.confirm.${action}.confirm`),
    }),
    // problemEditRequests.errors.{nothingToAdd,commentTooLong,invalidTheme,
    // invalidChunk,alreadyHasPending,alreadyResolved,ownerCannotPropose,
    // blocked,termsAcceptanceRequired,rateLimited,notFound,signedOut,offline,
    // generic}
    errorMessage: (code) => t(problemEditRequestErrorKey(code)),
    reload,
  });

  let body;
  if (auth.status === "loading") {
    body = null;
  } else if (!isMember) {
    body = <ProblemEditRequestsSignUpOffer />;
  } else if (answer === null) {
    body = <SkeletonListSection rows={2} subtitle />;
  } else if (typeof answer === "string") {
    body = (
      <ListSection>
        <ListRow
          title={
            answer === "notFound"
              ? t("problemEditRequests.notFound")
              : t("problemList.loadFailed")
          }
          subtitle={
            answer === "failed" ? t("problemList.tapToRetry") : undefined
          }
          accessory="none"
          onPress={answer === "failed" ? reload : undefined}
          testID={`problem-edit-requests-${answer}`}
        />
      </ListSection>
    );
  } else {
    const requests = answer.requests.filter(
      (r) => !isHiddenHere({ id: r.id, author: r.proposer }, hidden),
    );
    const hasTags =
      answer.currentThemes.length > 0 || answer.currentChunks.length > 0;
    body = (
      <>
        <View>
          <SectionTitle>{t("problemEditRequests.currentTags")}</SectionTitle>
          {hasTags ? (
            <ProblemTagList
              themes={answer.currentThemes}
              chunks={answer.currentChunks}
              testID="problem-current-tags"
            />
          ) : (
            <Text style={[styles.note, { color: colors.mutedForeground }]}>
              {t("problemEditRequests.noCurrentTags")}
            </Text>
          )}
        </View>
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          {answer.owner
            ? t("problemEditRequests.ownerNote")
            : t("problemEditRequests.proposerNote")}
        </Text>
        {requests.length === 0 ? (
          <ListSection>
            <ListRow
              title={t("chunks.editRequests.empty")}
              testID="problem-edit-requests-empty"
            />
          </ListSection>
        ) : (
          requests.map((request) => {
            const testID = `problem-edit-request-${request.id}`;
            return (
              <EditRequestCard
                key={request.id}
                request={request}
                owner={answer.owner}
                busy={busyId === request.id}
                disabled={busyId !== null}
                reportTargetType="position_edit_request"
                onResolve={(action) => resolve(request.id, action)}
                onActions={setActionsFor}
                testID={testID}
              >
                <EditRequestPart label={t("problemEditRequests.tagsToAdd")}>
                  <ProblemTagList
                    themes={request.themes}
                    chunks={request.chunks}
                    hiddenCount={request.hiddenTagCount}
                    testID={`${testID}-tags`}
                  />
                </EditRequestPart>
                <EditRequestPart
                  label={t("chunks.editRequests.reason")}
                  text={request.comment}
                  testID={`${testID}-comment`}
                />
              </EditRequestCard>
            );
          })
        )}
        {!answer.owner && answer.requests.length === 0 ? (
          <Button
            title={t("problemEditRequests.suggest.title")}
            fullWidth
            onPress={() =>
              router.push({
                pathname: `${OWN_PROBLEM_ROUTES[kind].practice}/suggest`,
                params: { id: problem.id },
              })
            }
            testID="problem-edit-requests-suggest"
          />
        ) : null}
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
      <ScreenNoticeSnackbar />
      <ModerationSnackbar />
    </Screen>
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
