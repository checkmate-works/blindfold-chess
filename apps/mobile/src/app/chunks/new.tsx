import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import { Screen } from "../../components";
import {
  ChunkForm,
  ChunkFormSkeleton,
  EMPTY_CHUNK_DRAFT,
} from "../../features/chunks/ChunkForm";
import { createChunk, type ChunkDraft } from "../../features/chunks/chunks-api";
import { ChunksSignUpOffer } from "../../features/chunks/ChunksPanels";
import { postScreenNotice } from "../../navigation/screen-notice";
import { spacing } from "../../theme";

/**
 * New Chunk (チャンクを書く): the form for a new chunk — the web's
 * `/chunks/new`. Pushed on the root stack from the "+" of the chunks list.
 *
 * Once the chunk is stored the form gives way to its page (`replace`, so
 * Back from the page goes to the list, not to an empty form), which says
 * "Chunk created". Only a signed-in member with a username writes one.
 */
export default function NewChunkScreen() {
  const router = useRouter();
  const auth = useAuth();

  const submit = async (draft: ChunkDraft, publish: boolean) => {
    const written = await createChunk(draft, publish);
    if ("error" in written) return written.error;
    router.replace({
      pathname: "/chunks/[slug]",
      params: { slug: written.slug, title: draft.title.trim() },
    });
    postScreenNotice({ kind: "chunkCreated" });
    return null;
  };

  return (
    <Screen edges={["bottom"]}>
      {auth.status === "loading" ? (
        <ChunkFormSkeleton />
      ) : !mayHaveUsername(auth) ? (
        <View style={styles.offer}>
          <ChunksSignUpOffer />
        </View>
      ) : (
        <ChunkForm
          mode="create"
          initial={EMPTY_CHUNK_DRAFT}
          onSubmit={submit}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  offer: {
    padding: spacing.md,
  },
});
