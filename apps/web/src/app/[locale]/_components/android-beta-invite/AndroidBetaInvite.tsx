'use client';

import { useEffect, useRef, useState } from 'react';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';

import {
  readAndroidBetaInviteAnswer,
  shouldOfferAndroidBetaInvite,
  silenceAndroidBetaInvite,
  snoozeAndroidBetaInvite,
} from '@/lib/android-beta-invite/android-beta-invite';
import { currentConsentDecision } from '@/lib/consent/consent-client';

import type { AndroidBetaInviteCopy } from './AndroidBetaInviteModal';

/**
 * Loaded only once the modal is about to open, so the carousel's code is
 * never downloaded by the desktop and iPhone visitors who cannot see it.
 */
const AndroidBetaInviteModal = dynamic(
  () => import('./AndroidBetaInviteModal').then((module) => module.AndroidBetaInviteModal),
  { ssr: false }
);

/**
 * How long after a page settles the modal opens. Long enough that the
 * visitor has seen the page they asked for, and that the modal's code and
 * first screenshot are not competing with that page's own loading.
 */
const OPEN_DELAY_MS = 2500;

type Props = {
  copy: AndroidBetaInviteCopy;
  /** The early-access page, with its locale prefix. */
  href: string;
};

/**
 * Decides in the browser whether to open the Android early-access invitation
 * and records the visitor's answer. The rule and the storage format are on
 * `@/lib/android-beta-invite/android-beta-invite`.
 *
 * The decision is taken `OPEN_DELAY_MS` after each navigation rather than
 * once on mount: this component lives in the layout, so a visitor who lands
 * on a game (where the modal stays away) and later moves to another page is
 * still asked. Once the modal has opened it is not reopened until the next
 * full page load, whatever was stored.
 */
export function AndroidBetaInvite({ copy, href }: Props) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const hasOpened = useRef(false);

  useEffect(() => {
    if (hasOpened.current) return;
    const timer = window.setTimeout(() => {
      const stored = readAndroidBetaInviteAnswer();
      // `undefined`: storage cannot be read, so an answer could not be kept.
      if (stored === undefined) return;
      const offer = shouldOfferAndroidBetaInvite({
        userAgent: window.navigator.userAgent,
        pathname,
        stored,
        now: Date.now(),
        consentAnswered: currentConsentDecision() !== null,
        otherModalOpen: document.querySelector('[data-app-modal]') !== null,
      });
      if (!offer) return;
      hasOpened.current = true;
      setIsOpen(true);
    }, OPEN_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  if (!isOpen) return null;

  return (
    <AndroidBetaInviteModal
      isOpen
      copy={copy}
      href={href}
      onDismiss={(dontShowAgain) => {
        if (dontShowAgain) silenceAndroidBetaInvite();
        else snoozeAndroidBetaInvite(Date.now());
        setIsOpen(false);
      }}
      onAccept={() => {
        silenceAndroidBetaInvite();
        setIsOpen(false);
      }}
    />
  );
}
