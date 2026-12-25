import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  CHUNK_DESCRIPTION_MAX_LENGTH,
  CHUNK_SLUG_MAX_LENGTH,
  CHUNK_TITLE_MAX_LENGTH,
} from "@blindfold-chess/features/mobile-api";

import {
  Button,
  FieldHeader,
  FormError,
  ListSection,
  SkeletonBlock,
  SkeletonText,
  SwitchRow,
  TextField,
} from "../../components";
import { ASCII_KEYBOARD_TYPE } from "../../lib/ascii-keyboard";
import { fontSize, spacing, useTheme } from "../../theme";
import { TermsAgreementField } from "../account/TermsAgreementField";
import { FenBoardEditor } from "../fen/components";
import { TERMS_REQUIRED_ERROR } from "../shared-games/publish-api";
import { useTermsGate } from "../shared-games/use-terms-gate";
import {
  CHUNK_FEEDBACK_TOPICS,
  chunkDraftProblem,
  chunkErrorField,
  chunkErrorKey,
  fetchChunkSlugAvailable,
  type ChunkDraft,
  type ChunkFeedbackTopic,
} from "./chunks-api";

/** A board with nothing on it: where a new chunk's position starts. */
export const EMPTY_BOARD_FEN = "8/8/8/8/8/8/8/8 w - - 0 1";

/** A new chunk's form before anything is typed. */
export const EMPTY_CHUNK_DRAFT: ChunkDraft = {
  title: "",
  slug: "",
  description: "",
  representativeFen: EMPTY_BOARD_FEN,
  feedbackTopics: [],
};

type FormProblem = {
  /** `null`: no one field owns it (the request failed), the form's. */
  readonly field: ReturnType<typeof chunkErrorField>;
  readonly message: string;
};

/**
 * The chunk form (チャンクの作成・編集): the title, the slug, the
 * description, the representative position, and what the author asks for
 * suggestions on. Used to write a new chunk and to edit one that is still
 * open to suggestions.
 *
 * @description
 * A new chunk has two ways out, as on the web: "Ask for feedback" keeps it
 * open to edit requests (a description is then optional, since a better one
 * may be what is asked for), and "Publish" settles it at once, which needs
 * a description and locks the chunk. An edit has one, Save; settling an
 * existing chunk is on its page.
 *
 * The slug is the chunk's address on the web and the key of its comments.
 * It is typed by hand (lowercase letters, digits and hyphens) and checked
 * against the chunks that exist when the field is left; the save decides
 * either way, so a check that could not be made holds nothing up.
 *
 * The position is set with the recreation drill's editor: a piece picked
 * once, then every tapped square takes it. The app has no tool for the
 * board's arrows and circles yet. An edit says so and keeps the ones drawn
 * on the web (they are not part of what the app sends); a chunk written
 * here starts with none.
 *
 * Writing puts text in front of other members, so the form asks for the
 * current terms of service when the member's acceptance is behind
 * (`useTermsGate`), as publishing a game does. The buttons are held from
 * the tap until the answer, so a second tap never writes twice.
 */
export function ChunkForm({
  mode,
  initial,
  onSubmit,
}: {
  readonly mode: "create" | "edit";
  readonly initial: ChunkDraft;
  /**
   * Sends the draft, `publish` true from a new chunk's "Publish"; resolves
   * to null once it was taken (the screen then leaves), or to the error
   * code.
   */
  readonly onSubmit: (
    draft: ChunkDraft,
    publish: boolean,
  ) => Promise<string | null>;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [draft, setDraft] = useState(initial);
  const terms = useTermsGate(true);
  const [busy, setBusy] = useState<"draft" | "publish" | null>(null);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  // The verdict on the slug last checked: taken, or nothing to say.
  const [takenSlug, setTakenSlug] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  if (terms.status === "checking") return <ChunkFormSkeleton />;

  const set = (changes: Partial<ChunkDraft>) => {
    setDraft((prev) => ({ ...prev, ...changes }));
    setProblem(null);
  };
  const problemOf = (field: FormProblem["field"]) =>
    problem?.field === field ? problem.message : null;
  const slug = draft.slug.trim();
  const slugProblem =
    problemOf("slug") ??
    (takenSlug !== null && takenSlug === slug
      ? t("chunks.errors.slugTaken")
      : null);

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
    setBusy(null);
  };

  const checkSlug = () => {
    // An edit that keeps its slug would find its own chunk under it.
    if (slug === "" || slug === initial.slug) return;
    void fetchChunkSlugAvailable(slug).then((available) => {
      if (mounted.current && available === false) setTakenSlug(slug);
    });
  };

  const submit = async (publish: boolean) => {
    if (busy !== null || !terms.satisfied) return;
    const local = chunkDraftProblem(draft, publish);
    if (local) {
      fail(local);
      return;
    }
    setBusy(publish ? "publish" : "draft");
    setProblem(null);
    const termsError = await terms.ensureAccepted();
    if (!mounted.current) return;
    if (termsError !== null) {
      fail(termsError);
      return;
    }
    const code = await onSubmit(draft, publish);
    if (!mounted.current || code === null) return;
    // The terms gate reads the current version again on its own code.
    if (code === "termsAcceptanceRequired")
      terms.onRefused(TERMS_REQUIRED_ERROR);
    fail(code);
  };

  const toggleTopic = (topic: ChunkFeedbackTopic, on: boolean) =>
    set({
      feedbackTopics: CHUNK_FEEDBACK_TOPICS.filter((known) =>
        known === topic ? on : draft.feedbackTopics.includes(known),
      ),
    });

  const formProblem = problemOf(null);
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
    >
      <TextField
        label={t("chunks.form.titleLabel")}
        requirement={{
          kind: "required",
          text: t("account.setupUsername.required"),
        }}
        value={draft.title}
        onChangeText={(title) => set({ title })}
        placeholder={t("chunks.form.titlePlaceholder")}
        maxLength={CHUNK_TITLE_MAX_LENGTH}
        hint={problemOf("title") ?? undefined}
        error={problemOf("title") !== null}
        editable={busy === null}
        testID="chunk-form-title"
      />
      <TextField
        label={t("chunks.form.slugLabel")}
        requirement={{
          kind: "required",
          text: t("account.setupUsername.required"),
        }}
        description={t("chunks.form.slugDescription")}
        value={draft.slug}
        onChangeText={(text) => set({ slug: text.toLowerCase() })}
        onBlur={checkSlug}
        placeholder="rook-battery"
        maxLength={CHUNK_SLUG_MAX_LENGTH}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={ASCII_KEYBOARD_TYPE}
        hint={slugProblem ?? undefined}
        error={slugProblem !== null}
        editable={busy === null}
        testID="chunk-form-slug"
      />
      <TextField
        label={t("chunks.form.descriptionLabel")}
        description={t("chunks.form.descriptionDescription")}
        value={draft.description}
        onChangeText={(description) => set({ description })}
        placeholder={t("chunks.form.descriptionPlaceholder")}
        maxLength={CHUNK_DESCRIPTION_MAX_LENGTH}
        hint={problemOf("description") ?? undefined}
        error={problemOf("description") !== null}
        editable={busy === null}
        multiline
        textAlignVertical="top"
        style={styles.description}
        testID="chunk-form-description"
      />
      <View style={styles.field}>
        <FieldHeader
          label={t("chunks.form.boardLabel")}
          description={t(
            mode === "edit"
              ? "chunks.form.boardMarksKept"
              : "chunks.form.boardDescription",
          )}
        />
        <FenBoardEditor
          fen={draft.representativeFen}
          onFenChange={(representativeFen) => set({ representativeFen })}
          flipped={false}
        />
      </View>
      <ListSection
        title={t("chunks.form.feedbackTitle")}
        footer={t("chunks.form.feedbackFooter")}
      >
        {CHUNK_FEEDBACK_TOPICS.map((topic) => (
          <SwitchRow
            key={topic}
            // chunks.form.feedbackTopics.{title,description}
            label={t(`chunks.form.feedbackTopics.${topic}`)}
            value={draft.feedbackTopics.includes(topic)}
            onChange={(on) => toggleTopic(topic, on)}
            testID={`chunk-form-feedback-${topic}`}
          />
        ))}
      </ListSection>
      {terms.status === "required" ? (
        <TermsAgreementField
          description={t("chunks.form.termsDescription")}
          agreed={terms.agreed}
          onChange={terms.setAgreed}
          style={styles.field}
          testIDPrefix="chunk-form-"
        />
      ) : null}
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        {t("chunks.form.checkNote")}
      </Text>
      {formProblem !== null && (
        <FormError message={formProblem} testID="chunk-form-error" />
      )}
      {mode === "edit" ? (
        <Button
          title={t("chunks.form.save")}
          onPress={() => void submit(false)}
          loading={busy === "draft"}
          disabled={!terms.satisfied}
          size="lg"
          fullWidth
          testID="chunk-form-save"
        />
      ) : (
        <View style={styles.actions}>
          <Button
            title={t("chunks.form.askFeedback")}
            onPress={() => void submit(false)}
            loading={busy === "draft"}
            disabled={!terms.satisfied || busy === "publish"}
            size="lg"
            fullWidth
            testID="chunk-form-draft"
          />
          <Button
            title={t("chunks.form.publish")}
            variant="outline"
            onPress={() => void submit(true)}
            loading={busy === "publish"}
            disabled={!terms.satisfied || busy === "draft"}
            size="lg"
            fullWidth
            testID="chunk-form-publish"
          />
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            {t("chunks.form.publishNote")}
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

/** The minimum height of the description field: about five lines. */
const DESCRIPTION_MIN_HEIGHT = 132;

/** The form's shape while it waits for what it starts from. */
export function ChunkFormSkeleton() {
  return (
    <View style={styles.content}>
      {[0, 1].map((i) => (
        <View key={i} style={styles.field}>
          <SkeletonText width="30%" lineHeight={22} />
          <SkeletonBlock height={46} />
        </View>
      ))}
      <View style={styles.field}>
        <SkeletonText width="35%" lineHeight={22} />
        <SkeletonBlock height={DESCRIPTION_MIN_HEIGHT} />
      </View>
      <SkeletonBlock height={320} />
      <SkeletonBlock height={52} />
    </View>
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
    minHeight: DESCRIPTION_MIN_HEIGHT,
  },
  actions: {
    gap: spacing.sm,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
