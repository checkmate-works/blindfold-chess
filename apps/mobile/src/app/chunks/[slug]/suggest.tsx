import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  CHUNK_DESCRIPTION_MAX_LENGTH,
  CHUNK_EDIT_REQUEST_COMMENT_MAX_LENGTH,
  CHUNK_TITLE_MAX_LENGTH,
} from "@blindfold-chess/features/mobile-api";

import { Button, FormError, Screen, TextField } from "../../../components";
import { TermsAgreementField } from "../../../features/account/TermsAgreementField";
import { ChunkFormSkeleton } from "../../../features/chunks/ChunkForm";
import {
  chunkErrorField,
  chunkErrorKey,
  editRequestProblem,
  editRequestSubmitOf,
  fetchChunk,
  submitChunkEditRequest,
  type ChunkDetail,
} from "../../../features/chunks/chunks-api";
import { TERMS_REQUIRED_ERROR } from "../../../features/shared-games/publish-api";
import { useTermsGate } from "../../../features/shared-games/use-terms-gate";
import { useFetchedRecord } from "../../../lib/use-fetched-record";
import { postScreenNotice } from "../../../navigation/screen-notice";
import { fontSize, spacing, useTheme } from "../../../theme";

/**
 * Suggest an Edit (修正を提案): a better title or description for another
 * member's chunk, with the reason — the web's edit request form. Pushed on
 * the root stack from the chunk's page while the chunk is still asking for
 * feedback, and closes back onto it with "Suggestion sent".
 *
 * The two fields start from the chunk's current text; one left as it is
 * proposes nothing, and a request that changes neither is not sent. A
 * member has one pending request per chunk; a second is refused, and the
 * page then leads to the one they sent. The request is text another member
 * will read (its author, once the text check has passed it), so the form
 * asks for the current terms when the member's acceptance is behind.
 */
export default function SuggestChunkEditScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { t, i18n } = useTranslation();
  const { state, loaded } = useFetchedRecord(slug ?? "", () =>
    fetchChunk(slug ?? "", i18n.language),
  );

  if (state === null) {
    return (
      <Screen edges={["bottom"]}>
        <ChunkFormSkeleton />
      </Screen>
    );
  }
  if (loaded === null || loaded.self || loaded.status !== "draft") {
    return (
      <Screen edges={["bottom"]}>
        <View style={styles.content}>
          <FormError
            message={
              state === "failed"
                ? t("chunks.detail.loadFailed")
                : loaded === null
                  ? t("chunks.detail.notFound")
                  : loaded.self
                    ? t("chunks.errors.ownerCannotPropose")
                    : t("chunks.errors.chunkNotDraft")
            }
            testID="chunk-suggest-unavailable"
          />
        </View>
      </Screen>
    );
  }
  return (
    <Screen edges={["bottom"]}>
      <SuggestForm chunk={loaded} />
    </Screen>
  );
}

type FormProblem = {
  readonly field: ReturnType<typeof chunkErrorField>;
  readonly message: string;
};

function SuggestForm({ chunk }: { chunk: ChunkDetail }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const [title, setTitle] = useState(chunk.title);
  const [description, setDescription] = useState(chunk.description ?? "");
  const [comment, setComment] = useState("");
  const terms = useTermsGate(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  if (terms.status === "checking") return <ChunkFormSkeleton />;

  const problemOf = (field: FormProblem["field"]) =>
    problem?.field === field ? problem.message : null;
  const fail = (code: string) => {
    // chunks.errors.{titleRequired,titleTooLong,slugRequired,slugTooLong,
    // slugInvalid,slugTaken,descriptionTooLong,descriptionRequired,
    // cannotEditPublished,nothingProposed,commentTooLong,alreadyHasPending,
    // alreadyResolved,chunkNotDraft,ownerCannotPropose,blocked,
    // termsAcceptanceRequired,rateLimited,notFound,signedOut,offline,generic}
    setProblem({
      field: chunkErrorField(code),
      message: t(chunkErrorKey(code)),
    });
    setBusy(false);
  };

  const submit = async () => {
    if (busy || !terms.satisfied) return;
    const request = editRequestSubmitOf({ title, description, comment }, chunk);
    const local = editRequestProblem(request);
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
    const sent = await submitChunkEditRequest(chunk.slug, request);
    if (!mounted.current) return;
    if ("error" in sent) {
      if (sent.error === "termsAcceptanceRequired") {
        terms.onRefused(TERMS_REQUIRED_ERROR);
      }
      fail(sent.error);
      return;
    }
    if (router.canGoBack()) router.back();
    else {
      router.replace({
        pathname: "/chunks/[slug]",
        params: { slug: chunk.slug },
      });
    }
    postScreenNotice({ kind: "chunkEditRequestSent" });
  };

  const clear = () => {
    if (problem !== null) setProblem(null);
  };
  const formProblem = problemOf(null);
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
    >
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        {t("chunks.suggest.intro")}
      </Text>
      <TextField
        label={t("chunks.suggest.titleLabel")}
        value={title}
        onChangeText={(text) => {
          setTitle(text);
          clear();
        }}
        maxLength={CHUNK_TITLE_MAX_LENGTH}
        hint={problemOf("title") ?? undefined}
        error={problemOf("title") !== null}
        editable={!busy}
        testID="chunk-suggest-title"
      />
      <TextField
        label={t("chunks.suggest.descriptionLabel")}
        value={description}
        onChangeText={(text) => {
          setDescription(text);
          clear();
        }}
        maxLength={CHUNK_DESCRIPTION_MAX_LENGTH}
        hint={problemOf("description") ?? undefined}
        error={problemOf("description") !== null}
        editable={!busy}
        multiline
        textAlignVertical="top"
        style={styles.description}
        testID="chunk-suggest-description"
      />
      <TextField
        label={t("chunks.suggest.commentLabel")}
        requirement={{
          kind: "optional",
          text: t("account.setupUsername.optional"),
        }}
        value={comment}
        onChangeText={(text) => {
          setComment(text);
          clear();
        }}
        placeholder={t("chunks.suggest.commentPlaceholder")}
        maxLength={CHUNK_EDIT_REQUEST_COMMENT_MAX_LENGTH}
        hint={problemOf("comment") ?? undefined}
        error={problemOf("comment") !== null}
        editable={!busy}
        multiline
        textAlignVertical="top"
        style={styles.comment}
        testID="chunk-suggest-comment"
      />
      {terms.status === "required" ? (
        <TermsAgreementField
          description={t("chunks.form.termsDescription")}
          agreed={terms.agreed}
          onChange={terms.setAgreed}
          style={styles.field}
          testIDPrefix="chunk-suggest-"
        />
      ) : null}
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        {t("chunks.suggest.checkNote")}
      </Text>
      {formProblem !== null && (
        <FormError message={formProblem} testID="chunk-suggest-error" />
      )}
      <Button
        title={t("chunks.suggest.submit")}
        onPress={() => void submit()}
        loading={busy}
        disabled={!terms.satisfied}
        size="lg"
        fullWidth
        testID="chunk-suggest-submit"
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
  description: {
    minHeight: 132,
  },
  comment: {
    minHeight: 88,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
