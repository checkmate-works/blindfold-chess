import { afterEach, describe, expect, it, vi } from 'vitest';

import { CONSENT_BOOTSTRAP_SCRIPT } from './consent-bootstrap-script';
import {
  CONSENT_REGIME_ATTRIBUTE,
  OPT_IN_ZONES_OUTSIDE_EUROPE,
  analyticsAllowed,
  consentRegimeOfTimeZone,
} from './consent-regime';
import { stubTimeZone } from './testing/time-zone';

const ASKED_FIRST = [
  'Europe/Paris',
  'Europe/London',
  'Europe/Zurich',
  'Atlantic/Canary',
  'Atlantic/Reykjavik',
  'Arctic/Longyearbyen',
  'Asia/Nicosia',
  'Indian/Reunion',
  'America/Sao_Paulo',
  'America/Manaus',
  // Names that say nothing about where the visitor is.
  'UTC',
  'Etc/GMT+9',
  'GB',
  'Brazil/East',
  '',
];

const TOLD = [
  'Asia/Tokyo',
  'America/New_York',
  'America/Argentina/Buenos_Aires',
  'America/Toronto',
  'Asia/Jakarta',
  'Australia/Sydney',
  'Africa/Lagos',
  'Pacific/Auckland',
  'Indian/Maldives',
];

describe('consentRegimeOfTimeZone', () => {
  it.each(ASKED_FIRST)('asks first in %s', (zone) => {
    expect(consentRegimeOfTimeZone(zone)).toBe('opt_in');
  });

  it.each(TOLD)('gives notice in %s', (zone) => {
    expect(consentRegimeOfTimeZone(zone)).toBe('opt_out');
  });

  it('asks first when the zone is unknown', () => {
    expect(consentRegimeOfTimeZone(undefined)).toBe('opt_in');
    expect(consentRegimeOfTimeZone(null)).toBe('opt_in');
  });
});

/**
 * The `<head>` script cannot import the function above, so it carries its own
 * copy of the rule. A visitor's regime is set by the script on load and by
 * the function after React remounts `<html>`; if the two disagreed, a locale
 * switch would change whether a visitor is measured.
 */
describe('the bootstrap script', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.removeAttribute(CONSENT_REGIME_ATTRIBUTE);
  });

  it.each([...ASKED_FIRST, ...TOLD, ...OPT_IN_ZONES_OUTSIDE_EUROPE])(
    'agrees with consentRegimeOfTimeZone for "%s"',
    (zone) => {
      stubTimeZone(zone);

      new Function(CONSENT_BOOTSTRAP_SCRIPT)();

      const attribute = document.documentElement.getAttribute(CONSENT_REGIME_ATTRIBUTE);
      expect(attribute ?? 'opt_in').toBe(consentRegimeOfTimeZone(zone));
    }
  );

  it('asks first when the time zone cannot be read', () => {
    stubTimeZone(null);

    new Function(CONSENT_BOOTSTRAP_SCRIPT)();

    expect(document.documentElement.hasAttribute(CONSENT_REGIME_ATTRIBUTE)).toBe(false);
  });
});

describe('analyticsAllowed', () => {
  it.each([
    ['opt_in', null, false],
    ['opt_in', 'granted', true],
    ['opt_in', 'denied', false],
    ['opt_out', null, true],
    ['opt_out', 'granted', true],
    ['opt_out', 'denied', false],
  ] as const)('under %s with answer %s: %s', (regime, decision, allowed) => {
    expect(analyticsAllowed(regime, decision)).toBe(allowed);
  });
});
