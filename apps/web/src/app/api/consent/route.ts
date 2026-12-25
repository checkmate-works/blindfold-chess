import { NextResponse } from 'next/server';

import { checkMutationOrigin } from '@/lib/api-mutation-guard';
import { isConsentDecision } from '@/lib/consent/consent-cookie';
import { countConsentAnswer } from '@/lib/consent/count-consent-answer';

/**
 * Counts one answer to the cookie-consent banner. The body is the decision
 * itself as plain text, `granted` or `denied`; the browser sends it with
 * `navigator.sendBeacon` and does not read the response.
 *
 * Only a daily total per answer is kept (`consent_answer_counts`). The
 * decision travels in the body and not in the URL, because request logs keep
 * the URL next to the visitor's IP address.
 *
 * @design Deliberately not limited per IP. The limiter
 * (`@/lib/security/rate-limit-ip`) stores the IP address of every request, and
 * this endpoint would have it do so for people who have just declined to be
 * measured. A script can therefore skew the rate. That is acceptable: the
 * number informs one admin page and nothing acts on it, and a request writes
 * at most one of two rows a day, so it cannot fill the table.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const originError = checkMutationOrigin(request);
  if (originError) return originError;

  const decision = await request.text();
  if (!isConsentDecision(decision)) {
    return NextResponse.json({ error: 'invalid_decision' }, { status: 400 });
  }

  await countConsentAnswer(decision);
  return new NextResponse(null, { status: 204 });
}
