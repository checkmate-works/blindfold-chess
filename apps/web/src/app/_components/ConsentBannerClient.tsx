'use client';

import { type ReactNode, useEffect } from 'react';

import { Button } from '@/app/_components/Button';

import {
  CONSENT_ASK_CLASS,
  CONSENT_BANNER_CLASS,
  CONSENT_NOTICE_CLASS,
} from '@/lib/consent/consent-bootstrap-script';
import { recordConsent, reportBannerShown } from '@/lib/consent/consent-client';
import { useStorageAvailabilityContext } from '@/lib/storage/StorageAvailabilityProvider';

/** One regime's wording: what the banner says and what its buttons are called. */
type Wording = {
  /** The server-rendered text, including the privacy-policy link. */
  message: ReactNode;
  acceptLabel: string;
  denyLabel: string;
};

type Props = {
  /** Accessible name for the banner region. */
  regionLabel: string;
  /** Shown where analytics wait for a yes. */
  ask: Wording;
  /** Shown where analytics run unless turned off. */
  notice: Wording;
};

/**
 * The banner's shell and its buttons. Everything readable is rendered on
 * the server and handed down as props, so this component
 * adds no translation dictionary to the sitewide client payload — it exists
 * only for the click handlers and the storage gate.
 *
 * Visibility is not React state. The banner is in the server-rendered HTML of
 * every page and is hidden by the `html[data-consent] .consent-banner` rule in
 * each root layout's inline `<style>`, so a visitor who has already answered
 * never sees it — not even for a frame, because the `<head>` bootstrap script
 * sets the attribute before first paint. Clicking a button sets the same
 * attribute, and the same rule hides the banner again.
 *
 * `position: fixed` keeps it out of the document flow: it can appear and
 * disappear without moving anything on the page, so it contributes nothing to
 * Cumulative Layout Shift no matter when it renders.
 *
 * Below the `md` breakpoint it is a card floating above the mobile tab bar
 * rather than a bar on the viewport's bottom edge: there it covered the tab
 * bar, so a first-time visitor on a phone could not navigate until they had
 * answered. The two buttons are the same size and at least 44px tall, so
 * neither answer is the harder one to press; only the colour says which one
 * the site hopes for.
 *
 * Both wordings are rendered and CSS shows the one for the visitor's regime
 * (`CONSENT_BANNER_HIDE_CSS`). The buttons do the same thing in both: the
 * accepting one records `granted`, the other `denied`.
 *
 * The storage gate is the one thing that can remove the banner after the fact.
 * `useStorageAvailabilityContext` returns `null` until its post-mount probe
 * finishes, and the banner deliberately renders through that `null` rather
 * than waiting: withholding it would put the banner outside the SSR'd HTML and
 * flash it in on every first visit, which is the case that matters. Only a
 * probe that positively reports blocked storage removes it — in that browser
 * the decision could not be persisted, so the banner would return on every
 * page load and nothing it offers would stick. `GoogleScripts` applies the
 * same gate to Google Analytics, so nothing is loaded behind the visitor's
 * back either.
 */
export function ConsentBannerClient({ regionLabel, ask, notice }: Props) {
  const availability = useStorageAvailabilityContext();
  const usable = availability?.all;

  // Counted only once the probe has confirmed the banner stays, and only
  // while the tab is actually in front of someone.
  useEffect(() => {
    if (!usable) return;
    if (document.visibilityState === 'visible') {
      reportBannerShown();
      return;
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') reportBannerShown();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [usable]);

  if (availability && !availability.all) return null;

  return (
    <div
      className={`${CONSENT_BANNER_CLASS} fixed inset-x-2 bottom-[calc(env(safe-area-inset-bottom)+4.25rem)] z-50 rounded-lg border border-border bg-card shadow-lg md:inset-x-0 md:bottom-0 md:rounded-none md:border-x-0 md:border-b-0 md:pb-[env(safe-area-inset-bottom)]`}
      role="region"
      aria-label={regionLabel}
    >
      <BannerWording className={CONSENT_ASK_CLASS} wording={ask} />
      <BannerWording className={CONSENT_NOTICE_CLASS} wording={notice} />
    </div>
  );
}

function BannerWording({ className, wording }: { className: string; wording: Wording }) {
  return (
    <div className={className}>
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-3 md:py-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <p className="text-sm text-muted-foreground">{wording.message}</p>
        <div className="grid grid-cols-2 gap-2 md:shrink-0">
          <Button variant="outline" className="min-h-11" onClick={() => recordConsent('denied')}>
            {wording.denyLabel}
          </Button>
          <Button variant="primary" className="min-h-11" onClick={() => recordConsent('granted')}>
            {wording.acceptLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
