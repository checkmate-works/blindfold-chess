import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { COMMENT_MAX_LENGTH } from "@blindfold-chess/features/mobile-api";

import { BottomSheet, Button, FormError, TextField } from "../../components";
import { fontSize, spacing, useTheme } from "../../theme";
import {
  commentErrorKey,
  postAnnouncementComment,
  type CommentErrorKey,
  type CommentReplyTarget,
} from "./announcement-comments-api";

/**
 * What the sheet writes: a comment under the announcement, or a reply to
 * one of its comments, whose author is named in the sheet's title.
 */
export type CommentComposeTarget =
  | { readonly kind: "comment" }
  | {
      readonly kind: "reply";
      readonly replyTo: CommentReplyTarget;
      /** The answered comment's author, as its row names them. */
      readonly name: string;
    };

type Props = {
  /** The announcement the comment goes under. */
  slug: string;
  /** Open while set. */
  target: CommentComposeTarget | null;
  onClose: () => void;
  /** The comment was stored: the list is read again to show it. */
  onPosted: () => void;
};

/** The field's height before it grows with the text: about four lines. */
const BODY_MIN_HEIGHT = 96;

/**
 * Comment Composer (お知らせのコメント投稿): the sheet in which a member
 * writes a comment under an announcement, or a reply to one.
 *
 * @description
 * Text only, as the server takes it from the app: the web's attachments
 * (images, games, positions) pass no content check and the app shows none.
 * The text is checked on the device as on the server (required, at most
 * 2000 characters once trimmed) so a long text is said to be long without a
 * round trip and without being cut where the member cannot see; the field
 * has no `maxLength` for that reason, as the report form's details. Every
 * other refusal (a blocked word, the terms, a block, a rate limit, the
 * comment answered being gone) comes from the server and is shown in a
 * `FormError` above the button, with the text kept so it can be changed.
 *
 * The send button is the sheet's footer, outside the scrolling body, so it
 * takes the first tap while the keyboard is still up. A send is never
 * repeated on its own: a failure after the comment was stored would store
 * it twice, so the list is read again on any outcome but a refusal before
 * the member sends it again.
 *
 * The draft is kept while the screen is open, apart per target, so closing
 * the sheet by mistake loses nothing; it is cleared once its comment is
 * stored.
 */
export function CommentComposerSheet({
  slug,
  target,
  onClose,
  onPosted,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<CommentErrorKey | null>(null);
  // The target stays drawn while the sheet slides away after it is unset.
  const [shown, setShown] = useState<CommentComposeTarget | null>(target);
  if (target !== null && target !== shown) {
    setShown(target);
    setError(null);
  }

  const key = shown ? draftKey(shown) : "";
  const draft = drafts[key] ?? "";
  const trimmed = draft.trim();
  const tooLong = trimmed.length > COMMENT_MAX_LENGTH;

  const send = async () => {
    if (!shown || sending || trimmed === "") return;
    if (tooLong) {
      setError(commentErrorKey("contentTooLong"));
      return;
    }
    // The error box goes as the attempt starts, so a repeated failure is
    // announced again when it comes back.
    setError(null);
    setSending(true);
    const result = await postAnnouncementComment(
      slug,
      i18n.language,
      trimmed,
      shown.kind === "reply" ? shown.replyTo : undefined,
    );
    setSending(false);
    if ("error" in result) {
      setError(commentErrorKey(result.error));
      // The comment may have been stored though the answer was lost.
      if (!REFUSED_BEFORE_STORING.has(result.error)) onPosted();
      return;
    }
    setDrafts((all) => ({ ...all, [key]: "" }));
    onPosted();
    onClose();
  };

  return (
    <BottomSheet
      visible={target !== null}
      onClose={onClose}
      title={
        shown?.kind === "reply"
          ? t("announcements.comments.replyTitle", { name: shown.name })
          : t("announcements.comments.writeTitle")
      }
      footer={
        <Button
          title={t("announcements.comments.submit")}
          onPress={() => void send()}
          disabled={trimmed === ""}
          loading={sending}
          fullWidth
          testID="comment-submit"
        />
      }
    >
      <View style={styles.form}>
        <TextField
          label={t("announcements.comments.bodyLabel")}
          value={draft}
          onChangeText={(text) => {
            setDrafts((all) => ({ ...all, [key]: text }));
            setError(null);
          }}
          multiline
          autoFocus
          textAlignVertical="top"
          style={styles.body}
          error={tooLong}
          hint={
            tooLong
              ? t("announcements.comments.errors.contentTooLong")
              : undefined
          }
          testID="comment-body"
        />
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          {t("announcements.comments.publicNote")}
        </Text>
        {error && !tooLong && (
          <FormError message={t(error)} testID="comment-error" />
        )}
      </View>
    </BottomSheet>
  );
}

/** Where a target's draft is kept: one per comment answered, one for a new comment. */
function draftKey(target: CommentComposeTarget): string {
  return target.kind === "reply" ? target.replyTo.commentId : "";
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
