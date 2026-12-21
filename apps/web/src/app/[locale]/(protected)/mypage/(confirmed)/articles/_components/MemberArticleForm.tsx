'use client';

import { useCallback, useState } from 'react';

import { Button, FormErrorBanner, TextInput } from '@/app/_components';
import { TiptapEditor } from '@/app/admin/articles/_components/TiptapEditor';
import type { TiptapJsonContent } from '@/app/admin/articles/_lib/types';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { MEMBER_ARTICLE_TITLE_MAX } from '@/lib/articles/constants';

import { createMemberArticle } from '../_actions/createMemberArticle';
import { publishMemberArticle } from '../_actions/publishMemberArticle';
import { unpublishMemberArticle } from '../_actions/unpublishMemberArticle';
import { updateMemberArticle } from '../_actions/updateMemberArticle';
import { memberArticleEditPath, memberArticleImageEndpoint } from '../_lib/paths';
import { resolveMemberArticleError } from '../_lib/resolve-member-article-error';

type Props = {
  /** Absent on the new-article page until the first save creates the draft. */
  articleId?: string;
  initialTitle?: string;
  initialContentJson?: TiptapJsonContent | null;
  /** The editor is never shown for a removed article, so only these two. */
  initialStatus?: 'draft' | 'published';
  /** The page's locale; a new article is written in it. */
  locale: string;
};

type PendingAction = 'save' | 'publish' | 'unpublish';

const EMPTY_DOC: TiptapJsonContent = { type: 'doc', content: [] };

/**
 * The member's article editor: a title, the rich-text body, and the buttons
 * that save, publish or unpublish it.
 *
 * - Saving a new article creates the draft and moves to its edit page with
 *   `router.push`, not a server `redirect()`, which crashes hydration when it
 *   runs under the protected layout's Suspense boundary.
 * - "Publish" saves the current title and body first and publishes only when
 *   that succeeded, so what goes public is what is on the screen.
 * - Images can be added only once the article exists: uploads are stored
 *   under the article's ID, so a new article shows a note instead.
 */
export function MemberArticleForm({
  articleId: initialArticleId,
  initialTitle = '',
  initialContentJson = null,
  initialStatus = 'draft',
  locale,
}: Props) {
  const t = useTranslations('memberArticles');
  const tModeration = useTranslations('moderation');
  const router = useRouter();

  // A publish from the new page that creates the draft but then fails keeps
  // the new ID, so the next attempt saves that draft instead of creating another.
  const [articleId, setArticleId] = useState(initialArticleId);
  const [title, setTitle] = useState(initialTitle);
  const [contentJson, setContentJson] = useState<TiptapJsonContent>(
    initialContentJson ?? EMPTY_DOC
  );
  const [status, setStatus] = useState(initialStatus);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const handleImageUploadError = useCallback(() => setError(t('imageUploadFailed')), [t]);

  const fail = (code: string) => setError(resolveMemberArticleError(code, t, tModeration));

  /** Create or update the article; returns its ID when the save succeeded. */
  const save = async (): Promise<string | null> => {
    if (!articleId) {
      const result = await createMemberArticle({ title, contentJson, locale });
      if ('error' in result) {
        fail(result.error);
        return null;
      }
      setArticleId(result.id);
      return result.id;
    }
    const result = await updateMemberArticle(articleId, { title, contentJson });
    if ('error' in result) {
      fail(result.error);
      return null;
    }
    return articleId;
  };

  const run = async (action: PendingAction, body: () => Promise<void>) => {
    setPending(action);
    setError(null);
    setSaved(false);
    try {
      await body();
    } catch {
      setError(t('errors.generic'));
    } finally {
      setPending(null);
    }
  };

  const handleSave = () =>
    run('save', async () => {
      const id = await save();
      if (!id) return;
      if (!initialArticleId) {
        router.push(memberArticleEditPath(id));
        return;
      }
      setSaved(true);
      router.refresh();
    });

  const handlePublish = () =>
    run('publish', async () => {
      const id = await save();
      if (!id) return;
      const result = await publishMemberArticle(id);
      if ('error' in result) {
        fail(result.error);
        return;
      }
      if (!initialArticleId) {
        router.push(memberArticleEditPath(id));
        return;
      }
      setStatus('published');
      setSaved(true);
      router.refresh();
    });

  const handleUnpublish = () =>
    run('unpublish', async () => {
      if (!articleId) return;
      const result = await unpublishMemberArticle(articleId);
      if ('error' in result) {
        fail(result.error);
        return;
      }
      setStatus('draft');
      router.refresh();
    });

  const busy = pending !== null;

  return (
    <div className="space-y-4">
      <FormErrorBanner message={error} />

      <div className="space-y-1">
        <label htmlFor="member-article-title" className="text-sm font-medium text-foreground">
          {t('titleLabel')}
        </label>
        <TextInput
          id="member-article-title"
          value={title}
          maxLength={MEMBER_ARTICLE_TITLE_MAX}
          placeholder={t('titlePlaceholder')}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>

      <div className="space-y-1">
        <span className="text-sm font-medium text-foreground">{t('bodyLabel')}</span>
        <div className="flex min-h-[300px] flex-col rounded-md border border-border bg-card">
          <TiptapEditor
            initialContent={initialContentJson}
            onChange={setContentJson}
            placeholder={t('bodyPlaceholder')}
            ariaLabel={t('bodyLabel')}
            articleId={articleId}
            onImageUploadError={handleImageUploadError}
            imageUploadEndpoint={memberArticleImageEndpoint}
          />
        </div>
        {!articleId && <p className="text-xs text-muted-foreground">{t('imageAfterFirstSave')}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => void handleSave()}
          disabled={busy}
          loading={pending === 'save'}
        >
          {pending === 'save' ? t('saving') : status === 'published' ? t('save') : t('saveDraft')}
        </Button>
        {status === 'published' ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => void handleUnpublish()}
            disabled={busy || !articleId}
            loading={pending === 'unpublish'}
          >
            {t('unpublish')}
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            onClick={() => void handlePublish()}
            disabled={busy}
            loading={pending === 'publish'}
          >
            {t('publish')}
          </Button>
        )}
        {saved && (
          <span role="status" className="text-sm text-muted-foreground">
            {t('saved')}
          </span>
        )}
      </div>
    </div>
  );
}
