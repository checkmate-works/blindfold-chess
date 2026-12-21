import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import type { TextInputInstance } from "react-native";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import {
  SHARED_GAME_DESCRIPTION_MAX_LENGTH,
  SHARED_GAME_TITLE_MAX_LENGTH,
} from "@blindfold-chess/features/mobile-api";

import {
  Button,
  FieldHeader,
  FormError,
  SkeletonBlock,
  SkeletonText,
  SwitchRow,
  TextField,
} from "../../components";
import { EXTERNAL_LINK_ICON } from "../../components/external-link-icon";
import { readTermsAcceptance } from "../account/terms-acceptance";
import { openWebPage } from "../../lib/web-pages";
import { fontSize, spacing, useTheme } from "../../theme";
import {
  acceptTerms,
  publishErrorKey,
  type SharedGameText,
  sharedGameTextProblem,
  TERMS_REQUIRED_ERROR,
} from "./publish-api";

/**
 * Where the member stands with the terms of service:
 * - `checking` — being read as the form opens;
 * - `accepted` — nothing to ask (or it could not be read: the server then
 *   decides, and a refusal for the terms turns this into `required`);
 * - `required` — a newer version than the member accepted is in force; the
 *   form asks for it, as registration does, before it sends anything.
 */
type TermsState =
  | { readonly kind: "checking" }
  | { readonly kind: "accepted" }
  | { readonly kind: "required"; readonly version: string };

type FormProblem = {
  /** `null`: no one field owns it (the request failed), the form's. */
  readonly field: "title" | "description" | null;
  readonly message: string;
};

/** The server's field codes, and the device's own, → the field they name. */
function fieldOf(code: string): FormProblem["field"] {
  if (code === "invalid_title" || code.startsWith("title")) return "title";
  if (code === "invalid_description" || code.startsWith("description"))
    return "description";
  return null;
}

/**
 * The publish form's fields and its submit button: a required title, an
 * optional description, and a note that other members see the game only
 * once its text has been checked (up to about ten minutes), so that a
 * player who looks for it at once does not take the wait for a failure.
 * Used to publish a saved game and to edit what was published.
 *
 * Publishing puts text in front of other members, which a member may do
 * only under the current terms of service. Every member accepted them on
 * registering, but a newer version may be in force since; the form reads
 * the member's standing as it opens (`GET /terms-acceptance`) and, when it
 * is behind, asks for it the way registration does — a link to the terms
 * and a switch the button waits for — and records it
 * (`POST /terms-acceptance`) before sending. The fields wait for that read
 * behind a skeleton of their own shape ({@link PublishGameFormSkeleton}),
 * so the terms do not push the button down when they turn up.
 *
 * The button is held from the tap until the answer (and, on success, while
 * the screen leaves), so a second tap never publishes the game twice.
 */
export function PublishGameForm({
  initial,
  submitTitle,
  onSubmit,
}: {
  readonly initial: SharedGameText;
  readonly submitTitle: string;
  /**
   * Sends the text; resolves to null once it was taken (the screen then
   * leaves), or to the error code.
   */
  readonly onSubmit: (text: SharedGameText) => Promise<string | null>;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description);
  const [terms, setTerms] = useState<TermsState>({ kind: "checking" });
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<FormProblem | null>(null);
  const descriptionRef = useRef<TextInputInstance>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const checkTerms = useCallback(async () => {
    const answer = await readTermsAcceptance();
    if (!mounted.current) return;
    setAgreedToTerms(false);
    setTerms(
      "error" in answer || answer.accepted
        ? { kind: "accepted" }
        : { kind: "required", version: answer.currentVersion },
    );
  }, []);
  useEffect(() => {
    void checkTerms();
  }, [checkTerms]);

  if (terms.kind === "checking") return <PublishGameFormSkeleton />;

  const titleProblem = problem?.field === "title" ? problem.message : null;
  const descriptionProblem =
    problem?.field === "description" ? problem.message : null;
  const formProblem = problem?.field === null ? problem.message : null;
  const canSubmit =
    title.trim() !== "" && (terms.kind !== "required" || agreedToTerms);

  const fail = (code: string) => {
    // sharedGames.publish.errors.{inappropriate,termsRequired,invalidTitle,
    // invalidDescription,profileRequired,signedOut,forbidden,rateLimited,
    // notFound,offline,generic}
    setProblem({ field: fieldOf(code), message: t(publishErrorKey(code)) });
    setBusy(false);
  };

  const handleSubmit = async () => {
    if (busy || !canSubmit) return;
    const text = { title, description };
    const local = sharedGameTextProblem(text);
    if (local) {
      // sharedGames.publish.problems.{titleRequired,titleTooLong,
      // descriptionTooLong}
      setProblem({
        field: fieldOf(local),
        message: t(`sharedGames.publish.problems.${local}`),
      });
      return;
    }
    setBusy(true);
    setProblem(null);
    if (terms.kind === "required") {
      const accepted = await acceptTerms(terms.version);
      if (!mounted.current) return;
      if ("error" in accepted) {
        // A version deployed since the form read it: show that one.
        if (accepted.error === "termsVersionMismatch") void checkTerms();
        fail(accepted.error);
        return;
      }
      setTerms({ kind: "accepted" });
    }
    const code = await onSubmit({ title, description });
    if (!mounted.current || code === null) return;
    // The terms changed between the read and the send: ask for them now.
    if (code === TERMS_REQUIRED_ERROR) void checkTerms();
    fail(code);
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
    >
      <TextField
        label={t("sharedGames.publish.titleLabel")}
        requirement={{
          kind: "required",
          text: t("account.setupUsername.required"),
        }}
        value={title}
        onChangeText={(text) => {
          setTitle(text);
          if (titleProblem !== null) setProblem(null);
        }}
        placeholder={t("sharedGames.publish.titlePlaceholder")}
        maxLength={SHARED_GAME_TITLE_MAX_LENGTH}
        hint={titleProblem ?? undefined}
        error={titleProblem !== null}
        editable={!busy}
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => descriptionRef.current?.focus()}
        testID="publish-title"
      />
      <TextField
        ref={descriptionRef}
        label={t("sharedGames.publish.descriptionLabel")}
        requirement={{
          kind: "optional",
          text: t("account.setupUsername.optional"),
        }}
        value={description}
        onChangeText={(text) => {
          setDescription(text);
          if (descriptionProblem !== null) setProblem(null);
        }}
        placeholder={t("sharedGames.publish.descriptionPlaceholder")}
        maxLength={SHARED_GAME_DESCRIPTION_MAX_LENGTH}
        hint={descriptionProblem ?? undefined}
        error={descriptionProblem !== null}
        editable={!busy}
        multiline
        textAlignVertical="top"
        style={styles.description}
        testID="publish-description"
      />
      {terms.kind === "required" ? (
        <View style={styles.field}>
          <FieldHeader
            label={t("account.setupUsername.termsLabel")}
            requirement={{
              kind: "required",
              text: t("account.setupUsername.required"),
            }}
            description={t("sharedGames.publish.termsDescription")}
          />
          <Button
            title={t("account.setupUsername.termsLink")}
            onPress={() => openWebPage("/terms", i18n.language)}
            variant="ghost"
            size="sm"
            icon={EXTERNAL_LINK_ICON}
            style={styles.termsLink}
            testID="publish-read-terms"
          />
          <SwitchRow
            label={t("account.setupUsername.termsAgree")}
            value={agreedToTerms}
            onChange={setAgreedToTerms}
            testID="publish-agree-to-terms"
          />
        </View>
      ) : null}
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        {t("sharedGames.publish.checkNote")}
      </Text>
      {formProblem !== null && (
        <FormError message={formProblem} testID="publish-error" />
      )}
      <Button
        title={submitTitle}
        onPress={() => void handleSubmit()}
        loading={busy}
        disabled={!canSubmit}
        size="lg"
        fullWidth
        testID="publish-submit"
      />
    </ScrollView>
  );
}

/**
 * Asks before withdrawing a published game, and calls `onConfirm` if the
 * player goes ahead. Withdrawing is asked first, unlike deleting a saved
 * game, because no Undo can take it back: the game leaves the shared games
 * and its likes are lost with it, and publishing it again starts a new
 * game with none.
 */
export function confirmSharedGameWithdrawal(
  t: TFunction,
  onConfirm: () => void,
): void {
  Alert.alert(
    t("sharedGames.publish.withdrawConfirm.title"),
    t("sharedGames.publish.withdrawConfirm.message"),
    [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("sharedGames.publish.withdrawConfirm.confirm"),
        style: "destructive",
        onPress: onConfirm,
      },
    ],
  );
}

/** The minimum height of the description field: about four lines. */
const DESCRIPTION_MIN_HEIGHT = 112;

/** The form's shape while it waits for what it starts from. */
export function PublishGameFormSkeleton() {
  return (
    <View style={styles.content}>
      <View style={styles.field}>
        <SkeletonText width="25%" lineHeight={22} />
        <SkeletonBlock height={46} />
      </View>
      <View style={styles.field}>
        <SkeletonText width="35%" lineHeight={22} />
        <SkeletonBlock height={DESCRIPTION_MIN_HEIGHT} />
      </View>
      <SkeletonText width="90%" lineHeight={20} />
      <SkeletonBlock height={52} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  field: {
    gap: spacing.xs + 2,
  },
  description: {
    minHeight: DESCRIPTION_MIN_HEIGHT,
  },
  termsLink: {
    alignSelf: "flex-start",
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
