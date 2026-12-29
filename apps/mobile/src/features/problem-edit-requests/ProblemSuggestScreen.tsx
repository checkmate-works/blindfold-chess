import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { POSITION_EDIT_REQUEST_COMMENT_MAX_LENGTH } from "@blindfold-chess/features/mobile-api";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import {
  Button,
  FormError,
  ListRow,
  ListSection,
  Screen,
  SectionTitle,
  SkeletonListSection,
  TextField,
} from "../../components";
import { useFetchedRecord } from "../../lib/use-fetched-record";
import { useMountedRef } from "../../lib/use-mounted-ref";
import { postScreenNotice } from "../../navigation/screen-notice";
import { fontSize, spacing, useTheme } from "../../theme";
import { TermsAgreementField } from "../account/TermsAgreementField";
import {
  OWN_PROBLEM_ROUTES,
  type OwnProblemKind,
} from "../own-problems/own-problems-api";
import { useTermsGate } from "../shared-games/use-terms-gate";
import { usePositionTags } from "../position-compose/use-position-tags";
import { ProblemEditRequestsSignUpOffer } from "./ProblemEditRequestsSignUpOffer";
import { ProblemTagList } from "./ProblemTagList";
import {
  fetchProblemEditRequests,
  problemEditRequestErrorKey,
  problemEditRequestProblem,
  problemEditRequestSubmitOf,
  submitProblemEditRequest,
  type ProblemEditRequests,
} from "./problem-edit-requests-api";
import {
  clearSuggestionDraft,
  startSuggestionDraft,
  useSuggestionDraft,
} from "./suggestion-draft";

const NO_CHUNK_IDS: readonly string[] = [];

/**
 * Suggest Patterns (パターンを提案する): themes and chunks to add to another
 * member's puzzle or position-memory problem, with the reason; the web's
 * `/practice/<kind>/[id]/suggestions/new`. Pushed on the root stack from the
 * problem's page, and closes back onto it with "Suggestion sent".
 *
 * A suggestion only adds: the tags the problem has are listed first and left
 * out of the two screens that choose, and one that chooses nothing is not
 * sent. A member has one pending suggestion per problem; a second is
 * refused, and the form then leads to the one they sent. The reason is text
 * the problem's author will read once the text check has passed it, so the
 * form asks for the current terms when the member's acceptance is behind.
 */
export function ProblemSuggestScreen({ kind }: { kind: OwnProblemKind }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const isMember = mayHaveUsername(auth);
  const { state, loaded } = useFetchedRecord(
    `${kind}|${id}|${i18n.language}|${isMember}`,
    () =>
      isMember
        ? fetchProblemEditRequests({ kind, id: id ?? "" }, i18n.language)
        : Promise.resolve("failed" as const),
  );

  let body;
  if (auth.status === "loading") {
    body = null;
  } else if (!isMember) {
    body = <ProblemEditRequestsSignUpOffer />;
  } else if (state === null) {
    body = <SkeletonListSection rows={3} subtitle />;
  } else if (loaded === null || loaded.owner) {
    body = (
      <FormError
        message={
          state === "failed"
            ? t("problemList.loadFailed")
            : loaded === null
              ? t("problemEditRequests.notFound")
              : t("problemEditRequests.errors.ownerCannotPropose")
        }
        testID="problem-suggest-unavailable"
      />
    );
  } else {
    return (
      <Screen edges={["bottom"]}>
        <SuggestForm kind={kind} id={id ?? ""} current={loaded} />
      </Screen>
    );
  }
  return (
    <Screen edges={["bottom"]}>
      <View style={styles.content}>{body}</View>
    </Screen>
  );
}

function SuggestForm({
  kind,
  id,
  current,
}: {
  kind: OwnProblemKind;
  id: string;
  current: ProblemEditRequests;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const key = `${kind}|${id}`;
  const draft = useSuggestionDraft(key);
  const { themes } = usePositionTags(NO_CHUNK_IDS);
  const [comment, setComment] = useState("");
  const terms = useTermsGate(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{
    readonly code: string;
    readonly message: string;
  } | null>(null);
  const mounted = useMountedRef();
  const routes = OWN_PROBLEM_ROUTES[kind].practice;

  // A fresh choice each time the form opens, and none left behind: one made
  // for this problem must not be found by the form of another.
  useEffect(() => {
    startSuggestionDraft(key, {
      themeIds: current.currentThemes.map((theme) => theme.id),
      chunkIds: current.currentChunks.map((chunk) => chunk.id),
    });
    return () => clearSuggestionDraft(key);
    // The tags the problem had when the form opened: it is read once.
  }, [key]); // oxlint-disable-line react/exhaustive-deps

  if (terms.status === "checking" || draft === null) {
    return (
      <View style={styles.content}>
        <SkeletonListSection rows={3} subtitle />
      </View>
    );
  }

  const fail = (code: string) => {
    // problemEditRequests.errors.{nothingToAdd,commentTooLong,invalidTheme,
    // invalidChunk,alreadyHasPending,alreadyResolved,ownerCannotPropose,
    // blocked,termsAcceptanceRequired,rateLimited,notFound,signedOut,offline,
    // generic}
    setProblem({ code, message: t(problemEditRequestErrorKey(code)) });
    setBusy(false);
  };

  const submit = async () => {
    if (busy || !terms.satisfied) return;
    const request = problemEditRequestSubmitOf({ ...draft, comment });
    const local = problemEditRequestProblem(request);
    if (local) {
      fail(local);
      return;
    }
    setBusy(true);
    setProblem(null);
    const termsError = await terms.ensureAccepted();
    if (!mounted.current) return;
    if (termsError !== null) {
      fail(termsError);
      return;
    }
    const sent = await submitProblemEditRequest({ kind, id }, request);
    if (!mounted.current) return;
    if ("error" in sent) {
      terms.onRefused(sent.error);
      fail(sent.error);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: `${routes}/[id]`, params: { id } });
    postScreenNotice({ kind: "problemEditRequestSent" });
  };

  const chosenThemes = draft.themeIds.flatMap(
    (themeId) => themes.find((theme) => theme.id === themeId)?.label ?? [],
  );
  const countOf = (count: number) =>
    count === 0
      ? t("problemEditRequests.suggest.noneChosen")
      : t("problemEditRequests.suggest.chosenCount", { count });
  const commentProblem =
    problem?.code === "commentTooLong" ? problem.message : null;
  const hasTags =
    current.currentThemes.length > 0 || current.currentChunks.length > 0;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
    >
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        {t("problemEditRequests.suggest.intro")}
      </Text>
      <View>
        <SectionTitle>{t("problemEditRequests.currentTags")}</SectionTitle>
        {hasTags ? (
          <ProblemTagList
            themes={current.currentThemes}
            chunks={current.currentChunks}
            testID="problem-current-tags"
          />
        ) : (
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            {t("problemEditRequests.noCurrentTags")}
          </Text>
        )}
      </View>
      <ListSection title={t("problemEditRequests.tagsToAdd")}>
        <ListRow
          title={t("positionCompose.tags.themes")}
          // The names when they fit a line or two; the count is always true.
          subtitle={
            chosenThemes.length > 0 &&
            chosenThemes.length === draft.themeIds.length
              ? chosenThemes.join(t("problemEditRequests.tagSeparator"))
              : countOf(draft.themeIds.length)
          }
          onPress={() => {
            setProblem(null);
            router.push({
              pathname: `${routes}/suggest-themes`,
              params: { id },
            });
          }}
          disabled={busy}
          testID="problem-suggest-themes"
        />
        <ListRow
          title={t("positionCompose.tags.chunks")}
          subtitle={countOf(draft.chunkIds.length)}
          onPress={() => {
            setProblem(null);
            router.push({
              pathname: `${routes}/suggest-chunks`,
              params: { id },
            });
          }}
          disabled={busy}
          testID="problem-suggest-chunks"
        />
      </ListSection>
      <TextField
        label={t("chunks.suggest.commentLabel")}
        requirement={{
          kind: "optional",
          text: t("account.setupUsername.optional"),
        }}
        value={comment}
        onChangeText={(text) => {
          setComment(text);
          if (problem !== null) setProblem(null);
        }}
        placeholder={t("chunks.suggest.commentPlaceholder")}
        maxLength={POSITION_EDIT_REQUEST_COMMENT_MAX_LENGTH}
        hint={commentProblem ?? undefined}
        error={commentProblem !== null}
        editable={!busy}
        multiline
        textAlignVertical="top"
        style={styles.comment}
        testID="problem-suggest-comment"
      />
      {terms.status === "required" ? (
        <TermsAgreementField
          description={t("chunks.form.termsDescription")}
          agreed={terms.agreed}
          onChange={terms.setAgreed}
          style={styles.field}
          testIDPrefix="problem-suggest-"
        />
      ) : null}
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        {t("problemEditRequests.suggest.checkNote")}
      </Text>
      {problem !== null && commentProblem === null ? (
        <FormError message={problem.message} testID="problem-suggest-error" />
      ) : null}
      {problem?.code === "alreadyHasPending" ? (
        <Button
          title={t("problemEditRequests.row.sent")}
          variant="outline"
          fullWidth
          onPress={() =>
            router.replace({
              pathname: `${routes}/edit-requests`,
              params: { id },
            })
          }
          testID="problem-suggest-open-sent"
        />
      ) : null}
      <Button
        title={t("chunks.suggest.submit")}
        fullWidth
        onPress={() => void submit()}
        loading={busy}
        disabled={!terms.satisfied}
        testID="problem-suggest-submit"
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  field: {
    gap: spacing.xs + 2,
  },
  comment: {
    minHeight: 88,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
