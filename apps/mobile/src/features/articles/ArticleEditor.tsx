import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { usePreventRemove, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { MEMBER_ARTICLE_TITLE_MAX_LENGTH } from "@blindfold-chess/features/mobile-api";

import {
  Button,
  Card,
  FormError,
  SegmentedControl,
  SkeletonBlock,
  SkeletonText,
  Snackbar,
  TextField,
} from "../../components";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";
import { TermsAgreementField } from "../account/TermsAgreementField";
import { MarkdownBlocks } from "../learn/MarkdownView";
import { TERMS_REQUIRED_ERROR } from "../shared-games/publish-api";
import { useTermsGate } from "../shared-games/use-terms-gate";
import { parseArticleMarkdown } from "./article-markdown";
import {
  OWN_ARTICLE_TERMS_REQUIRED,
  type OwnArticle,
  createOwnArticle,
  deleteOwnArticle,
  fetchOwnArticle,
  ownArticleErrorKey,
  publishOwnArticle,
  saveOwnArticle,
  unpublishOwnArticle,
} from "./own-articles-api";

/** The article the editor holds once it exists on the server; `null` before the first save. */
type Saved = Pick<OwnArticle, "id" | "status" | "checked">;

type Loaded = {
  saved: Saved | null;
  title: string;
  /** `null`: the body cannot be edited in the app (`OwnArticle.source`). */
  source: string | null;
};

type Notice = "saved" | "published" | "unpublished";

/** The body field's minimum height: about ten lines. */
const BODY_MIN_HEIGHT = 260;

/**
 * Article Editor (記事を書く): the member's own article as a title and a
 * body written in a small Markdown, with a preview drawn by the parts that
 * draw a published article.
 *
 * @description
 * `articleId` is `null` for a new article, which exists on the server from
 * its first save (a draft), and the article's id otherwise.
 *
 * - A draft: "Save draft" and "Publish" (which saves first).
 * - A published article: "Update" saves it as published, and "Back to
 *   draft" takes it down. Other members' apps show it once the text check
 *   has passed the current text, which the note under the buttons says.
 * - An article a moderator took down, and one whose body holds what the
 *   text cannot say back (an image or an embed added on the web): no
 *   fields, only what can still be done, so that a save from the app never
 *   loses what the author did not see.
 *
 * Deleting asks first, as nothing brings the article back. Leaving with
 * changes that were not saved asks too.
 *
 * Writing puts text in front of other members, so the current terms are
 * asked for as the game publish form asks (`useTermsGate`).
 */
export function ArticleEditor({ articleId }: { articleId: string | null }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const terms = useTermsGate(true);
  const [loaded, setLoaded] = useState<Loaded | "failed" | "notFound" | null>(
    articleId === null ? { saved: null, title: "", source: "" } : null,
  );
  const [title, setTitle] = useState("");
  const [source, setSource] = useState("");
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [busy, setBusy] = useState<"save" | "publish" | "other" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  /** What the server last took, to tell whether there is anything to save. */
  const [clean, setClean] = useState({ title: "", source: "" });
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  useEffect(() => {
    if (articleId === null) return;
    let cancelled = false;
    void fetchOwnArticle(articleId).then((article) => {
      if (cancelled) return;
      if ("error" in article) {
        setLoaded(article.error === "notFound" ? "notFound" : "failed");
        return;
      }
      setLoaded({
        saved: article,
        title: article.title,
        source: article.source,
      });
      setTitle(article.title);
      setSource(article.source ?? "");
      setClean({ title: article.title, source: article.source ?? "" });
    });
    return () => {
      cancelled = true;
    };
  }, [articleId]);

  const preview = useMemo(
    () => (mode === "preview" ? parseArticleMarkdown(source) : []),
    [mode, source],
  );

  const dirty = title !== clean.title || source !== clean.source;
  const [leaving, setLeaving] = useState(false);
  usePreventRemove(dirty && !leaving && busy === null, ({ repeat }) => {
    Alert.alert(
      t("articles.write.discardConfirm.title"),
      t("articles.write.discardConfirm.message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("articles.write.discardConfirm.confirm"),
          style: "destructive",
          onPress: () => {
            setLeaving(true);
            repeat();
          },
        },
      ],
    );
  });

  if (loaded === "failed" || loaded === "notFound") {
    return (
      <View style={styles.content}>
        <Text
          style={[styles.message, { color: colors.mutedForeground }]}
          testID="article-editor-unavailable"
        >
          {loaded === "notFound"
            ? t("articles.write.errors.notFound")
            : t("articles.loadFailed")}
        </Text>
      </View>
    );
  }
  if (loaded === null || terms.status === "checking") {
    return <ArticleEditorSkeleton />;
  }

  const { saved } = loaded;
  const removed = saved?.status === "removed";
  const published = saved?.status === "published";
  const editable = loaded.source !== null && !removed;

  const fail = (code: string) => {
    if (code === OWN_ARTICLE_TERMS_REQUIRED)
      terms.onRefused(TERMS_REQUIRED_ERROR);
    // articles.write.errors.{invalidTitle,invalidContent,notAvailable,
    // termsRequired,removed,notFound,rateLimited,signedOut,forbidden,
    // offline,generic}
    setProblem(t(ownArticleErrorKey(code)));
    setBusy(null);
  };

  /** Records the terms when due; the error code to show otherwise. */
  const acceptTerms = async (): Promise<boolean> => {
    const error = await terms.ensureAccepted();
    if (error === null) return true;
    if (mounted.current) fail(error);
    return false;
  };

  /** Sends the fields; the article as the server now has it, or null after a failure it showed. */
  const save = async (): Promise<Saved | null> => {
    const draft = { title, source };
    if (saved === null) {
      const created = await createOwnArticle(draft, i18n.language);
      if (!mounted.current) return null;
      if ("error" in created) {
        fail(created.error);
        return null;
      }
      const next: Saved = { id: created.id, status: "draft", checked: false };
      setLoaded({ ...loaded, saved: next });
      setClean(draft);
      return next;
    }
    const result = await saveOwnArticle(saved.id, draft);
    if (!mounted.current) return null;
    if ("error" in result) {
      fail(result.error);
      return null;
    }
    // A published article is judged again after each save.
    const next: Saved = { ...saved, checked: false };
    setLoaded({ ...loaded, saved: next });
    setClean(draft);
    return next;
  };

  const run = async (
    kind: NonNullable<typeof busy>,
    action: () => Promise<Notice | null>,
  ) => {
    if (busy !== null) return;
    setBusy(kind);
    setProblem(null);
    const done = await action();
    if (!mounted.current || done === null) return;
    setBusy(null);
    setNotice(done);
  };

  const handleSave = () =>
    run("save", async () => {
      if (!(await acceptTerms())) return null;
      return (await save()) ? "saved" : null;
    });

  const handlePublish = () =>
    run("publish", async () => {
      if (!(await acceptTerms())) return null;
      // An article that cannot be edited here is published as it was saved.
      const current = editable ? await save() : saved;
      if (current === null) return null;
      const result = await publishOwnArticle(current.id);
      if (!mounted.current) return null;
      if ("error" in result) {
        fail(result.error);
        return null;
      }
      setLoaded((now) =>
        now !== null && typeof now === "object"
          ? { ...now, saved: { ...current, status: "published" } }
          : now,
      );
      return "published";
    });

  const handleUnpublish = () =>
    run("other", async () => {
      if (saved === null) return null;
      const result = await unpublishOwnArticle(saved.id);
      if (!mounted.current) return null;
      if ("error" in result) {
        fail(result.error);
        return null;
      }
      setLoaded({ ...loaded, saved: { ...saved, status: "draft" } });
      return "unpublished";
    });

  const handleDelete = () => {
    if (saved === null) return;
    Alert.alert(
      t("articles.write.deleteConfirm.title"),
      t("articles.write.deleteConfirm.message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("articles.write.deleteConfirm.confirm"),
          style: "destructive",
          onPress: () =>
            void run("other", async () => {
              const result = await deleteOwnArticle(saved.id);
              if (!mounted.current) return null;
              if ("error" in result) {
                fail(result.error);
                return null;
              }
              setLeaving(true);
              router.back();
              return null;
            }),
        },
      ],
    );
  };

  const canSend = title.trim() !== "" && terms.satisfied;
  const idle = busy === null;

  return (
    <View style={styles.fill}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {saved !== null && (
          <Text
            style={[styles.status, { color: colors.mutedForeground }]}
            testID="article-editor-status"
          >
            {/* articles.write.status.{draft,published,inReview,removed} */}
            {t(
              `articles.write.status.${
                published && !saved.checked ? "inReview" : saved.status
              }`,
            )}
          </Text>
        )}

        {removed ? (
          <Card>
            <Text style={[styles.message, { color: colors.foreground }]}>
              {t("articles.write.removedMessage")}
            </Text>
          </Card>
        ) : !editable ? (
          <Card>
            <Text
              style={[styles.heading, { color: colors.foreground }]}
              testID="article-editor-web-only"
            >
              {title}
            </Text>
            <Text style={[styles.message, { color: colors.mutedForeground }]}>
              {t("articles.write.webOnlyMessage")}
            </Text>
          </Card>
        ) : (
          <>
            <TextField
              label={t("articles.write.titleLabel")}
              value={title}
              onChangeText={setTitle}
              placeholder={t("articles.write.titlePlaceholder")}
              maxLength={MEMBER_ARTICLE_TITLE_MAX_LENGTH}
              editable={idle}
              testID="article-editor-title"
            />
            <SegmentedControl
              options={[
                { value: "write", label: t("articles.write.modeWrite") },
                { value: "preview", label: t("articles.write.modePreview") },
              ]}
              value={mode}
              onChange={setMode}
              testIDPrefix="article-editor-mode"
            />
            {mode === "write" ? (
              <>
                <TextField
                  label={t("articles.write.bodyLabel")}
                  value={source}
                  onChangeText={setSource}
                  placeholder={t("articles.write.bodyPlaceholder")}
                  editable={idle}
                  multiline
                  autoCapitalize="none"
                  autoCorrect={false}
                  textAlignVertical="top"
                  style={styles.body}
                  testID="article-editor-body"
                />
                <View
                  style={[styles.syntax, { backgroundColor: colors.muted }]}
                >
                  <Text
                    style={[styles.syntaxTitle, { color: colors.foreground }]}
                  >
                    {t("articles.write.syntaxTitle")}
                  </Text>
                  <Text
                    style={[
                      styles.syntaxText,
                      { color: colors.mutedForeground },
                    ]}
                    testID="article-editor-syntax"
                  >
                    {t("articles.write.syntax")}
                  </Text>
                </View>
              </>
            ) : (
              <View testID="article-editor-preview">
                <Text style={[styles.heading, { color: colors.foreground }]}>
                  {title.trim() === ""
                    ? t("articles.write.titlePlaceholder")
                    : title}
                </Text>
                {preview.length === 0 ? (
                  <Text
                    style={[styles.message, { color: colors.mutedForeground }]}
                  >
                    {t("articles.write.previewEmpty")}
                  </Text>
                ) : (
                  <MarkdownBlocks blocks={preview} />
                )}
              </View>
            )}
          </>
        )}

        {!removed && terms.status === "required" ? (
          <TermsAgreementField
            description={t("articles.write.termsDescription")}
            agreed={terms.agreed}
            onChange={terms.setAgreed}
            style={styles.terms}
            testIDPrefix="article-editor-"
          />
        ) : null}

        {problem !== null && (
          <FormError message={problem} testID="article-editor-error" />
        )}

        {!removed && (
          <View style={styles.actions}>
            {editable && (
              <Button
                title={
                  published
                    ? t("articles.write.update")
                    : t("articles.write.saveDraft")
                }
                variant={published ? "primary" : "secondary"}
                onPress={() => void handleSave()}
                loading={busy === "save"}
                disabled={!canSend || !idle || (saved !== null && !dirty)}
                size="lg"
                fullWidth
                testID="article-editor-save"
              />
            )}
            {published ? (
              <Button
                title={t("articles.write.unpublish")}
                variant="outline"
                onPress={() => void handleUnpublish()}
                loading={busy === "other"}
                disabled={!idle}
                size="lg"
                fullWidth
                testID="article-editor-unpublish"
              />
            ) : (
              <Button
                title={t("articles.write.publish")}
                onPress={() => void handlePublish()}
                loading={busy === "publish"}
                disabled={
                  !canSend || !idle || (editable && source.trim() === "")
                }
                size="lg"
                fullWidth
                testID="article-editor-publish"
              />
            )}
            <Text style={[styles.note, { color: colors.mutedForeground }]}>
              {t("articles.write.checkNote")}
            </Text>
          </View>
        )}

        {saved !== null && (
          <Button
            title={t("articles.write.delete")}
            variant="destructive"
            onPress={handleDelete}
            disabled={!idle}
            fullWidth
            testID="article-editor-delete"
          />
        )}
      </ScrollView>
      {notice !== null && (
        <Snackbar
          // articles.write.notice.{saved,published,unpublished}
          message={t(`articles.write.notice.${notice}`)}
          onDismiss={() => setNotice(null)}
        />
      )}
    </View>
  );
}

/** The editor's shape while the article and the member's terms are read. */
function ArticleEditorSkeleton() {
  return (
    <View style={styles.content}>
      <SkeletonText width="25%" lineHeight={22} />
      <SkeletonBlock height={46} />
      <SkeletonBlock height={40} />
      <SkeletonBlock height={BODY_MIN_HEIGHT} />
      <SkeletonBlock height={52} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  status: {
    fontSize: fontSize.sm,
  },
  heading: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    marginBottom: spacing.sm,
  },
  message: {
    fontSize: fontSize.md,
    lineHeight: 24,
  },
  body: {
    minHeight: BODY_MIN_HEIGHT,
  },
  syntax: {
    borderRadius: 12,
    padding: spacing.md,
    gap: spacing.xs,
  },
  syntaxTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  syntaxText: {
    fontSize: fontSize.sm,
    lineHeight: 22,
  },
  actions: {
    gap: spacing.md,
  },
  terms: {
    gap: spacing.xs + 2,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
