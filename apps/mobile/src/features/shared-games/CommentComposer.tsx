import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { COMMENT_MAX_LENGTH } from "@blindfold-chess/features/mobile-api";

import {
  BottomSheet,
  Button,
  FieldHeader,
  FormError,
  ListIcon,
  ListRow,
  ListSection,
  SwitchRow,
  TextField,
} from "../../components";
import { EXTERNAL_LINK_ICON } from "../../components/external-link-icon";
import { openWebPage } from "../../lib/web-pages";
import { feedbackColors, fontSize, spacing, useTheme } from "../../theme";
import { readTermsAcceptance } from "../account/terms-acceptance";
import type { CommentPly } from "./game-comment-thread";
import {
  createGameComment,
  editGameComment,
  gameCommentErrorKey,
  type GameComment,
} from "./game-comments-api";
import { acceptTerms, TERMS_REQUIRED_ERROR } from "./publish-api";

/**
 * What the sheet is opened for:
 * - `new` — a comment on a move or on the whole game (`ply: null`), under
 *   the heading `title` names it by;
 * - `reply` — an answer to `parent`, whose author's name is the heading;
 * - `edit` — a new text for the viewer's own `comment`;
 * - `own` — Edit and Delete for the viewer's own `comment`, the "⋯" of its
 *   line; Edit turns the same sheet into the form.
 */
export type ComposerIntent =
  | { readonly kind: "new"; readonly ply: CommentPly; readonly title: string }
  | {
      readonly kind: "reply";
      readonly parent: GameComment;
      readonly parentName: string;
    }
  | { readonly kind: "edit"; readonly comment: GameComment }
  | { readonly kind: "own"; readonly comment: GameComment };

/** Where the member stands with the terms of service. */
type TermsState =
  | { readonly kind: "checking" }
  | { readonly kind: "accepted" }
  | { readonly kind: "required"; readonly version: string };

type Props = {
  readonly gameId: string;
  /** What the sheet is open for; `null` while it is closed. */
  readonly intent: ComposerIntent | null;
  /** The sheet asks to be closed: set `intent` to `null`. */
  readonly onClose: () => void;
  /** A comment was posted or edited: put it in the list. */
  readonly onSaved: (comment: GameComment) => void;
  /**
   * Deletes the viewer's own comment once they confirmed; resolves to null
   * once it is gone (the sheet then closes), or to the error code.
   */
  readonly onDelete: (comment: GameComment) => Promise<string | null>;
};

/**
 * Comment Composer (コメントの入力): the one sheet a comment on a published
 * game is written in, for a new comment, a reply and an edit alike.
 *
 * @description
 * It is a `BottomSheet` with one multi-line field, not a screen of its own:
 * the comment is about the position on the board, which stays in sight
 * above the sheet, and a reply or an edit drawn by a part of its own would
 * let a fix reach only one of them. The sheet moves out of the keyboard's
 * way itself. A reply names whom it answers in its heading.
 *
 * The text may be up to `COMMENT_MAX_LENGTH` characters once trimmed, as on
 * the web; the field stops there and says how many are left. The button is
 * held from the tap until the answer, so a second tap never posts twice, and
 * a refusal (a word the server does not allow, a block, the terms) stays in
 * the sheet as a `FormError` with the text kept. The comment the server
 * answers is handed back (`onSaved`) and put in the list at once, without
 * waiting for the next reading; it is the viewer's own, shown "In review"
 * until checked.
 *
 * Writing puts text in front of other members, which a member may do only
 * under the current terms of service. The sheet reads the member's standing
 * the first time it opens (`GET /terms-acceptance`) and, when a newer
 * version is in force, asks for it under the field — a link to the terms and
 * a switch the button waits for — and records it (`POST /terms-acceptance`)
 * before sending. A refusal for the terms after that reads the standing
 * again.
 *
 * The viewer's own comment opens the same sheet from its "⋯" with Edit and
 * Delete. Delete asks first, because nothing takes it back and the replies
 * under it go with it; the sheet stays up behind the question.
 */
export function CommentComposer({
  gameId,
  intent,
  onClose,
  onSaved,
  onDelete,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();

  // What the sheet shows stays while it slides away after `intent` turns
  // null; a new opening starts from its own text.
  const [openedFor, setOpenedFor] = useState(intent);
  const [shown, setShown] = useState(intent);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (intent !== openedFor) {
    setOpenedFor(intent);
    if (intent) {
      setShown(intent);
      setText(intent.kind === "edit" ? intent.comment.body : "");
      setBusy(false);
      setProblem(null);
    }
  }

  const [terms, setTerms] = useState<TermsState>({ kind: "checking" });
  const [agreedToTerms, setAgreedToTerms] = useState(false);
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
    // Unreadable, the server decides: a refusal for the terms asks again.
    setTerms(
      "error" in answer || answer.accepted
        ? { kind: "accepted" }
        : { kind: "required", version: answer.currentVersion },
    );
  }, []);
  const termsRead = useRef(false);
  useEffect(() => {
    if (intent === null || termsRead.current) return;
    termsRead.current = true;
    void checkTerms();
  }, [intent, checkTerms]);

  const writing = shown !== null && shown.kind !== "own";
  const canSend =
    writing &&
    text.trim() !== "" &&
    terms.kind !== "checking" &&
    (terms.kind !== "required" || agreedToTerms);

  const fail = (code: string) => {
    // sharedGames.comments.errors.{inappropriate,termsRequired,blocked,
    // invalidBody,profileRequired,signedOut,forbidden,rateLimited,notFound,
    // offline,generic}
    setProblem(t(gameCommentErrorKey(code)));
    setBusy(false);
  };

  const send = async () => {
    if (!shown || busy || !canSend) return;
    setBusy(true);
    setProblem(null);
    if (terms.kind === "required") {
      const accepted = await acceptTerms(terms.version);
      if (!mounted.current) return;
      if ("error" in accepted) {
        if (accepted.error === "termsVersionMismatch") void checkTerms();
        fail(accepted.error);
        return;
      }
      setTerms({ kind: "accepted" });
    }
    const result =
      shown.kind === "edit"
        ? await editGameComment(gameId, shown.comment, text)
        : await createGameComment(
            gameId,
            shown.kind === "reply"
              ? { parentId: shown.parent.id }
              : { ply: shown.ply },
            text,
          );
    if (!mounted.current) return;
    if ("error" in result) {
      // The terms changed between the read and the send: ask for them now.
      if (result.error === TERMS_REQUIRED_ERROR) void checkTerms();
      fail(result.error);
      return;
    }
    setBusy(false);
    onSaved(result.comment);
    onClose();
  };

  const confirmDelete = (comment: GameComment) => {
    if (busy) return;
    Alert.alert(
      t("sharedGames.comments.deleteConfirm.title"),
      t("sharedGames.comments.deleteConfirm.message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("sharedGames.comments.deleteConfirm.confirm"),
          style: "destructive",
          onPress: () => {
            setBusy(true);
            setProblem(null);
            void onDelete(comment).then((code) => {
              if (!mounted.current) return;
              setBusy(false);
              if (code === null) onClose();
              else setProblem(t(gameCommentErrorKey(code)));
            });
          },
        },
      ],
    );
  };

  const title = !shown
    ? ""
    : shown.kind === "new"
      ? shown.title
      : shown.kind === "reply"
        ? t("sharedGames.comments.replyTo", { name: shown.parentName })
        : shown.kind === "edit"
          ? t("sharedGames.comments.composer.editTitle")
          : t("sharedGames.comments.ownActions");

  const remaining = COMMENT_MAX_LENGTH - text.trim().length;

  return (
    <BottomSheet
      visible={intent !== null}
      onClose={onClose}
      title={title}
      footer={
        writing ? (
          <Button
            title={
              shown.kind === "edit"
                ? t("sharedGames.comments.composer.save")
                : shown.kind === "reply"
                  ? t("sharedGames.comments.composer.replySubmit")
                  : t("sharedGames.comments.composer.submit")
            }
            onPress={() => void send()}
            disabled={!canSend}
            loading={busy || (terms.kind === "checking" && text.trim() !== "")}
            fullWidth
            testID="comment-composer-submit"
          />
        ) : undefined
      }
    >
      {shown?.kind === "own" ? (
        <View style={styles.form}>
          <ListSection>
            <ListRow
              title={t("sharedGames.comments.edit")}
              leading={<ListIcon ionicon="create-outline" />}
              onPress={() => {
                setShown({ kind: "edit", comment: shown.comment });
                setText(shown.comment.body);
                setProblem(null);
              }}
              disabled={busy}
              testID="comment-own-edit"
            />
            <ListRow
              title={t("sharedGames.comments.delete")}
              leading={
                <ListIcon ionicon="trash-outline" tint={feedbackColors.error} />
              }
              accessory="none"
              onPress={() => confirmDelete(shown.comment)}
              disabled={busy}
              testID="comment-own-delete"
            />
          </ListSection>
          {problem !== null && (
            <FormError message={problem} testID="comment-composer-error" />
          )}
        </View>
      ) : (
        <View style={styles.form}>
          <TextField
            label={t("sharedGames.comments.composer.label")}
            value={text}
            onChangeText={(value) => {
              setText(value);
              if (problem !== null) setProblem(null);
            }}
            placeholder={t("sharedGames.comments.composer.placeholder")}
            maxLength={COMMENT_MAX_LENGTH}
            hint={t("sharedGames.comments.composer.remaining", {
              count: Math.max(0, remaining),
            })}
            editable={!busy}
            multiline
            autoFocus
            textAlignVertical="top"
            style={styles.body}
            testID="comment-composer-body"
          />
          {terms.kind === "required" ? (
            <View style={styles.form}>
              <FieldHeader
                label={t("account.setupUsername.termsLabel")}
                requirement={{
                  kind: "required",
                  text: t("account.setupUsername.required"),
                }}
                description={t(
                  "sharedGames.comments.composer.termsDescription",
                )}
              />
              <Button
                title={t("account.setupUsername.termsLink")}
                onPress={() => openWebPage("/terms", i18n.language)}
                variant="ghost"
                size="sm"
                icon={EXTERNAL_LINK_ICON}
                style={styles.termsLink}
                testID="comment-read-terms"
              />
              <SwitchRow
                label={t("account.setupUsername.termsAgree")}
                value={agreedToTerms}
                onChange={setAgreedToTerms}
                testID="comment-agree-to-terms"
              />
            </View>
          ) : null}
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            {t("sharedGames.comments.composer.checkNote")}
          </Text>
          {problem !== null && (
            <FormError message={problem} testID="comment-composer-error" />
          )}
        </View>
      )}
    </BottomSheet>
  );
}

/** The field's minimum height: about four lines, growing with the text. */
const BODY_MIN_HEIGHT = 112;

const styles = StyleSheet.create({
  form: {
    gap: spacing.md,
  },
  body: {
    minHeight: BODY_MIN_HEIGHT,
  },
  termsLink: {
    alignSelf: "flex-start",
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
