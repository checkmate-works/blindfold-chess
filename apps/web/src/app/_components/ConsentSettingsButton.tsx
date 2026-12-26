'use client';

import { reopenConsentBanner } from '@/lib/consent/consent-client';

type Props = {
  label: string;
  className?: string;
};

/**
 * The footer's way back to the consent banner, for changing an answer already
 * given. The answer stays in force until a button of the banner is pressed;
 * `reopenConsentBanner` says why.
 *
 * A button rather than a link, because there is no page to go to — the banner
 * is already in this document's HTML. It takes its label as a prop so the
 * footer's server-side translator stays the only thing reading the `consent`
 * namespace.
 */
export function ConsentSettingsButton({ label, className }: Props) {
  return (
    <button type="button" onClick={reopenConsentBanner} className={className}>
      {label}
    </button>
  );
}
