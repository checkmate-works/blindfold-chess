import { useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { TextInputInstance } from "react-native";
import { useNavigation, usePreventRemove, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
} from "@blindfold-chess/features/position-draft";

import { mayHaveUsername } from "../../../../auth/membership";
import { useAuth } from "../../../../auth/use-auth";
import {
  BottomBar,
  Button,
  FormError,
  ListRow,
  ListSection,
  Screen,
  SectionTitle,
  SkeletonBlock,
  SkeletonText,
  TextField,
} from "../../../../components";
import { TermsAgreementField } from "../../../../features/account/TermsAgreementField";
import type { ComposeState } from "../../../../features/puzzle-compose/compose-session";
import {
  composeErrorKey,
  composePositionProblem,
  publishProblem,
  type PublishProblem,
} from "../../../../features/puzzle-compose/compose-validation";
import { ComposeSignUpOffer } from "../../../../features/puzzle-compose/ComposeSignUpOffer";
import { DraftStatusLine } from "../../../../features/puzzle-compose/DraftStatusLine";
import {
  composeSession,
  useComposeConflictAlert,
  useRequireComposeSession,
} from "../../../../features/puzzle-compose/use-compose-session";
import { usePositionTags } from "../../../../features/puzzle-compose/use-position-tags";
import { SolutionReplay } from "../../../../features/puzzle/components/SolutionReplay";
import { useTermsGate } from "../../../../features/shared-games/use-terms-gate";
import { useContentWidth } from "../../../../layout";
import { confirmDelete } from "../../../../lib/confirm-delete";
import { useMountedRef } from "../../../../lib/use-mounted-ref";
import { postScreenNotice } from "../../../../navigation/screen-notice";
import { fontSize, spacing, useTheme } from "../../../../theme";

/**
 * Puzzle Details (パズルの仕上げ): the last of the three steps that write a
 * puzzle. Its title, description and tags, and Publish.
 *
 * @description
 * **The top of the screen is the preview.** It is the very `SolutionReplay`
 * a solver is shown afterwards, with the moves and the author's notes. The
 * web has a preview as a third screen of its own; here it shares one with
 * the last fields, so that the author checks the puzzle where they publish
 * it and the phone has a screen fewer to walk through.
 *
 * **Publishing asks for two things**, as writing a chunk or an article does,
 * and the server refuses without either (403). One is an account with a
 * username (`mayHaveUsername`): without it the offer to get one stands in
 * place of the form. The other is agreeing to the current terms
 * (`useTermsGate`), asked here and not on the first step because a draft is
 * kept without it.
 *
 * **Publishing takes the three steps off the stack** and puts the puzzle's
 * own page in their place, with a notice there. Back then leads to the
 * screen the composer was opened from, never to an emptied form. The steps
 * are counted rather than assumed to be three, and the screen cannot be left
 * while a request is out: otherwise the count would take other screens away
 * with them, or a step would stay behind with no puzzle to show.
 *
 * A refusal over tags deleted meanwhile (`draftTagsChanged`) keeps the author
 * here. The session has by then taken the draft without them, so the form
 * says what happened and the same button goes through the next time.
 */
export default function PuzzleDetailsStep() {
  const auth = useAuth();
  const session = useRequireComposeSession();
  useComposeConflictAlert();
  // The session ends before the screen does, on publishing and deleting. What
  // it last held stays drawn, so that the screen does not slide away blank.
  const [shown, setShown] = useState(session);
  if (session !== null && session !== shown) setShown(session);

  if (auth.status !== "loading" && !mayHaveUsername(auth)) {
    return (
      <Screen edges={["bottom"]} style={styles.offer}>
        <ComposeSignUpOffer />
      </Screen>
    );
  }
  return (
    <Screen edges={[]}>
      {shown !== null && <DetailsForm state={shown} />}
    </Screen>
  );
}

/** Where the composer's steps are in the root stack's route names. */
const COMPOSE_ROUTES = "practice/puzzle/compose/";
const NO_CHUNK_IDS: readonly string[] = [];

function DetailsForm({ state }: { state: ComposeState }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const navigation = useNavigation();
  const width = useContentWidth();
  const mounted = useMountedRef();
  const titleRef = useRef<TextInputInstance>(null);
  const descriptionRef = useRef<TextInputInstance>(null);
  const terms = useTermsGate(true);
  // The themes only: a chunk's title is another member's text, and this
  // screen, which has no way to report it, shows how many were chosen.
  const { themes } = usePositionTags(NO_CHUNK_IDS);
  const [busy, setBusy] = useState<"publish" | "delete" | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [problem, setProblem] = useState<PublishProblem | null>(null);
  const allowLeaving = usePreventRemove(busy !== null && !leaving);

  const { fen, solution, title, description, themeIds, chunkIds } =
    state.payload;
  const previewSolution = useMemo(
    () => solution.map(({ san, note }) => ({ san, note: note || null })),
    [solution],
  );

  const change = (changes: Parameters<typeof composeSession.update>[0]) => {
    composeSession.update(changes);
    setProblem(null);
  };
  const fail = (next: PublishProblem) => {
    setBusy(null);
    // The alert and the status line already ask about a conflict, and are
    // gone once it is settled; a third message here would outlive it.
    if (next.code === "draftConflict") return;
    setProblem(next);
    if (next.field === "title") titleRef.current?.focus();
    if (next.field === "description") descriptionRef.current?.focus();
  };

  /**
   * Takes the composer's screens off the stack: onto the published puzzle,
   * or onto the screen under them after a deletion.
   */
  const leave = (published: { id: string; title: string } | null) => {
    setLeaving(true);
    allowLeaving();
    const stack = navigation.getState();
    const routes = stack?.routes.slice(0, stack.index + 1) ?? [];
    const steps = Math.max(
      routes.filter(({ name }) => name.startsWith(COMPOSE_ROUTES)).length,
      1,
    );
    if (published === null && routes.length > steps) {
      router.dismiss(steps);
      return;
    }
    // One step stays to be replaced. After a deletion that is needed only
    // when nothing is under the steps, as when the app was opened on a link.
    if (steps > 1) router.dismiss(steps - 1);
    router.replace(
      published === null
        ? "/practice/puzzle"
        : { pathname: "/practice/puzzle/[id]", params: published },
    );
  };

  const publish = async () => {
    if (busy !== null || !terms.satisfied) return;
    const local = publishProblem(state);
    if (local !== null) {
      fail(local);
      return;
    }
    setBusy("publish");
    setProblem(null);
    const termsError = await terms.ensureAccepted();
    if (!mounted.current) return;
    if (termsError !== null) {
      fail({ field: null, code: termsError });
      return;
    }
    const result = await composeSession.publish();
    if (!mounted.current) return;
    if ("error" in result) {
      // Refused over the terms, the gate reads the version now in force.
      terms.onRefused(result.error);
      fail({ field: null, code: result.error });
      return;
    }
    postScreenNotice({ kind: "puzzlePublished" });
    leave({ id: result.positionId, title: title.trim() });
  };

  const discard = async () => {
    if (busy !== null) return;
    setBusy("delete");
    setProblem(null);
    const error = await composeSession.discard();
    if (!mounted.current) return;
    if (error !== null) {
      fail({ field: null, code: error });
      return;
    }
    postScreenNotice({ kind: "puzzleDraftDeleted" });
    leave(null);
  };

  const askToDiscard = () =>
    confirmDelete(
      t,
      {
        title: t("puzzleCompose.details.deleteConfirm.title"),
        message: t("puzzleCompose.details.deleteConfirm.message"),
        confirm: t("puzzleCompose.details.deleteConfirm.confirm"),
      },
      () => void discard(),
    );

  // The keys are listed at `composeErrorKey`.
  const problemText = problem && t(composeErrorKey(problem.code));
  const problemOf = (field: "title" | "description") =>
    problem?.field === field ? (problemText ?? undefined) : undefined;
  const formProblem =
    problem?.field === "title" || problem?.field === "description"
      ? null
      : problemText;

  const countOf = (ids: readonly string[]) =>
    ids.length === 0
      ? t("puzzleCompose.details.tagsNone")
      : t("puzzleCompose.details.tagsSelected", { count: ids.length });
  const onlyTheme =
    themeIds.length === 1
      ? themes.find((theme) => theme.id === themeIds[0])
      : undefined;
  const { references } = state;
  const dropped = references
    ? references.droppedThemeIds.length + references.droppedChunkIds.length
    : 0;
  const editable = busy === null;

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
      >
        <DraftStatusLine
          status={state.sync}
          errorMessage={
            state.errorCode ? t(composeErrorKey(state.errorCode)) : null
          }
          onRetry={() => void composeSession.flush()}
        />
        {/* The server's version of a draft, taken over in a conflict, may
            have no position yet: there is no board to preview then. */}
        {composePositionProblem(fen) === null && (
          <View style={styles.preview}>
            <SectionTitle>{t("puzzleCompose.details.preview")}</SectionTitle>
            <SolutionReplay
              fen={fen}
              solution={previewSolution}
              showMoveList
              maxSize={width - SIDE_PADDING * 2}
            />
          </View>
        )}
        <TextField
          ref={titleRef}
          label={t("puzzleCompose.details.titleLabel")}
          requirement={{
            kind: "required",
            text: t("account.setupUsername.required"),
          }}
          value={title}
          onChangeText={(text) => change({ title: text })}
          placeholder={t("puzzleCompose.details.titlePlaceholder")}
          maxLength={POSITION_TITLE_MAX_LENGTH}
          hint={problemOf("title")}
          error={problemOf("title") !== undefined}
          editable={editable}
          testID="compose-title"
        />
        <TextField
          ref={descriptionRef}
          label={t("puzzleCompose.details.descriptionLabel")}
          requirement={{
            kind: "optional",
            text: t("account.setupUsername.optional"),
          }}
          value={description}
          onChangeText={(text) => change({ description: text })}
          placeholder={t("puzzleCompose.details.descriptionPlaceholder")}
          maxLength={POSITION_DESCRIPTION_MAX_LENGTH}
          hint={problemOf("description")}
          error={problemOf("description") !== undefined}
          editable={editable}
          multiline
          textAlignVertical="top"
          style={styles.description}
          testID="compose-description"
        />
        <ListSection>
          <ListRow
            title={t("puzzleCompose.tags.themes")}
            value={onlyTheme?.label ?? countOf(themeIds)}
            onPress={() => router.push("/practice/puzzle/compose/themes")}
            disabled={!editable}
            testID="compose-themes"
          />
          <ListRow
            title={t("puzzleCompose.tags.chunks")}
            value={countOf(chunkIds)}
            onPress={() => router.push("/practice/puzzle/compose/chunks")}
            disabled={!editable}
            testID="compose-chunks"
          />
        </ListSection>
        {dropped > 0 && (
          <Text
            style={[styles.note, { color: colors.mutedForeground }]}
            testID="compose-dropped-tags"
          >
            {t("puzzleCompose.details.droppedTags", { count: dropped })}
          </Text>
        )}
        {references?.forkSource === "unavailable" && (
          <Text
            style={[styles.note, { color: colors.destructive }]}
            testID="compose-fork-unavailable"
          >
            {t("puzzleCompose.errors.forkSourceUnavailable")}
          </Text>
        )}
        {terms.status === "checking" ? (
          // Whether the terms are asked for decides where the rest goes, so
          // nothing that can be tapped is drawn there before that is known.
          <>
            <SkeletonText width="80%" lineHeight={NOTE_LINE_HEIGHT} />
            <SkeletonBlock height={48} />
          </>
        ) : (
          <>
            {terms.status === "required" && (
              <TermsAgreementField
                description={t("chunks.form.termsDescription")}
                agreed={terms.agreed}
                onChange={terms.setAgreed}
                style={styles.terms}
                testIDPrefix="compose-"
              />
            )}
            <Text style={[styles.note, { color: colors.mutedForeground }]}>
              {t("puzzleCompose.details.publishNote")}
            </Text>
            <Button
              title={t("puzzleCompose.details.deleteDraft")}
              variant="destructive"
              onPress={askToDiscard}
              loading={busy === "delete"}
              disabled={busy === "publish"}
              fullWidth
              testID="compose-delete"
            />
          </>
        )}
      </ScrollView>
      <BottomBar style={styles.bar}>
        {formProblem !== null && (
          <FormError message={formProblem} testID="compose-error" />
        )}
        <Button
          title={t("puzzleCompose.details.publish")}
          onPress={() => void publish()}
          loading={busy === "publish"}
          disabled={!terms.satisfied || busy === "delete"}
          size="lg"
          fullWidth
          testID="compose-publish"
        />
      </BottomBar>
    </>
  );
}

/** The form's side padding, which the preview's width is taken from. */
const SIDE_PADDING = spacing.lg;
const NOTE_LINE_HEIGHT = 20;

const styles = StyleSheet.create({
  offer: {
    padding: spacing.md,
  },
  content: {
    paddingHorizontal: SIDE_PADDING,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  preview: {
    gap: spacing.md,
  },
  description: {
    minHeight: 132,
  },
  terms: {
    gap: spacing.xs + 2,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: NOTE_LINE_HEIGHT,
  },
  bar: {
    gap: spacing.sm,
  },
});
