/**
 * Consent Regime (同意の方式) — whether a visitor is asked before analytics
 * load, or told about them and offered a way out.
 *
 * @description
 * - `opt_in`: nothing is measured until the visitor agrees. The banner asks.
 * - `opt_out`: Google Analytics loads without an answer. The banner is a
 *   notice with a button that turns analytics off.
 *
 * @design Why the regime differs by place
 *
 * Asking first is what the ePrivacy rules of the EEA, the United Kingdom and
 * Switzerland require for an analytics cookie, and Brazil's authority reads
 * the LGPD the same way. Most other places (Japan, the United States, most of
 * Asia and the Americas) require that the measurement is disclosed and can be
 * refused, not that it waits for a yes. Asking everyone meant that visitors
 * the law does not require an answer from, who are most of this site's
 * visitors, were measured only when they bothered to press a button.
 *
 * Which places need an answer first is a legal judgement, and
 * {@link OPT_IN_ZONES_OUTSIDE_EUROPE} is where to change it: adding a
 * country's zones moves its visitors back to being asked.
 *
 * @design Why the time zone decides
 *
 * The visitor's country is known to the server (the CDN's geo header), but
 * reading a header while rendering turns every static page dynamic. The
 * browser's time zone is available to the inline `<head>` script before first
 * paint, without a request, and names a region precisely enough for this.
 *
 * It is a heuristic and is wrong in known ways: a traveller's device keeps
 * its home zone, a VPN does not change it, and some systems report a French
 * overseas department under a neighbouring country's zone (Guadeloupe as
 * `America/Puerto_Rico`). So the rule is written to fail towards asking:
 * only a zone under a continent prefix that holds no opt-in country, or one
 * not listed as an exception, is `opt_out`. A zone that cannot be read, `UTC`,
 * `Etc/*`, every `Europe/*` and `Atlantic/*` zone (Canary Islands, Madeira,
 * Azores, Iceland) and legacy names without a prefix (`GB`, `Brazil/East`)
 * are all `opt_in`.
 */
export const CONSENT_REGIMES = ['opt_in', 'opt_out'] as const;
export type ConsentRegime = (typeof CONSENT_REGIMES)[number];

export function isConsentRegime(value: string): value is ConsentRegime {
  return (CONSENT_REGIMES as readonly string[]).includes(value);
}

/**
 * The `<html>` attribute naming the regime. Present only as `opt_out`: no
 * attribute is `opt_in`, so a bootstrap script that failed to run leaves the
 * visitor being asked.
 */
export const CONSENT_REGIME_ATTRIBUTE = 'data-consent-regime';

/**
 * First segments of IANA zone names whose zones are `opt_out` unless listed
 * in {@link OPT_IN_ZONES_OUTSIDE_EUROPE}. `Europe`, `Atlantic`, `Arctic` and
 * `Etc` are deliberately absent.
 */
export const OPT_OUT_ZONE_AREAS = [
  'Africa',
  'America',
  'Antarctica',
  'Asia',
  'Australia',
  'Indian',
  'Pacific',
] as const;

/**
 * Zones under {@link OPT_OUT_ZONE_AREAS} whose visitors are asked first.
 */
export const OPT_IN_ZONES_OUTSIDE_EUROPE = [
  // EU territory outside the `Europe/` and `Atlantic/` areas: Ceuta and
  // Melilla, Cyprus, and the French overseas departments and collectivities
  // where EU law applies.
  'Africa/Ceuta',
  'America/Cayenne',
  'America/Guadeloupe',
  'America/Marigot',
  'America/Martinique',
  'America/St_Barthelemy',
  'Asia/Famagusta',
  'Asia/Nicosia',
  'Indian/Mayotte',
  'Indian/Reunion',
  // Brazil.
  'America/Araguaina',
  'America/Bahia',
  'America/Belem',
  'America/Boa_Vista',
  'America/Campo_Grande',
  'America/Cuiaba',
  'America/Eirunepe',
  'America/Fortaleza',
  'America/Maceio',
  'America/Manaus',
  'America/Noronha',
  'America/Porto_Acre',
  'America/Porto_Velho',
  'America/Recife',
  'America/Rio_Branco',
  'America/Santarem',
  'America/Sao_Paulo',
] as const;

/**
 * The regime for an IANA time zone name. The `<head>` bootstrap script applies
 * the same rule from the same two lists (it cannot import this function); a
 * test runs both over the same zones.
 */
export function consentRegimeOfTimeZone(zone: string | null | undefined): ConsentRegime {
  if (!zone) return 'opt_in';
  const area = zone.slice(0, zone.indexOf('/'));
  if (!(OPT_OUT_ZONE_AREAS as readonly string[]).includes(area)) return 'opt_in';
  return (OPT_IN_ZONES_OUTSIDE_EUROPE as readonly string[]).includes(zone) ? 'opt_in' : 'opt_out';
}

/** Whether Google Analytics may run, given the regime and the stored answer. */
export function analyticsAllowed(
  regime: ConsentRegime,
  decision: 'granted' | 'denied' | null
): boolean {
  if (decision !== null) return decision === 'granted';
  return regime === 'opt_out';
}
