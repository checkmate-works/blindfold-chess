import { utcDateKey } from '@blindfold-chess/features/exp';
import { sql } from 'drizzle-orm';
import 'server-only';

import { consentAnswerCounts, db } from '@/lib/db';

import type { ConsentDecision } from './consent-cookie';

/**
 * Add one press of a banner button to today's (UTC) count.
 *
 * One upsert, so two presses arriving together are both counted: the database
 * adds to the row's current value rather than to one read beforehand.
 */
export async function countConsentAnswer(
  decision: ConsentDecision,
  now: Date = new Date(),
  database: Pick<typeof db, 'insert'> = db
): Promise<void> {
  await database
    .insert(consentAnswerCounts)
    .values({ day: utcDateKey(now), decision, answers: 1 })
    .onConflictDoUpdate({
      target: [consentAnswerCounts.day, consentAnswerCounts.decision],
      set: { answers: sql`${consentAnswerCounts.answers} + 1` },
    });
}
