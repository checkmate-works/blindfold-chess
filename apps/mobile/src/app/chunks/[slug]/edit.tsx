import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { Button, FormError, Screen } from "../../../components";
import {
  ChunkForm,
  ChunkFormSkeleton,
} from "../../../features/chunks/ChunkForm";
import {
  fetchChunk,
  updateChunk,
  type BoardAnnotations,
  type ChunkDraft,
} from "../../../features/chunks/chunks-api";
import { useFetchedRecord } from "../../../lib/use-fetched-record";
import { postScreenNotice } from "../../../navigation/screen-notice";
import { spacing } from "../../../theme";

/**
 * Edit Chunk (チャンクを編集): the form over the viewer's own chunk while it
 * is still asking for feedback — the web's `/chunks/<slug>/edit`. Pushed on
 * the root stack from the chunk's page, and closes back onto it with
 * "Changes saved".
 *
 * A settled chunk is locked, as on the web, and a chunk that is not the
 * viewer's has no form: either reads as one line here. The form starts from
 * the chunk as the server holds it now, not from what the page showed, so
 * an edit request accepted meanwhile is not written over by stale text.
 * A new slug renames the chunk; the page underneath follows it
 * (`currentChunkSlug`).
 */
export default function EditChunkScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const { state, loaded } = useFetchedRecord(`${slug ?? ""}\n${attempt}`, () =>
    fetchChunk(slug ?? "", i18n.language),
  );

  const submit = async (
    draft: ChunkDraft,
    loadedAnnotations: BoardAnnotations,
  ) => {
    const written = await updateChunk(slug ?? "", draft, loadedAnnotations);
    if ("error" in written) return written.error;
    if (router.canGoBack()) router.back();
    else {
      router.replace({
        pathname: "/chunks/[slug]",
        params: { slug: written.slug },
      });
    }
    postScreenNotice({ kind: "chunkSaved" });
    return null;
  };

  if (state === null) {
    return (
      <Screen edges={["bottom"]}>
        <ChunkFormSkeleton />
      </Screen>
    );
  }
  const editable = loaded !== null && loaded.self && loaded.status === "draft";
  if (loaded === null || !editable) {
    return (
      <Screen edges={["bottom"]}>
        <View style={styles.message}>
          <FormError
            message={
              state === "failed"
                ? t("chunks.detail.loadFailed")
                : loaded?.self
                  ? t("chunks.errors.cannotEditPublished")
                  : t("chunks.detail.notFound")
            }
            testID="chunk-edit-unavailable"
          />
          {state === "failed" ? (
            <Button
              title={t("chunks.retry")}
              variant="outline"
              fullWidth
              onPress={() => setAttempt((n) => n + 1)}
            />
          ) : null}
        </View>
      </Screen>
    );
  }
  return (
    <Screen edges={["bottom"]}>
      <ChunkForm
        mode="edit"
        initial={{
          title: loaded.title,
          slug: loaded.slug,
          description: loaded.description ?? "",
          representativeFen: loaded.representativeFen,
          annotations: loaded.annotations,
          feedbackTopics: loaded.feedbackTopics,
        }}
        onSubmit={(draft) => submit(draft, loaded.annotations)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  message: {
    padding: spacing.lg,
    gap: spacing.md,
  },
});
