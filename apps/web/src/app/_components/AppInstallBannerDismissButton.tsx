'use client';

import { HiXMark } from 'react-icons/hi2';

import {
  type AppInstallVariant,
  dismissAppInstallBanner,
} from '@/lib/app-install-banner/app-install-banner-script';

import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

type Props = {
  variant: AppInstallVariant;
  /** Accessible name; translated by the Server Component that renders this. */
  label: string;
};

/**
 * Close button of the app install banner.
 *
 * It holds no React state: whether the banner is visible is decided by CSS
 * from `<html data-app-install>`, so removing that attribute (and storing the
 * dismissal) is all a click has to do.
 */
export function AppInstallBannerDismissButton({ variant, label }: Props) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => dismissAppInstallBanner(variant)}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground ${FOCUS_RING_CLASSES}`}
    >
      <HiXMark className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}
