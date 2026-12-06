import { TIME_ZONE_HEADER } from '@blindfold-chess/features/streak';
import { sql } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import type { DbTxOrDb } from '@/lib/db/types';

/**
 * The time zone names Postgres knows, loaded once per server instance.
 *
 * @design Postgres's list, not the runtime's
 *
 * A practice day is computed with `now() AT TIME ZONE <zone>` and the
 * reminder job reads every stored zone the same way, so the names that count
 * are the ones Postgres accepts. Node's ICU data and Postgres's tzdata are
 * updated separately and can disagree; a name only Node knew would fail the
 * insert of a practice day, and, stored as a reminder zone, the reminder
 * job's single query for every member. A failed load is forgotten so the
 * next call retries it.
 *
 * @design Loaded on the caller's connection
 *
 * The first lookup on an instance usually comes from inside `grantExp`'s
 * transaction, which already holds one of the pool's few connections.
 * Asking `db` for a second one there would wait on the pool with no timeout,
 * and a burst of saves on a fresh instance, each holding one connection and
 * waiting for another, could take every connection and never get one back.
 * So a caller inside a transaction passes it, and the list is read on it.
 */
let knownTimeZones: Promise<ReadonlySet<string>> | undefined;

function loadKnownTimeZones(executor: DbTxOrDb): Promise<ReadonlySet<string>> {
  knownTimeZones ??= executor
    .execute(sql`select name from pg_timezone_names`)
    .then((rows) => new Set(Array.from(rows, (row) => String(row.name))))
    .catch((error: unknown) => {
      knownTimeZones = undefined;
      throw error;
    });
  return knownTimeZones;
}

/** IANA names are short; anything longer is not one and is not looked up. */
const MAX_TIME_ZONE_LENGTH = 64;

/**
 * `candidate` when it is a time zone name Postgres knows, otherwise null. The
 * value comes from a client, so anything is possible: a missing header, an
 * abbreviation such as `JST`, or a string meant to break the query.
 *
 * @param executor - the open transaction when there is one (see above).
 */
export async function knownTimeZone(
  candidate: unknown,
  executor: DbTxOrDb = db
): Promise<string | null> {
  if (typeof candidate !== 'string') return null;
  if (candidate.length === 0 || candidate.length > MAX_TIME_ZONE_LENGTH) return null;
  const known = await loadKnownTimeZones(executor);
  return known.has(candidate) ? candidate : null;
}

/** The time zone the app reported in its request header, unvalidated. */
export function timeZoneFromRequest(request: Request): string | null {
  return request.headers.get(TIME_ZONE_HEADER);
}

/** For tests: forget the loaded list so the next call queries again. */
export function resetKnownTimeZonesForTest(): void {
  knownTimeZones = undefined;
}
