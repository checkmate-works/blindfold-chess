'use client';

import { useState } from 'react';

import { useRouter } from 'next/navigation';

import { Button } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { ConfirmationModal } from '@/app/[locale]/_components/ConfirmationModal';
import { useAuth } from '@/app/[locale]/_contexts/AuthContext';

import { deleteOwnAccount } from '../_actions/deleteOwnAccount';

type Props = {
  locale: string;
  /** Whether the member has written any article; the delete-articles choice is offered only then. */
  hasArticles: boolean;
};

export function DeleteAccountButton({ locale, hasArticles }: Props) {
  const t = useTranslations('deleteAccount');
  const router = useRouter();
  const { signOut } = useAuth();
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  // Off by default: published articles are kept with the author anonymised
  // unless the member explicitly asks for them to go too.
  const [deleteArticles, setDeleteArticles] = useState(false);

  const handleDeleteClick = () => {
    setIsModalOpen(true);
  };

  const handleConfirm = async () => {
    setIsDeleting(true);
    setError(null);

    try {
      const result = await deleteOwnAccount({ deleteArticles });

      if ('error' in result) {
        setError(t('error'));
        setIsDeleting(false);
        setIsModalOpen(false);
        return;
      }

      await signOut();
      router.push(`/${locale}?toast=account_deleted`);
    } catch {
      setError(t('error'));
      setIsDeleting(false);
      setIsModalOpen(false);
    }
  };

  const handleCancel = () => {
    setIsModalOpen(false);
    setDeleteArticles(false);
  };

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button
        type="button"
        variant="destructive"
        size="lg"
        fullWidth
        loading={isDeleting}
        onClick={handleDeleteClick}
      >
        {t('confirmButton')}
      </Button>

      <ConfirmationModal
        isOpen={isModalOpen}
        title={t('confirmTitle')}
        message={t('confirmMessage')}
        confirmText={t('confirmOk')}
        cancelText={t('confirmCancel')}
        confirmVariant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      >
        {hasArticles && (
          <label className="mt-4 flex items-start gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={deleteArticles}
              disabled={isDeleting}
              onChange={(event) => setDeleteArticles(event.target.checked)}
            />
            <span className="space-y-0.5">
              <span className="block">{t('deleteArticlesLabel')}</span>
              <span className="block text-muted-foreground">{t('deleteArticlesHint')}</span>
            </span>
          </label>
        )}
      </ConfirmationModal>
    </div>
  );
}
