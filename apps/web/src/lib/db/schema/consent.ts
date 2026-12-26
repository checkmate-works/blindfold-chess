// Per-domain schema slice — the cookie-consent banner.
import { sql } from 'drizzle-orm';
import { check, date, integer, pgTable, primaryKey, varchar } from 'drizzle-orm/pg-core';

/**
 * Consent Answer Counts — how often each button of the cookie-consent banner
 * was pressed, one row per UTC calendar day, regime and answer.
 *
 * @description
 * With `consent_banner_views`, what the admin dashboard's consent figures are
 * computed from. Google Analytics cannot supply them, because it is not
 * loaded for the visitors who refused.
 *
 * `regime` is which banner the visitor was shown
 * (`@/lib/consent/consent-regime`): under `opt_in` the buttons answer a
 * question, under `opt_out` they acknowledge a notice or turn analytics off.
 * The two are never added together into one rate. Rows from before the
 * regimes existed are `opt_in`, which is what every visitor was shown then.
 *
 * @design Counters, not a record of who answered
 *
 * A row says "on this day, this many presses of this button" and nothing
 * else: no visitor id, IP address, page or time of day. Many of these presses
 * are people declining to be measured, so what is kept about them must not be
 * able to single one out. A visitor's own answer stays in their browser
 * (`bfc_consent`, see `@/lib/consent/consent-cookie`).
 *
 * @design What the number does not say
 *
 * It counts answers, not people: someone who answers again (through "Cookie
 * settings", on another device, or after the cookie expires) is counted
 * again.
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
    regime: varchar('regime', { length: 10 }).notNull().default('opt_in'),
    decision: varchar('decision', { length: 10 }).notNull(),
    answers: integer('answers').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.day, table.regime, table.decision] }),
    check('consent_answer_counts_chk_decision', sql`${table.decision} IN ('granted', 'denied')`),
    check('consent_answer_counts_chk_regime', sql`${table.regime} IN ('opt_in', 'opt_out')`),
  ]
);

export type ConsentAnswerCount = typeof consentAnswerCounts.$inferSelect;
export type NewConsentAnswerCount = typeof consentAnswerCounts.$inferInsert;

/**
 * Consent Banner Views — how often the cookie-consent banner was put in
 * front of a visitor who had not answered, one row per UTC calendar day and
 * regime.
 *
 * @description
 * The denominator `consent_answer_counts` lacks: answers over views is the
 * share of banners that got an answer, and the rest are visitors who left it
 * alone. Under `opt_in` those are not measured; under `opt_out` they are.
 *
 * @design What a view is
 *
 * One page load on which the banner was displayed in a visible tab, reported
 * by the browser (`reportBannerShown` in `@/lib/consent/consent-client`). It
 * is not a person: a visitor who loads three pages without answering is three
 * views, and telling them apart would take an identifier stored before they
 * have agreed to anything. Navigations inside the app do not count again, so
 * for most visits it is one view. A rate over views therefore understates the
 * share of people who answer.
 *
 * The same counters-only and server-side-only rules as
 * `consent_answer_counts` apply.
 */
export const consentBannerViews = pgTable(
  'consent_banner_views',
  {
    day: date('day').notNull(),
    regime: varchar('regime', { length: 10 }).notNull(),
    views: integer('views').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.day, table.regime] }),
    check('consent_banner_views_chk_regime', sql`${table.regime} IN ('opt_in', 'opt_out')`),
  ]
);

export type ConsentBannerView = typeof consentBannerViews.$inferSelect;
