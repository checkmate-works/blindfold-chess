// Per-domain schema slice — the cookie-consent banner.
import { sql } from 'drizzle-orm';
import { check, date, integer, pgTable, primaryKey, varchar } from 'drizzle-orm/pg-core';

/**
 * Consent Answer Counts — how often each button of the cookie-consent banner
 * was pressed, one row per UTC calendar day and answer.
 *
 * @description
 * What the admin dashboard's consent rate is computed from: `granted` over
 * `granted` plus `denied`. Google Analytics cannot supply it, because it is
 * loaded only for the visitors who agreed.
 *
 * @design Counters, not a record of who answered
 *
 * A row says "on this day, this many presses of this button" and nothing
 * else: no visitor id, IP address, page or time of day. Half of these presses
 * are people declining to be measured, so what is kept about them must not be
 * able to single one out. A visitor's own answer stays in their browser
 * (`bfc_consent`, see `@/lib/consent/consent-cookie`).
 *
 * @design What the number does not say
 *
 * It counts answers, not people: someone who answers again (through "Cookie
 * settings", on another device, or after the cookie expires) is counted
 * again. Visitors who leave without answering are not counted, so the rate is
 * the share of answers, not of visitors.
 *
 * @design Server-side only
 *
 * Written by `POST /api/consent` and read by the dashboard, both through
 * Drizzle. RLS + FORCE with no policies denies all client access; grants are
 * REVOKEd from `authenticated` / `anon`.
 */
export const consentAnswerCounts = pgTable(
  'consent_answer_counts',
  {
    day: date('day').notNull(),
    decision: varchar('decision', { length: 10 }).notNull(),
    answers: integer('answers').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.day, table.decision] }),
    check('consent_answer_counts_chk_decision', sql`${table.decision} IN ('granted', 'denied')`),
  ]
);

export type ConsentAnswerCount = typeof consentAnswerCounts.$inferSelect;
export type NewConsentAnswerCount = typeof consentAnswerCounts.$inferInsert;
