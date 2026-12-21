'use client';

import { useState } from 'react';

import { Button } from '@/app/_components';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { ConfirmationModal } from '@/app/[locale]/_components/ConfirmationModal';

import { deleteMemberArticle } from '../_actions/deleteMemberArticle';
import { resolveMemberArticleError } from '../_lib/resolve-member-article-error';

type Props = {
  articleId: string;
  /** The article's title, read out with the button so a list of rows says which one it deletes. */
  title: string;
};

/**
 * Deletes one of the member's articles after a confirmation, then refreshes
 * the list. A failure stays in the dialog so the member can retry or cancel.
 */
export function MemberArticleDeleteButton({ articleId, title }: Props) {
  const t = useTranslations('memberArticles');
  const tModeration = useTranslations('moderation');
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setIsOpen(false);
    setError(null);
  };

  const handleConfirm = async () => {
    setIsDeleting(true);
    setError(null);
    try {
      const result = await deleteMemberArticle(articleId);
      // `notFound` means it is already gone (deleted from another tab or
      // device): the list only has to catch up.
      if ('success' in result || result.error === 'notFound') {
        close();
        router.refresh();
        return;
      }
      setError(resolveMemberArticleError(result.error, t, tModeration));
    } catch {
      setError(t('errors.generic'));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={`${t('delete')}: ${title}`}
        onClick={() => {
          setError(null);
          setIsOpen(true);
        }}
      >
        {t('delete')}
      </Button>
      <ConfirmationModal
        isOpen={isOpen}
        title={t('deleteConfirmTitle')}
        message={t('deleteConfirmMessage')}
        confirmText={t('delete')}
        cancelText={t('cancel')}
        confirmVariant="danger"
        isLoading={isDeleting}
        error={error}
        onConfirm={() => void handleConfirm()}
        onCancel={close}
      />
    </>
  );
}
