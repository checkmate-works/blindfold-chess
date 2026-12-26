import { NextResponse } from 'next/server';

import { checkMutationOrigin } from '@/lib/api-mutation-guard';
import { isConsentDecision } from '@/lib/consent/consent-cookie';
import { isConsentRegime } from '@/lib/consent/consent-regime';
import {
  type ConsentBannerEvent,
  countConsentBannerEvent,
} from '@/lib/consent/count-consent-answer';

/**
 * Read a banner event out of a request body: `<regime>:<event>`, such as
 * `opt_in:granted` or `opt_out:shown`.
 *
 * A bare `granted` or `denied` is also an answer, under `opt_in`: that is
 * what a page loaded before the regimes existed sends, and the banner on
 * such a page asked the question.
 */
function parseBannerEvent(body: string): ConsentBannerEvent | null {
  if (isConsentDecision(body)) return { regime: 'opt_in', event: body };
  const [regime, event, ...rest] = body.split(':');
  if (rest.length > 0 || !isConsentRegime(regime) || event === undefined) return null;
  return event === 'shown' || isConsentDecision(event) ? { regime, event } : null;
}

/**
 * Counts one event of the cookie-consent banner: it was shown to a visitor
 * who has not answered, or one of its buttons was pressed. The body is the
 * event as plain text; the browser sends it with `navigator.sendBeacon` and
 * does not read the response.
 *
 * Only daily totals are kept (`consent_answer_counts`,
 * `consent_banner_views`). The event travels in the body and not in the URL,
 * because request logs keep the URL next to the visitor's IP address.
 *
 * @design Deliberately not limited per IP. The limiter
 * (`@/lib/security/rate-limit-ip`) stores the IP address of every request, and
 * this endpoint would have it do so for people who have just declined to be
 * measured. A script can therefore skew the figures. That is acceptable: they
 * inform one admin page and nothing acts on them, and a request writes at most
 * one of six rows a day, so it cannot fill the tables.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const originError = checkMutationOrigin(request);
  if (originError) return originError;

  const event = parseBannerEvent(await request.text());
  if (!event) {
    return NextResponse.json({ error: 'invalid_event' }, { status: 400 });
  }

  await countConsentBannerEvent(event);
  return new NextResponse(null, { status: 204 });
}
