import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  COMMENT_MAX_LENGTH,
  MOBILE_REPLY_PERMISSIONS,
} from "@blindfold-chess/features/mobile-api";

import {
  BottomSheet,
  Button,
  FormError,
  ListIcon,
  ListRow,
  ListSection,
  OptionsField,
  TextField,
} from "../../components";
import { feedbackColors, fontSize, spacing, useTheme } from "../../theme";
import { TermsAgreementField } from "../account/TermsAgreementField";
import { TERMS_REQUIRED_ERROR } from "../shared-games/publish-api";
import { useTermsGate } from "../shared-games/use-terms-gate";
import { OpeningRatingField } from "./OpeningRating";
import {
  createTopicPost,
  deleteTopicPost,
  editTopicPost,
  topicPostErrorKey,
  type ReplyPermission,
  type TopicKind,
  type TopicPost,
} from "./topics-api";

/**
 * What the sheet is open for: a new post under a topic (named in the
 * title); the viewer's own post's "⋯" (Edit and Delete); or the edit
 * itself, which Edit leads to.
 */
export type PostComposeTarget =
  | {
      readonly kind: "new";
      readonly topicKind: TopicKind;
      readonly topicKey: string;
      /** The square or the opening's name, for the title. */
      readonly topicLabel: string;
    }
  | { readonly kind: "own"; readonly post: TopicPost }
  | { readonly kind: "edit"; readonly post: TopicPost };

type Props = {
  /** Open while set. */
  target: PostComposeTarget | null;
  onClose: () => void;
  /** A post was stored or changed: the screen reads again. */
  onChanged: () => void;
  /** The viewer's post was deleted. */
  onDeleted: (post: TopicPost) => void;
};

type Draft = {
  readonly body: string;
  readonly replyPermission: ReplyPermission;
  readonly preference: number | null;
  readonly proficiency: number | null;
};

const EMPTY_DRAFT: Draft = {
  body: "",
  replyPermission: "everyone",
  preference: null,
  proficiency: null,
};

/** The field's height before it grows with the text: about four lines. */
const BODY_MIN_HEIGHT = 96;

/**
 * Topic Post Composer (トピックの投稿の入力): the sheet a post under a square
 * or an opening is written and edited in, and where the viewer's own post is
 * deleted.
 *
 * @description
 * A new post is its text, who may reply (everyone, the author's followers,
 * nobody: the web's three) and, under an opening, two optional ratings from
 * 1 to 5. Text only: the web's attachments stay on the web. The rules are
 * the server's, which runs the web's own create path: text of at most 2000
 * characters once trimmed, required under a square, and under an opening
 * required unless a rating is given. The length and the emptiness are
 * checked here too, so neither costs a round trip; every other refusal (a
 * blocked word, the terms, the rate limit, which under an opening is a
 * number of posts per member in a period) comes back as words in a
 * `FormError`, with the draft kept.
 *
 * Editing changes the text only, as on the web: the ratings and the reply
 * setting stay as written, and a post that was only a rating has to be
 * given text to be saved. The edited text is checked again before other
 * members see it.
 *
 * The terms of service are asked for as in the comment composer
 * (`useTermsGate`): a newer version in force is agreed to under the field
 * and recorded before sending.
 *
 * Delete asks first, because nothing takes it back and the replies under
 * the post go with it. The draft of a new post is kept while the screen is
 * open, so closing the sheet by mistake loses nothing.
 */
export function TopicPostComposerSheet({
  target,
  onClose,
  onChanged,
  onDeleted,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [newDraft, setNewDraft] = useState<Draft>(EMPTY_DRAFT);
  const [edits, setEdits] = useState<Readonly<Record<string, string>>>({});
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
  const terms = useTermsGate(target !== null);

  const isOpening =
    shown?.kind === "new"
      ? shown.topicKind === "openings"
      : shown?.post.topicKind === "openings";
  const body =
    shown === null
      ? ""
      : shown.kind === "new"
        ? newDraft.body
        : (edits[shown.post.id] ?? shown.post.body);
  const trimmed = body.trim();
  const tooLong = trimmed.length > COMMENT_MAX_LENGTH;
  const rated =
    shown?.kind === "new" &&
    isOpening &&
    (newDraft.preference !== null || newDraft.proficiency !== null);
  const canSend = (trimmed !== "" || rated) && terms.satisfied;

  const send = async () => {
    if (!shown || shown.kind === "own" || busy || !canSend) return;
    if (tooLong) {
      setError(t(topicPostErrorKey("contentTooLong")));
      return;
    }
    setError(null);
    setBusy(true);
    const termsError = await terms.ensureAccepted();
    if (termsError !== null) {
      setBusy(false);
      setError(
        t(
          topicPostErrorKey(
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
        ? await editTopicPost(shown.post, trimmed)
        : await createTopicPost(
            shown.topicKind,
            shown.topicKey,
            i18n.language,
            {
              body: trimmed,
              replyPermission: newDraft.replyPermission,
              ...(isOpening
                ? {
                    rating: {
                      preference: newDraft.preference,
                      proficiency: newDraft.proficiency,
                    },
                  }
                : {}),
            },
          );
    setBusy(false);
    if ("error" in result) {
      if (result.error === "termsAcceptanceRequired") {
        terms.onRefused(TERMS_REQUIRED_ERROR);
      }
      // topics.errors.{contentRequired,contentOrRatingRequired,
      // contentTooLong,inappropriateContent,termsAcceptanceRequired,
      // rateLimited,commentNotFound,notFound,offline,generic}
      setError(t(topicPostErrorKey(result.error)));
      // The post may have been stored though the answer was lost.
      if (!REFUSED_BEFORE_STORING.has(result.error)) onChanged();
      return;
    }
    if (shown.kind === "new") setNewDraft(EMPTY_DRAFT);
    else {
      const id = shown.post.id;
      setEdits((all) => {
        const { [id]: _sent, ...rest } = all;
        return rest;
      });
    }
    onChanged();
    onClose();
  };

  const confirmDelete = (post: TopicPost) => {
    if (busy) return;
    Alert.alert(
      t("topics.post.deleteConfirm.title"),
      t("topics.post.deleteConfirm.message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("topics.post.deleteConfirm.confirm"),
          style: "destructive",
          onPress: () => {
            setBusy(true);
            setError(null);
            void deleteTopicPost(post).then((result) => {
              setBusy(false);
              if ("error" in result) {
                setError(
                  result.error === "offline"
                    ? t("topics.errors.offline")
                    : t("topics.post.deleteFailed"),
                );
                return;
              }
              onClose();
              onDeleted(post);
            });
          },
        },
      ],
    );
  };

  const title = !shown
    ? ""
    : shown.kind === "new"
      ? t("topics.post.newTitle", { topic: shown.topicLabel })
      : shown.kind === "edit"
        ? t("topics.post.editTitle")
        : t("topics.post.ownActions");

  return (
    <BottomSheet
      visible={target !== null}
      onClose={onClose}
      title={title}
      footer={
        shown !== null && shown.kind !== "own" ? (
          <Button
            title={
              shown.kind === "edit"
                ? t("topicComments.save")
                : t("topics.post.submit")
            }
            onPress={() => void send()}
            disabled={!canSend}
            loading={busy || (terms.status === "checking" && trimmed !== "")}
            fullWidth
            testID="topic-post-submit"
          />
        ) : undefined
      }
    >
      {shown?.kind === "own" ? (
        <View style={styles.form}>
          <ListSection>
            <ListRow
              title={t("topicComments.edit")}
              leading={<ListIcon ionicon="create-outline" />}
              onPress={() => {
                setShown({ kind: "edit", post: shown.post });
                setError(null);
              }}
              disabled={busy}
              testID="topic-post-own-edit"
            />
            <ListRow
              title={t("topicComments.delete")}
              leading={
                <ListIcon ionicon="trash-outline" tint={feedbackColors.error} />
              }
              accessory="none"
              onPress={() => confirmDelete(shown.post)}
              disabled={busy}
              testID="topic-post-own-delete"
            />
          </ListSection>
          {error !== null && (
            <FormError message={error} testID="topic-post-error" />
          )}
        </View>
      ) : (
        <View style={styles.form}>
          <TextField
            label={t("topics.post.bodyLabel")}
            value={body}
            onChangeText={(text) => {
              if (shown?.kind === "edit") {
                const id = shown.post.id;
                setEdits((all) => ({ ...all, [id]: text }));
              } else setNewDraft((draft) => ({ ...draft, body: text }));
              setError(null);
            }}
            editable={!busy}
            multiline
            autoFocus
            textAlignVertical="top"
            style={styles.body}
            error={tooLong}
            hint={tooLong ? t("topics.errors.contentTooLong") : undefined}
            testID="topic-post-body"
          />
          {shown?.kind === "new" && isOpening ? (
            <>
              <OpeningRatingField
                kind="preference"
                value={newDraft.preference}
                onChange={(preference) => {
                  setNewDraft((draft) => ({ ...draft, preference }));
                  setError(null);
                }}
                disabled={busy}
              />
              <OpeningRatingField
                kind="proficiency"
                value={newDraft.proficiency}
                onChange={(proficiency) => {
                  setNewDraft((draft) => ({ ...draft, proficiency }));
                  setError(null);
                }}
                disabled={busy}
              />
            </>
          ) : null}
          {shown?.kind === "new" ? (
            <OptionsField
              label={t("topics.post.replyPermissionLabel")}
              options={MOBILE_REPLY_PERMISSIONS}
              value={newDraft.replyPermission}
              onChange={(replyPermission) =>
                setNewDraft((draft) => ({ ...draft, replyPermission }))
              }
              // topics.post.replyPermission.{everyone,followers,nobody}
              formatOption={(option) =>
                t(`topics.post.replyPermission.${option}`)
              }
            />
          ) : null}
          {terms.status === "required" ? (
            <TermsAgreementField
              description={t("topics.post.termsDescription")}
              agreed={terms.agreed}
              onChange={terms.setAgreed}
              style={styles.form}
              testIDPrefix="topic-post-"
            />
          ) : null}
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            {shown?.kind === "edit"
              ? t("topics.post.editNote")
              : t("topics.post.publicNote")}
          </Text>
          {error !== null && !tooLong && (
            <FormError message={error} testID="topic-post-error" />
          )}
        </View>
      )}
    </BottomSheet>
  );
}

/**
 * Refusals the server gives before anything is stored. Any other failure
 * (no answer, a 503) may follow a stored post, so the list is read again.
 */
const REFUSED_BEFORE_STORING: ReadonlySet<string> = new Set([
  "contentRequired",
  "contentOrRatingRequired",
  "contentTooLong",
  "inappropriateContent",
  "termsAcceptanceRequired",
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
