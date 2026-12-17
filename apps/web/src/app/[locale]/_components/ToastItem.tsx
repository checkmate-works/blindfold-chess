'use client';

import type { KeyboardEvent } from 'react';
import { useEffect } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import type { IconType } from 'react-icons';
import {
  FaArrowRight,
  FaCheck,
  FaExclamationTriangle,
  FaInfoCircle,
  FaTimes,
} from 'react-icons/fa';

import type { Toast } from '@/app/[locale]/_contexts/ToastContext';

type Props = {
  toast: Toast;
  onClose: () => void;
  duration: number;
  /**
   * Opens a link toast's `href`. The container supplies it because the right
   * router depends on the tree the toast is drawn in: next-intl's router
   * (which adds the locale) needs `NextIntlClientProvider`, and the admin
   * layout has none, so calling it from here crashed every admin page the
   * moment a toast appeared.
   */
  onNavigate: (href: string) => void;
};

export function ToastItem({ toast, onClose, duration, onNavigate }: Props) {
  const t = useTranslations('toast.status');

  useEffect(() => {
    const timer = setTimeout(onClose, duration);
    return () => clearTimeout(timer);
  }, [onClose, duration]);

  // A toast with an `href` acts as a shortcut: tapping navigates there and
  // dismisses. Without one it just dismisses (the pre-existing behavior).
  const handleClick = () => {
    if (toast.href) onNavigate(toast.href);
    onClose();
  };

  const getStyles = () => {
    switch (toast.type) {
      case 'success':
        return 'bg-success text-success-foreground';
      case 'error':
        return 'bg-destructive text-destructive-foreground';
      case 'warning':
        return 'bg-warning text-warning-foreground';
      default:
        return 'bg-muted text-foreground';
    }
  };

  // The colour alone says which kind of toast this is, so the icon carries a
  // label for anyone who cannot see it.
  const getIcon = (): { Icon: IconType; label: string } => {
    switch (toast.type) {
      case 'success':
        return { Icon: FaCheck, label: t('success') };
      case 'error':
        return { Icon: FaTimes, label: t('error') };
      case 'warning':
        return { Icon: FaExclamationTriangle, label: t('warning') };
      default:
        return { Icon: FaInfoCircle, label: t('info') };
    }
  };
  const { Icon: StatusIcon, label: statusLabel } = getIcon();

  const isLink = Boolean(toast.href);

  return (
    <div
      className={`${getStyles()} px-4 py-3 rounded-md pointer-events-auto transform transition-all duration-300 ease-out ${
        isLink ? 'cursor-pointer' : ''
      }`}
      onClick={handleClick}
      {...(isLink
        ? {
            role: 'link',
            tabIndex: 0,
            onKeyDown: (e: KeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleClick();
              }
            },
          }
        : {})}
    >
      <div className="flex items-center gap-3">
        <StatusIcon className="h-4 w-4 shrink-0" role="img" aria-label={statusLabel} />
        <p className="flex-1 text-sm font-medium">{toast.message}</p>
        {isLink && <FaArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
      </div>
    </div>
  );
}
