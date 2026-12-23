import { type SQL, sql } from 'drizzle-orm';

/**
 * The instant a rate-limit window of `windowMs` began, on the database's
 * clock. Both limiters (per user and per IP) count the events after it, so
 * they agree on where a window starts and neither depends on the app
 * server's clock.
 */
export function windowStartSql(windowMs: number): SQL {
  return sql`now() - ${windowMs / 1000.0}::double precision * interval '1 second'`;
}
