import { utcDateKey } from '@blindfold-chess/features/exp';
import { sql } from 'drizzle-orm';
import 'server-only';

import { consentAnswerCounts, consentBannerViews, db } from '@/lib/db';

import type { ConsentDecision } from './consent-cookie';
import type { ConsentRegime } from './consent-regime';

/** Something the banner reports: it was shown, or one of its buttons was pressed. */
export type ConsentBannerEvent = { regime: ConsentRegime; event: ConsentDecision | 'shown' };

/**
 * Add one banner event to today's (UTC) count: a press to
 * `consent_answer_counts`, a view to `consent_banner_views`.
 *
 * One upsert, so two events arriving together are both counted: the database
 * adds to the row's current value rather than to one read beforehand.
 */
export async function countConsentBannerEvent(
  { regime, event }: ConsentBannerEvent,
  now: Date = new Date(),
  database: Pick<typeof db, 'insert'> = db
): Promise<void> {
  const day = utcDateKey(now);
  if (event === 'shown') {
    await database
      .insert(consentBannerViews)
      .values({ day, regime, views: 1 })
      .onConflictDoUpdate({
        target: [consentBannerViews.day, consentBannerViews.regime],
        set: { views: sql`${consentBannerViews.views} + 1` },
      });
    return;
  }
  await database
    .insert(consentAnswerCounts)
    .values({ day, regime, decision: event, answers: 1 })
    .onConflictDoUpdate({
      target: [consentAnswerCounts.day, consentAnswerCounts.regime, consentAnswerCounts.decision],
      set: { answers: sql`${consentAnswerCounts.answers} + 1` },
    });
}
