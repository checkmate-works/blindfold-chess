import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { COMMENT_MAX_LENGTH } from "@blindfold-chess/features/mobile-api";

import {
  BottomSheet,
  Button,
  FormError,
  SwitchRow,
  TextField,
} from "../../components";
import { OwnContentActions } from "../../components/OwnContentActions";
import { confirmDelete } from "../../lib/confirm-delete";
import { fontSize, spacing, useTheme } from "../../theme";
import { TermsAgreementField } from "../account/TermsAgreementField";
import { TERMS_REQUIRED_ERROR } from "../shared-games/publish-api";
import { useTermsGate } from "../shared-games/use-terms-gate";
import {
  commentErrorKey,
  deleteTopicComment,
  editTopicComment,
  postTopicComment,
  type CommentReplyTarget,
  type CommentTopic,
  type TopicComment,
} from "./topic-comments-api";

/**
 * What the sheet is open for: a comment under the topic; a reply to one of
 * its comments, whose author is named in the sheet's title; the viewer's own
 * comment's "⋯" (Edit and Delete); or the edit itself, which Edit leads to.
 */
export type CommentComposeTarget =
  | { readonly kind: "comment" }
  | {
      readonly kind: "reply";
      readonly replyTo: CommentReplyTarget;
      /** The answered comment's author, as its row names them. */
      readonly name: string;
    }
  | { readonly kind: "own"; readonly comment: TopicComment }
  | { readonly kind: "edit"; readonly comment: TopicComment };

type Props = {
  /** The topic the comment is under. */
  topic: CommentTopic;
  /** Open while set. */
  target: CommentComposeTarget | null;
  onClose: () => void;
  /** A comment was stored, changed or deleted: the list is read again. */
  onChanged: () => void;
};

/** The field's height before it grows with the text: about four lines. */
const BODY_MIN_HEIGHT = 96;

/**
 * Topic Comment Composer (コメントの入力): the one sheet a comment of a topic
 * is written in, for a new comment, a reply and an edit alike, and where
 * the viewer's own comment is deleted.
 *
 * @description
 * Text only, as the server takes it from the app: posting the web's
 * attachments (images, games, positions) stays on the web. The text is
 * checked on the device as on the server (required, at most 2000 characters
 * once trimmed) so a long text is said to be long without a round trip and
 * without being cut where the member cannot see; the field has no
 * `maxLength` for that reason, as the report form's details. Every other
 * refusal (a blocked word, the terms, a block, a rate limit, the comment
 * answered or edited being gone) comes from the server and is shown in a
 * `FormError`, with the text kept so it can be changed.
 *
 * Writing puts text in front of other members, which a member may do only
 * under the current terms of service. The sheet reads the member's standing
 * the first time it opens and, when a newer version is in force, asks for
 * it under the field (a link to the terms and a switch the button waits
 * for) and records it before sending, as the published games' composer
 * does. A refusal for the terms after that reads the standing again.
 *
 * The send button is the sheet's footer, outside the scrolling body, so it
 * takes the first tap while the keyboard is still up. A send is never
 * repeated on its own: a failure after the comment was stored would store
 * it twice, so the list is read again on any outcome but a refusal before
 * the member sends it again.
 *
 * The viewer's own comment opens the same sheet from its "⋯" with Edit and
 * Delete. Edit turns the sheet into the field with the comment's text; an
 * edited text is checked again before other members see it. Delete asks
 * first, because nothing takes it back and the replies under it go with it;
 * the sheet stays up behind the question.
 *
 * Under a puzzle the sheet also asks, with a switch, whether the comment
 * contains the solution; others then see it covered (`SpoilerCover`). An
 * edit starts from the comment's own mark.
 *
 * A draft is kept while the screen is open, apart per target, so closing
 * the sheet by mistake loses nothing; it is cleared once its comment is
 * stored.
 */
export function TopicCommentComposerSheet({
  topic,
  target,
  onClose,
  onChanged,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  const [spoilers, setSpoilers] = useState<Readonly<Record<string, boolean>>>(
    {},
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What the sheet shows stays drawn while it slides away after `target`
  // is unset; Edit replaces it without the screen's doing.
  const [openedFor, setOpenedFor] = useState(target);
  const [shown, setShown] = useState(target);
  if (target !== openedFor) {
    setOpenedFor(target);
    if (target !== null) {
      setShown(target);
      setError(null);
    }
  }

  const key = shown ? draftKey(shown) : "";
  const draft =
    drafts[key] ?? (shown?.kind === "edit" ? shown.comment.body : "");
  const spoiler =
    spoilers[key] ??
    (shown?.kind === "edit" ? shown.comment.spoiler === true : false);
  const trimmed = draft.trim();
  const tooLong = trimmed.length > COMMENT_MAX_LENGTH;
  const writing = shown !== null && shown.kind !== "own";
  const terms = useTermsGate(target !== null);
  const canSend = trimmed !== "" && terms.satisfied;

  const send = async () => {
    if (!shown || shown.kind === "own" || busy || !canSend) return;
    if (tooLong) {
      setError(t(commentErrorKey("contentTooLong")));
      return;
    }
    // The error box goes as the attempt starts, so a repeated failure is
    // announced again when it comes back.
    setError(null);
    setBusy(true);
    const termsError = await terms.ensureAccepted();
    if (termsError !== null) {
      setBusy(false);
      setError(
        t(
          commentErrorKey(
            termsError === "termsVersionMismatch"
              ? "termsAcceptanceRequired"
              : termsError,
          ),
        ),
      );
      return;
    }
    const result =
      shown.kind === "edit"
        ? await editTopicComment(topic, shown.comment.id, trimmed, spoiler)
        : await postTopicComment(
            topic,
            trimmed,
            shown.kind === "reply" ? shown.replyTo : undefined,
            spoiler,
          );
    setBusy(false);
    if ("error" in result) {
      if (result.error === "termsAcceptanceRequired") {
        terms.onRefused(TERMS_REQUIRED_ERROR);
      }
      // topicComments.errors.{contentTooLong,inappropriateContent,
      // termsAcceptanceRequired,blocked,repliesDisabled,followRequired,
      // rateLimited,commentNotFound,notFound,offline,generic}
      setError(t(commentErrorKey(result.error)));
      // The comment may have been stored though the answer was lost.
      if (!REFUSED_BEFORE_STORING.has(result.error)) onChanged();
      return;
    }
    setDrafts((all) => without(all, key));
    setSpoilers((all) => without(all, key));
    onChanged();
    onClose();
  };

  const askToDelete = (comment: TopicComment) => {
    if (busy) return;
    confirmDelete(
      t,
      {
        title: t("topicComments.deleteConfirm.title"),
        message: t("topicComments.deleteConfirm.message"),
        confirm: t("topicComments.deleteConfirm.confirm"),
      },
      () => {
        setBusy(true);
        setError(null);
        void deleteTopicComment(topic, comment.id).then((result) => {
          setBusy(false);
          if ("error" in result) {
            setError(
              result.error === "offline"
                ? t("topicComments.errors.offline")
                : t("topicComments.deleteFailed"),
            );
            return;
          }
          onChanged();
          onClose();
        });
      },
    );
  };

  const title = !shown
    ? ""
    : shown.kind === "reply"
      ? t("topicComments.replyTitle", { name: shown.name })
      : shown.kind === "edit"
        ? t("topicComments.editTitle")
        : shown.kind === "own"
          ? t("topicComments.ownActions")
          : t("topicComments.writeTitle");

  return (
    <BottomSheet
      visible={target !== null}
      onClose={onClose}
      title={title}
      footer={
        writing ? (
          <Button
            title={
              shown.kind === "edit"
                ? t("topicComments.save")
                : t("topicComments.submit")
            }
            onPress={() => void send()}
            disabled={!canSend}
            loading={busy || (terms.status === "checking" && trimmed !== "")}
            fullWidth
            testID="comment-submit"
          />
        ) : undefined
      }
    >
      {shown?.kind === "own" ? (
        <OwnContentActions
          editLabel={t("topicComments.edit")}
          deleteLabel={t("topicComments.delete")}
          onEdit={() => {
            setShown({ kind: "edit", comment: shown.comment });
            setError(null);
          }}
          onDelete={() => askToDelete(shown.comment)}
          busy={busy}
          error={error}
          testIDPrefix="comment-own"
          errorTestID="comment-error"
        />
      ) : (
        <View style={styles.form}>
          <TextField
            label={t("topicComments.bodyLabel")}
            value={draft}
            onChangeText={(text) => {
              setDrafts((all) => ({ ...all, [key]: text }));
              setError(null);
            }}
            editable={!busy}
            multiline
            autoFocus
            textAlignVertical="top"
            style={styles.body}
            error={tooLong}
            hint={
              tooLong ? t("topicComments.errors.contentTooLong") : undefined
            }
            testID="comment-body"
          />
          {topic.hasSpoilers ? (
            <SwitchRow
              label={t("topicComments.spoiler.toggle")}
              value={spoiler}
              onChange={(value) => {
                if (!busy) setSpoilers((all) => ({ ...all, [key]: value }));
              }}
              testID="comment-spoiler"
            />
          ) : null}
          {terms.status === "required" ? (
            <TermsAgreementField
              description={t("topicComments.termsDescription")}
              agreed={terms.agreed}
              onChange={terms.setAgreed}
              style={styles.form}
              testIDPrefix="comment-"
            />
          ) : null}
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            {t("topicComments.publicNote")}
          </Text>
          {error !== null && !tooLong && (
            <FormError message={error} testID="comment-error" />
          )}
        </View>
      )}
    </BottomSheet>
  );
}

/**
 * Where a target's draft is kept: one per comment answered, one per comment
 * edited, one for a new comment. The screen keeps one sheet per topic, so
 * the topic is not part of the key.
 */
function draftKey(target: CommentComposeTarget): string {
  switch (target.kind) {
    case "reply":
      return `reply:${target.replyTo.commentId}`;
    case "edit":
    case "own":
      return `edit:${target.comment.id}`;
    case "comment":
      return "";
  }
}

/** `all` with nothing kept under `key`: its comment was stored. */
function without<T>(
  all: Readonly<Record<string, T>>,
  key: string,
): Readonly<Record<string, T>> {
  const { [key]: _stored, ...rest } = all;
  return rest;
}

/**
 * Refusals the server gives before anything is stored. Any other failure
 * (no answer, a 503) may follow a stored comment, so the list is read again.
 */
const REFUSED_BEFORE_STORING: ReadonlySet<string> = new Set([
  "contentRequired",
  "contentTooLong",
  "inappropriateContent",
  "termsAcceptanceRequired",
  "blocked",
  "repliesDisabled",
  "followRequired",
  "rateLimited",
  "commentNotFound",
  "notFound",
  "invalidInput",
  "profileRequired",
  "banned",
  "signedOut",
  "unavailable",
]);

const styles = StyleSheet.create({
  form: {
    gap: spacing.md,
  },
  body: {
    minHeight: BODY_MIN_HEIGHT,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
