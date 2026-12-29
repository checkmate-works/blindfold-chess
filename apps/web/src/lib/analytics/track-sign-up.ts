'use client';

import { sendGAEvent } from '@next/third-parties/google';

import { isAnalyticsAllowed } from '@/lib/consent/consent-client';

/**
 * Tell Google Analytics that this visitor has just registered, so that
 * registrations can be broken down by where the visitor came from: GA4 keeps
 * the `utm_source` / `utm_medium` / `utm_campaign` of the link they arrived
 * through, and needs only the event to attach to it.
 *
 * `sign_up` is GA4's own recommended event name. Renaming it would detach the
 * reports, and the key event configured in the GA4 property, from the data.
 *
 * Call it once the profile exists (`createProfileForUser`), the same moment
 * `signup_platforms` calls a registration. Email, Google and Apple sign-ups
 * all end there, and a returning member signing in never does.
 *
 * Does nothing where Google Analytics is not running in this page: the
 * visitor has not allowed it, storage is blocked, or no measurement ID is
 * configured. `window.dataLayer` is what GA's inline script creates, so its
 * absence covers the last two; without the check `sendGAEvent` logs a warning
 * for each of them. The count is therefore lower than the number of members
 * and is for comparing sources; the exact number is on the admin dashboard.
 *
 * The event carries nothing about the member: no id, username or address.
 */
export function trackSignUp(): void {
  if (!isAnalyticsAllowed() || !window.dataLayer) return;
  sendGAEvent('event', 'sign_up', {});
}
