import { useMemo, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import type { TextInputInstance } from "react-native";
import { useNavigation, usePreventRemove, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  countDroppedTags,
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
  type PositionDraftKind,
} from "@blindfold-chess/features/position-draft";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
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
} from "../../components";
import { TermsAgreementField } from "../account/TermsAgreementField";
import { COMPOSE_KINDS } from "./compose-kinds";
import type { ComposeState } from "./compose-session";
import {
  composeErrorKey,
  composePositionProblem,
  publishedProblemError,
  publishProblem,
  type PublishProblem,
} from "./compose-validation";
import { ComposeSignUpOffer } from "./ComposeSignUpOffer";
import { ComposeStatusLine } from "./ComposeStatusLine";
import {
  composeSessions,
  useComposeConflictAlert,
  useRequireComposeSession,
} from "./use-compose-session";
import { usePositionTags } from "./use-position-tags";
import { SolutionReplay } from "../puzzle/components/SolutionReplay";
import { useTermsGate } from "../shared-games/use-terms-gate";
import { useContentWidth } from "../../layout";
import { confirmDelete } from "../../lib/confirm-delete";
import { useMountedRef } from "../../lib/use-mounted-ref";
import { postScreenNotice } from "../../navigation/screen-notice";
import { fontSize, spacing, useTheme } from "../../theme";

/**
 * Problem Details (問題の仕上げ): the last of the steps that write a problem.
 * Its title, description and tags, and Publish.
 *
 * @description
 * **The top of the screen is the preview.** It is the very `SolutionReplay`
 * a solver is shown afterwards, with the moves and the author's notes; a
 * position-memory problem has no moves, which leaves the board, seen from the
 * side it will be remembered from. It shares a screen with the last fields,
 * on the web too, so that the author checks the problem where they publish
 * it and has a screen fewer to walk through.
 *
 * **Publishing asks for two things**, as writing a chunk or an article does,
 * and the server refuses without either (403). One is an account with a
 * username (`mayHaveUsername`): without it the offer to get one stands in
 * place of the form. The other is agreeing to the current terms
 * (`useTermsGate`), asked here and not on the first step because a draft is
 * kept without it.
 *
 * **Publishing takes the steps off the stack** and puts the problem's
 * own page in their place, with a notice there. Back then leads to the
 * screen the composer was opened from, never to an emptied form. The steps
 * are counted rather than taken from the kind, and the screen cannot be left
 * while a request is out: otherwise the count would take other screens away
 * with them, or a step would stay behind with no problem to show.
 *
 * A refusal over tags deleted meanwhile (`draftTagsChanged`) keeps the author
 * here. The session has by then taken the draft without them, so the form
 * says what happened and the same button goes through the next time.
 */
export function ComposeDetailsScreen({ kind }: { kind: PositionDraftKind }) {
  const auth = useAuth();
  const session = useRequireComposeSession(kind);
  useComposeConflictAlert(kind);
  // The session ends before the screen does, on publishing and deleting. What
  // it last held stays drawn, so that the screen does not slide away blank.
  const [shown, setShown] = useState(session);
  if (session !== null && session !== shown) setShown(session);

  if (auth.status !== "loading" && !mayHaveUsername(auth)) {
    return (
      <Screen edges={["bottom"]} style={styles.offer}>
        <ComposeSignUpOffer kind={kind} />
      </Screen>
    );
  }
  return (
    <Screen edges={[]}>
      {shown !== null && <DetailsForm state={shown} />}
    </Screen>
  );
}

const NO_CHUNK_IDS: readonly string[] = [];

/**
 * The form itself, for a problem being written (`ComposeDetailsScreen`) and
 * for a published one being edited (`EditProblemScreen`, whose TSDoc says why
 * the two are laid out differently).
 *
 * For a published problem the button saves the changes and the screen closes
 * onto the problem's page it was opened from. The terms are asked for as
 * before, since the server wants the current ones agreed to for an update
 * too. The button stays off until something has changed: such a save would
 * change nothing and only count against the author's rate limit. The note says
 * that the published problem is replaced, and there is no "Delete draft":
 * there is no draft, and deleting the problem itself is on its page, which a
 * second button in the form would only repeat.
 *
 * Leaving a published problem with changes asks first. They are in the
 * session's memory and nowhere else: an edit is not saved by itself, neither
 * as a draft nor on the device, so leaving loses it for good, and what cannot
 * be taken back is what the app asks about beforehand (the article editor
 * does the same). With nothing changed there is nothing to lose and no
 * question.
 */
export function DetailsForm({ state }: { state: ComposeState }) {
  // Keys here:
  // puzzleCompose.details.{titlePlaceholder,publishNote,deleteMessage},
  // memoryCompose.details.{titlePlaceholder,publishNote,deleteMessage}
  const { words, routes, hasSolution } = COMPOSE_KINDS[state.kind];
  const { target } = state;
  const unchanged = target !== null && !target.changed;
  const session = composeSessions[state.kind];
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
  const allowLeaving = usePreventRemove(
    (busy !== null || target?.changed === true) && !leaving,
    ({ repeat }) => {
      // The request under way settles what becomes of the changes.
      if (busy !== null) return;
      Alert.alert(
        t("positionCompose.edit.discardConfirm.title"),
        t("positionCompose.edit.discardConfirm.message"),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("positionCompose.edit.discardConfirm.confirm"),
            style: "destructive",
            onPress: () => {
              setLeaving(true);
              repeat();
            },
          },
        ],
      );
    },
  );

  const { fen, solution, title, description, themeIds, chunkIds } =
    state.payload;
  const previewSolution = useMemo(
    () => solution.map(({ san, note }) => ({ san, note: note || null })),
    [solution],
  );

  const change = (changes: Parameters<typeof session.update>[0]) => {
    session.update(changes);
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
   * Takes the composer's screens off the stack. `under` closes onto the
   * screen under them; without it, or when nothing is under them (the app was
   * opened on a link), `page` takes their place: a problem's page, or the
   * list for `null`.
   */
  const leave = ({
    under,
    page,
  }: {
    readonly under: boolean;
    readonly page: { id: string; title: string } | null;
  }) => {
    setLeaving(true);
    allowLeaving();
    const stack = navigation.getState();
    const opened = stack?.routes.slice(0, stack.index + 1) ?? [];
    const steps = Math.max(
      // A route's name in the stack has no slash before it.
      opened.filter(({ name }) => `/${name}`.startsWith(`${routes.compose}/`))
        .length,
      1,
    );
    if (under && opened.length > steps) {
      router.dismiss(steps);
      return;
    }
    // One step stays to be replaced.
    if (steps > 1) router.dismiss(steps - 1);
    router.replace(
      page === null ? routes.list : { pathname: routes.detail, params: page },
    );
  };

  const publish = async () => {
    if (busy !== null || !terms.satisfied || unchanged) return;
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
    const result = await session.publish();
    if (!mounted.current) return;
    if ("error" in result) {
      // Refused over the terms, the gate reads the version now in force.
      terms.onRefused(result.error);
      fail({ field: null, code: result.error });
      return;
    }
    postScreenNotice({
      kind: target === null ? "positionPublished" : "positionUpdated",
      as: state.kind,
    });
    leave({
      under: target !== null,
      page: { id: result.positionId, title: title.trim() },
    });
  };

  const discard = async () => {
    if (busy !== null) return;
    setBusy("delete");
    setProblem(null);
    const error = await session.discard();
    if (!mounted.current) return;
    if (error !== null) {
      fail({ field: null, code: error });
      return;
    }
    postScreenNotice({ kind: "positionDraftDeleted" });
    leave({ under: true, page: null });
  };

  const askToDiscard = () =>
    confirmDelete(
      t,
      {
        title: t("positionCompose.details.deleteConfirm.title"),
        message: t(`${words}.details.deleteMessage`),
        confirm: t("positionCompose.details.deleteConfirm.confirm"),
      },
      () => void discard(),
    );

  // The keys are listed at `composeErrorKey`.
  const problemText =
    problem &&
    t(
      composeErrorKey(
        target === null ? problem.code : publishedProblemError(problem.code),
      ),
    );
  const problemOf = (field: "title" | "description") =>
    problem?.field === field ? (problemText ?? undefined) : undefined;
  const formProblem =
    problem?.field === "title" || problem?.field === "description"
      ? null
      : problemText;

  const countOf = (ids: readonly string[]) =>
    ids.length === 0
      ? t("positionCompose.details.tagsNone")
      : t("positionCompose.details.tagsSelected", { count: ids.length });
  const onlyTheme =
    themeIds.length === 1
      ? themes.find((theme) => theme.id === themeIds[0])
      : undefined;
  const { references } = state;
  const dropped = references ? countDroppedTags(references) : 0;
  const editable = busy === null;

  // The server's version of a draft, taken over in a conflict, may have no
  // position yet, and a position being edited may be left half set up: there
  // is no board to preview then.
  const preview = composePositionProblem(state.kind, fen) === null && (
    <View style={styles.preview}>
      <SectionTitle>{t("positionCompose.details.preview")}</SectionTitle>
      <SolutionReplay
        fen={fen}
        solution={previewSolution}
        showMoveList
        maxSize={width - SIDE_PADDING * 2}
      />
    </View>
  );
  // What keeps an edit from being saved, on the row that leads to it.
  const invalid = target === null ? null : publishProblem(state);
  const partProblem = (field: "position" | "solution") =>
    invalid?.field === field ? t(composeErrorKey(invalid.code)) : undefined;

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
      >
        <ComposeStatusLine state={state} />
        {target === null && preview}
        <TextField
          ref={titleRef}
          label={t("positionCompose.details.titleLabel")}
          requirement={{
            kind: "required",
            text: t("account.setupUsername.required"),
          }}
          value={title}
          onChangeText={(text) => change({ title: text })}
          placeholder={t(`${words}.details.titlePlaceholder`)}
          maxLength={POSITION_TITLE_MAX_LENGTH}
          hint={problemOf("title")}
          error={problemOf("title") !== undefined}
          editable={editable}
          testID="compose-title"
        />
        <TextField
          ref={descriptionRef}
          label={t("positionCompose.details.descriptionLabel")}
          requirement={{
            kind: "optional",
            text: t("account.setupUsername.optional"),
          }}
          value={description}
          onChangeText={(text) => change({ description: text })}
          placeholder={t("positionCompose.details.descriptionPlaceholder")}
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
            title={t("positionCompose.tags.themes")}
            value={onlyTheme?.label ?? countOf(themeIds)}
            onPress={() => router.push(`${routes.compose}/themes`)}
            disabled={!editable}
            testID="compose-themes"
          />
          <ListRow
            title={t("positionCompose.tags.chunks")}
            value={countOf(chunkIds)}
            onPress={() => router.push(`${routes.compose}/chunks`)}
            disabled={!editable}
            testID="compose-chunks"
          />
        </ListSection>
        {target !== null && (
          <>
            <ListSection>
              <ListRow
                title={t("positionCompose.edit.position")}
                subtitle={partProblem("position")}
                onPress={() =>
                  router.push({
                    pathname: `${routes.compose}/position`,
                    params: { edit: target.positionId },
                  })
                }
                disabled={!editable}
                testID="compose-edit-position"
              />
              {hasSolution && (
                <ListRow
                  title={t("puzzleCompose.edit.solution")}
                  subtitle={partProblem("solution")}
                  onPress={() => router.push(`${routes.compose}/solution`)}
                  disabled={!editable}
                  testID="compose-edit-solution"
                />
              )}
            </ListSection>
            {preview}
          </>
        )}
        {dropped > 0 && (
          <Text
            style={[styles.note, { color: colors.mutedForeground }]}
            testID="compose-dropped-tags"
          >
            {t("positionCompose.details.droppedTags", { count: dropped })}
          </Text>
        )}
        {references?.forkSource === "unavailable" && (
          <Text
            style={[styles.note, { color: colors.destructive }]}
            testID="compose-fork-unavailable"
          >
            {t("positionCompose.errors.forkSourceUnavailable")}
          </Text>
        )}
        {terms.status === "checking" ? (
          // Whether the terms are asked for decides where the rest goes, so
          // nothing that can be tapped is drawn there before that is known.
          <>
            <SkeletonText width="80%" lineHeight={NOTE_LINE_HEIGHT} />
            {target === null && <SkeletonBlock height={48} />}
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
              {target === null
                ? t(`${words}.details.publishNote`)
                : t("positionCompose.details.editNote")}
            </Text>
            {target === null && (
              <Button
                title={t("positionCompose.details.deleteDraft")}
                variant="destructive"
                onPress={askToDiscard}
                loading={busy === "delete"}
                disabled={busy === "publish"}
                fullWidth
                testID="compose-delete"
              />
            )}
          </>
        )}
      </ScrollView>
      <BottomBar style={styles.bar}>
        {formProblem !== null && (
          <FormError message={formProblem} testID="compose-error" />
        )}
        <Button
          title={
            target === null
              ? t("positionCompose.details.publish")
              : t("positionCompose.details.saveChanges")
          }
          onPress={() => void publish()}
          loading={busy === "publish"}
          disabled={!terms.satisfied || unchanged || busy === "delete"}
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
