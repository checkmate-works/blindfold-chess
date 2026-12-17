'use client';

import { useEffect, useRef, useState } from 'react';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';

import {
  mayOfferAndroidBetaInvite,
  readAndroidBetaInviteAnswer,
  shouldOfferAndroidBetaInvite,
  silenceAndroidBetaInvite,
  snoozeAndroidBetaInvite,
} from '@/lib/android-beta-invite/android-beta-invite';
import { currentConsentDecision } from '@/lib/consent/consent-client';

import type { AndroidBetaInviteCopy } from './AndroidBetaInviteModal';
import { preloadAndroidBetaInvite } from './preload-android-beta-invite';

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

/**
 * How much longer than `OPEN_DELAY_MS` the modal waits for its code and
 * first screenshot. Most connections have both well before the delay ends;
 * on a slow one the modal opens anyway after this, and the screenshot fills
 * its frame when it arrives.
 */
const MAX_PRELOAD_WAIT_MS = 2000;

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
 *
 * When the visitor could be asked on this page, the modal's code and first
 * screenshot are fetched during that delay, and the modal opens once they
 * are ready (or after `MAX_PRELOAD_WAIT_MS` more), so it opens with its
 * screenshot in place rather than an empty frame.
 */
export function AndroidBetaInvite({ copy, href }: Props) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const hasOpened = useRef(false);

  const firstImage = copy.slides[0]?.image;

  useEffect(() => {
    if (hasOpened.current) return;
    let cancelled = false;

    const visitor = () => {
      const stored = readAndroidBetaInviteAnswer();
      // `undefined`: storage cannot be read, so an answer could not be kept.
      if (stored === undefined) return undefined;
      return { userAgent: window.navigator.userAgent, pathname, stored, now: Date.now() };
    };
    const shouldOffer = () => {
      const conditions = visitor();
      return (
        conditions !== undefined &&
        shouldOfferAndroidBetaInvite({
          ...conditions,
          consentAnswered: currentConsentDecision() !== null,
          otherModalOpen: document.querySelector('[data-app-modal]') !== null,
        })
      );
    };

    const conditions = visitor();
    const preloaded =
      conditions !== undefined && mayOfferAndroidBetaInvite(conditions)
        ? preloadAndroidBetaInvite(firstImage)
        : undefined;

    const timer = window.setTimeout(() => {
      if (!shouldOffer()) return;
      const open = () => {
        // Asked again: the wait gives the visitor time to open another modal
        // or leave the page.
        if (cancelled || hasOpened.current || !shouldOffer()) return;
        hasOpened.current = true;
        setIsOpen(true);
      };
      if (preloaded === undefined) {
        open();
        return;
      }
      void Promise.race([
        preloaded,
        new Promise((resolve) => window.setTimeout(resolve, MAX_PRELOAD_WAIT_MS)),
      ]).then(open);
    }, OPEN_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [pathname, firstImage]);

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
