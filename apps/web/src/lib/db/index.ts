import { PHASE_PRODUCTION_BUILD } from 'next/constants';

import * as Sentry from '@sentry/nextjs';
import { waitUntil } from '@vercel/functions';
import { drizzle } from 'drizzle-orm/postgres-js';
import type { Sql } from 'postgres';
import postgres from 'postgres';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { type ProbeOutcome, probeDatabase } from './health-probe';
import { derivePoolerMode, resolvePoolMax, usesSupavisorUser } from './pooler-mode';
import {
  type DeadlineRetry,
  WEDGE_SETTLE_WINDOW_MS,
  setCapacityRetry,
  setDeadlineRetry,
  setQueryActivityHandler,
  setWedgedQueryHandler,
  withQueryDeadline,
} from './query-deadline';
import * as schema from './schema';

/**
 * Route runtime queries through Supavisor's SESSION pooler (port 5432)
 * instead of the transaction pooler (port 6543) that `POSTGRES_URL` names.
 *
 * @design Why session mode, and why this is not a preference
 * Under the transaction pooler this app hit queries that vanished: on a
 * connection that had completed TCP, TLS and auth, a SELECT would return no
 * answer and no error, while the Postgres backend sat in `wait_event =
 * ClientRead` and the same statement re-issued on a fresh connection answered
 * in milliseconds. It struck roughly twenty times a day, concentrated on the
 * page that opens the most connections at once, and left users staring at a
 * skeleton. Switching to session mode — where a backend is pinned to the
 * client connection for its lifetime instead of being assigned per statement
 * — ended it immediately and completely. What exactly failed inside the
 * transaction-mode path is Supabase-side and was never determined; this
 * setting avoids that path rather than fixing it.
 *
 * The cost of pinning is that concurrent connections are capped by the
 * pooler's "Pool Size" (Supabase dashboard → Database → Connection pooling);
 * exceeding it fails fast with `EMAXCONNSESSION` instead of queuing, so that
 * budget must cover `max` below times the number of concurrently warm
 * instances.
 *
 * `POSTGRES_URL_NON_POOLING` is the session-pooler URL, synced by the same
 * Vercel Marketplace integration as `POSTGRES_URL` — no hand-maintained
 * connection string is involved, and every deploy's migrations already run
 * through it (`migrate.ts` / `prebuild-db.ts` / `drizzle.config.ts` prefer
 * it). Flipping this to `false` returns to the transaction pooler with no
 * environment change; the `db.pooler_mode` Sentry tag records which mode any
 * given event came from. Locally the variable is unset and the loopback
 * default below applies.
 */
const USE_SESSION_POOLER = true;

// DB_RUNTIME_URL: Optional runtime-only override, wins over everything.
//   Escape hatch for one-off experiments (e.g. the direct connection);
//   normally unset. Build-time scripts (migrate/seed, drizzle-kit) do NOT
//   read it — they prefer POSTGRES_URL_NON_POOLING — so setting it never
//   changes what migrations run against.
// POSTGRES_URL / POSTGRES_URL_NON_POOLING: Set by the Vercel Marketplace
//   Supabase integration (transaction pooler / session pooler respectively).
// DATABASE_URL: For manual configuration
// Default: Supabase local PostgreSQL for development
const connectionString =
  process.env.DB_RUNTIME_URL ||
  (USE_SESSION_POOLER ? process.env.POSTGRES_URL_NON_POOLING : undefined) ||
  process.env.POSTGRES_URL ||
  process.env.DATABASE_URL ||
  LOCAL_DATABASE_URL;

/**
 * Stamped on every server-side Sentry event, so a connection-level failure
 * (`db-pool-rebuilt`, `db-deadline-retry`, `QueryDeadlineError`) says which
 * pooler mode produced it without having to reconstruct what a deploy used.
 */
const poolerMode = derivePoolerMode(connectionString);
Sentry.getGlobalScope().setTag('db.pooler_mode', poolerMode);

// Reuse the same postgres client across reloads/invocations.
// - In development: avoids a new pool per HMR hot-reload (would exhaust
//   PostgreSQL's max_connections, error 53300).
// - In production on Vercel Fluid Compute: a warm instance serves many
//   concurrent requests, so the pool MUST be defined globally and reused
//   across invocations. Per Vercel's connection-pooling guidance we also
//   set a low idle_timeout so connections accumulated under a traffic burst
//   are released quickly, instead of piling up against Supabase's pooler
//   client limit (the EMAXCONN "max client connections reached, limit: 200").
//   Note: max:1 is intentionally NOT used — under Fluid Compute it does not
//   reduce total connections and serializes concurrent requests.
//
// The timeouts below exist so a wedged query fails loudly instead of silently.
// A server render that awaits a query with no deadline holds its RSC stream
// open until the platform kills the function (300s under Fluid Compute), which
// the user sees as a navigation whose skeleton never resolves. Every value
// here is chosen to fail fast enough that the failure lands in Sentry with a
// cause attached, while staying far above any legitimate query.
//
// None of these options can bound a query that has already been dispatched:
// `statement_timeout` is server-side and only starts once the backend begins
// executing, `connect_timeout` covers the connect phase, and postgres.js has
// no timeout on acquiring a pooled connection either. `withQueryDeadline`
// below is what closes that gap — see its TSDoc.
/**
 * Seconds a pooled connection may sit idle before postgres.js closes it.
 * Extracted because the pool-drain keepalive below must outlast it — and
 * that coupling is why this is short. Every second here is a second the
 * keepalive holds a billed, otherwise idle instance awake after each request,
 * so the value is the reconnect cost we are willing to pay: a request that
 * arrives after a gap of more than this many seconds opens a fresh connection
 * (one TLS handshake and auth round-trip against the pooler) rather than
 * reusing one. Queries inside a single render are milliseconds apart and
 * always reuse. The old value of 20 s bought almost no extra reuse on this
 * traffic and multiplied provisioned-memory usage roughly twentyfold (8/5
 * 2026: 0.03 → 0.5 USD-equivalent per day with Active CPU flat).
 */
const IDLE_TIMEOUT_SECONDS = 3;

function createPooledClient(): ReturnType<typeof postgres> {
  return postgres(connectionString, {
    // Mandatory under the transaction pooler, which cannot carry prepared
    // statements across its per-statement backend assignment. Session mode
    // could use them; enabling it there is an unexplored perf follow-up.
    prepare: false,
    // Shared budget under Fluid Compute (runtime), clamped hard during
    // `next build` — static-export workers each own a pool of this size and
    // nothing else bounds (workers × max) against the shared connection
    // ceiling. Sizing rationale, the measured local exhaustion (SQLSTATE
    // 53300) and its Data-Cache trigger live on `resolvePoolMax`'s TSDoc.
    // `NEXT_PHASE` reaches the export workers because Next's worker wrapper
    // (`next/dist/lib/worker.js`) spreads the parent's `process.env` into
    // every fork, and the phase is set before workers spawn.
    max: resolvePoolMax(
      poolerMode,
      process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD,
      usesSupavisorUser(connectionString)
    ),
    idle_timeout: IDLE_TIMEOUT_SECONDS, // release idle connections back to the pooler
    max_lifetime: 60 * 30, // seconds — recycle long-lived connections
    connect_timeout: 10, // seconds — fail fast instead of the 30s default
    // seconds. Lowered from the 60s default so the OS surfaces a half-open
    // socket well before the platform's 60s maxDuration would kill the render
    // that is waiting on it — at 60s the two coincide and keepalive never gets
    // to report anything.
    keep_alive: 15,
    // Sent as a startup parameter. Caps server-side query execution so a
    // wedged query errors out (SQLSTATE 57014) instead of holding an RSC
    // stream open until the platform's maxDuration kill.
    //
    // Supavisor does forward this startup parameter to the backend —
    // confirmed by 57014s ("canceling statement due to statement timeout")
    // arriving in Sentry from genuinely slow queries. No `ALTER DATABASE`
    // fallback is needed.
    connection: {
      statement_timeout: 30_000, // milliseconds — a bare number is what Postgres reads this unit as
    },
  });
}

const globalForDb = globalThis as unknown as {
  postgresClient: ReturnType<typeof postgres> | undefined;
};

let activeClient = globalForDb.postgresClient ?? createPooledClient();
globalForDb.postgresClient = activeClient;

// The deadline wrapper is what actually bounds a query — see its TSDoc for why
// none of the options above can. Applied here rather than to the cached client
// so the wrapper is rebuilt with the module, never persisted across reloads.
let activeWrapped = withQueryDeadline(activeClient);

/**
 * @design Self-healing pool: rebuild when a query wedges
 *
 * On Fluid Compute an instance is frozen between requests. While frozen, the
 * pool's sockets can silently lose their path (no RST arrives, so the client
 * cannot tell), and postgres.js's own idle reaper cannot run because its
 * timers are frozen with the process. The first query dispatched on such a
 * socket after thaw never settles, and holds its pool slot until TCP itself
 * gives up — observed in production at eleven minutes. Wedges accumulate one
 * per stale socket, and once they outnumber the pool the instance can no
 * longer reach the database at all: every route it serves fails, not just the
 * one that burned the socket.
 *
 * The wedge handler (see `setWedgedQueryHandler` in `./query-deadline`) fires
 * when a deadlined query stays unsettled past a grace period. Response:
 * retire the whole pool and start a fresh one. Healthy in-flight queries get
 * five seconds to finish before the retired pool's sockets are destroyed;
 * destruction also rejects the wedged queries, which finally frees their
 * awaiters' resources. The debounce keeps a burst of wedges (several stale
 * sockets burned by one render) from rebuilding the pool once per victim.
 *
 * Each rebuild is a Sentry warning (`db-pool-rebuilt`) — frequent occurrences
 * mean the staleness source needs attacking, not just the symptom.
 */
const REBUILD_MIN_INTERVAL_MS = 30_000;
let lastRebuildAt = 0;

/**
 * Retire the current pool and start a fresh one, at most once per debounce
 * window. Shared by the wedge handler and the deadline retry below — the
 * debounce is what keeps the two from double-rebuilding over one incident
 * (the retry rebuilds at deadline+0s; the same query's wedge check fires at
 * deadline+5s and must then be a no-op).
 */
function rebuildPool(reason: string, detail: string): boolean {
  const now = Date.now();
  if (now - lastRebuildAt < REBUILD_MIN_INTERVAL_MS) return false;
  lastRebuildAt = now;

  const retired = activeClient;
  activeClient = createPooledClient();
  globalForDb.postgresClient = activeClient;
  activeWrapped = withQueryDeadline(activeClient);
  // When the five seconds run out, postgres.js terminates every connection and
  // rejects whatever is still pending on them with CONNECTION_DESTROYED. Each
  // such rejection needs a subscriber or it becomes an unhandled rejection:
  // the app's own queries always have one (./query-deadline subscribes as soon
  // as a query is awaited), and the array-type query postgres.js issues on
  // every new connection before running the app's query had none until
  // patches/postgres@3.4.9.patch — see postgres-connection-setup.test.ts.
  retired.end({ timeout: 5 }).catch(() => {
    // The sockets being torn down are the broken ones; errors here are noise.
  });

  console.error(`[db] pool rebuilt (${reason}): ${detail}`);
  Sentry.captureMessage('db-pool-rebuilt', {
    level: 'warning',
    tags: { 'db_pool.rebuild_reason': reason },
    extra: { 'db_pool.rebuild_detail': detail },
  });
  return true;
}

setWedgedQueryHandler(({ sql, ageMs }) => {
  rebuildPool('wedged-query', `wedged for ${ageMs}ms: ${sql}`);
});

/**
 * @design Transparent SELECT retry: a second chance on a fresh connection
 *
 * A connection can swallow a query whole: no answer, no error, on a socket
 * that is otherwise established and on an instance that was never frozen.
 * That was endemic under the transaction pooler (see `USE_SESSION_POOLER`
 * above) and is why this exists — the deadline alone turns such a query into
 * a failed render, whereas the retry turns it into a slow one.
 *
 * On a SELECT deadline, `./query-deadline` asks this dispatcher for a second
 * attempt: retire the suspect pool (debounced — if another victim already
 * rebuilt, the current pool is already fresh) and re-issue the statement on
 * the CURRENT pool. Reads are safe to re-run; writes never take this path
 * (see RETRYABLE_SQL there). Outcomes surface as `db-deadline-retry` —
 * `rescued` means a user saw a slow page instead of an error page.
 */
setDeadlineRetry({
  dispatch: (unsafeArgs) => {
    rebuildPool('deadline-retry', `retrying: ${String(unsafeArgs[0]).slice(0, 300)}`);
    const unsafe = activeClient.unsafe as (...a: unknown[]) => unknown;
    return unsafe(...unsafeArgs) as ReturnType<DeadlineRetry['dispatch']>;
  },
  report: (outcome, sql, retryMs, { deadlineOvershootMs, retryOvershootMs }) => {
    console.error(
      `[db] deadline retry ${outcome} in ${retryMs}ms ` +
        `(deadline overshoot ${deadlineOvershootMs}ms, retry overshoot ${retryOvershootMs}ms): ${sql}`
    );
    Sentry.captureMessage('db-deadline-retry', {
      level: outcome === 'rescued' ? 'info' : 'warning',
      // The overshoots separate a real failure (both ≈ 0) from a timer that
      // fired on thaw after the request had ended — see DeadlineRetryTiming.
      tags: {
        'db_retry.outcome': outcome,
        'db_retry.ms': String(retryMs),
        'db_retry.deadline_overshoot_ms': String(deadlineOvershootMs),
        'db_retry.overshoot_ms': String(retryOvershootMs),
      },
      extra: { 'db_retry.sql': sql },
    });
  },
});

/**
 * @design Waiting out a full pooler instead of failing the render
 *
 * Session mode caps concurrent client connections at the pooler's Pool Size,
 * and going over it is refused immediately rather than queued — so without
 * this a burst (a deploy rollover, where old and new instances briefly share
 * the budget) turns straight into error pages. Production hit exactly that.
 *
 * The refusal is not a pool fault, so unlike the wedge and deadline paths this
 * one deliberately does NOT rebuild: the existing connections are healthy and
 * discarding them would free nothing while costing reconnects. It simply
 * re-issues on the current pool after a short jittered backoff, by which time
 * some other client has usually returned a connection.
 *
 * Re-issuing is safe for writes here, which is what makes it worth doing —
 * see the `setCapacityRetry` TSDoc in `./query-deadline` for why a capacity
 * refusal can be retried when a deadline cannot. That covers `db.transaction()`
 * too: a transaction refused before its callback started is re-opened whole,
 * and reports under the same event with `db_capacity.sql` set to `begin`.
 *
 * Both dispatchers go through `activeClient` rather than the client the first
 * attempt ran on: a wedge or deadline elsewhere may rebuild the pool during
 * the backoff, and the retired client is being `end()`ed, so re-issuing on it
 * would fail for a reason that has nothing to do with the pooler.
 */
setCapacityRetry({
  dispatch: (unsafeArgs) => {
    const unsafe = activeClient.unsafe as (...a: unknown[]) => unknown;
    return unsafe(...unsafeArgs) as ReturnType<DeadlineRetry['dispatch']>;
  },
  begin: (beginArgs) => {
    const begin = activeClient.begin as (...a: unknown[]) => PromiseLike<unknown>;
    return begin(...beginArgs);
  },
  report: (outcome, sql, attempts, waitedMs) => {
    console.error(
      `[db] pooler-at-capacity retry ${outcome} after ${attempts} in ${waitedMs}ms: ${sql}`
    );
    Sentry.captureMessage('db-capacity-retry', {
      level: outcome === 'rescued' ? 'info' : 'warning',
      tags: {
        'db_capacity.outcome': outcome,
        'db_capacity.attempts': String(attempts),
        'db_capacity.waited_ms': String(waitedMs),
      },
      extra: { 'db_capacity.sql': sql },
    });
  },
});

/**
 * @design Pool-drain keepalive: hold the instance awake until the pool is empty
 *
 * The wedges handled above exist because Fluid Compute suspends the instance
 * the moment no request is active, freezing postgres.js's idle-reaper timers
 * with it: connections that would have been closed `idle_timeout` seconds
 * after going idle instead sleep inside the frozen process, silently lose
 * their network path (no RST reaches a frozen process), and wedge the first
 * post-thaw query dispatched on them. The rebuild above cures that symptom;
 * this block removes its cause by making sure the instance is never suspended
 * while the pool still holds connections.
 *
 * Vercel's own remedy for this exact failure class is `attachDatabasePool`
 * from `@vercel/functions` — but its duck-typing recognises pg/mysql/mongo/
 * redis pool shapes only and THROWS `Unsupported database pool type` for a
 * postgres.js client (verified against @vercel/functions 3.7.7 source), so
 * this reimplements the same mechanism on the public `waitUntil` API: every
 * query dispatch or settlement (re)arms a keepalive promise that resolves
 * once the pool has been quiet for the idle timeout plus a margin. By then
 * the reaper has closed every idle connection on a live event loop, and the
 * instance suspends with an empty pool — nothing left to go stale.
 *
 * Arming on dispatch (not just settlement) matters for two windows the
 * settle-side arm cannot cover: a query in flight for a render whose client
 * already disconnected can no longer be frozen mid-flight, and a wedged
 * query's deadline-plus-grace sequence (10s + 5s, see ./query-deadline) now
 * always runs on a live instance, so the pool rebuild fires promptly instead
 * of on the next thaw (a grace timer was once observed firing 6.6s late for
 * exactly that reason).
 *
 * The hold is therefore sized per event, not as one constant. While a query
 * is still in flight the instance must live through the full classification
 * window (deadline + grace) so the wedge handling above can run; once the
 * pool is quiet the only remaining job is the idle reaper, and the hold drops
 * to `idle_timeout` plus a margin. Since virtually every query settles in
 * milliseconds, the quiet-pool hold is what nearly every request pays — and it
 * is billed as provisioned memory on an instance doing nothing. That makes
 * this hold the single largest lever on Fluid Compute cost for this app; see
 * the `IDLE_TIMEOUT_SECONDS` note for the number and its trade-off.
 *
 * Outside Vercel (local dev, tests, `next build` prerendering) `waitUntil`
 * is a no-op because no request context exists; the timer is unref'd so it
 * never holds a dev server or test runner open.
 */
const KEEPALIVE_MARGIN_MS = 500;
/** Hold after the last event while the pool still has a query in flight. */
const INFLIGHT_KEEPALIVE_MS = WEDGE_SETTLE_WINDOW_MS + KEEPALIVE_MARGIN_MS;
/** Hold after the last event once the pool is quiet: let the reaper run. */
const POOL_DRAIN_KEEPALIVE_MS = IDLE_TIMEOUT_SECONDS * 1000 + KEEPALIVE_MARGIN_MS;

let drainTimer: ReturnType<typeof setTimeout> | undefined;
let resolveDrained: (() => void) | undefined;

setQueryActivityHandler(({ inflightCount }) => {
  if (drainTimer) clearTimeout(drainTimer);
  // Settle the previous promise and register a fresh one so the keepalive is
  // anchored to the newest request's context — the same per-event re-arm
  // attachDatabasePool performs for the pools it supports.
  resolveDrained?.();
  const drained = new Promise<void>((resolve) => {
    resolveDrained = resolve;
  });
  waitUntil(drained);
  drainTimer = setTimeout(
    () => {
      drainTimer = undefined;
      resolveDrained?.();
      resolveDrained = undefined;
    },
    inflightCount > 0 ? INFLIGHT_KEEPALIVE_MS : POOL_DRAIN_KEEPALIVE_MS
  );
  // Node-only API, typed loosely because this file compiles under the DOM lib
  // too. Without it a pending keepalive would hold local processes open.
  (drainTimer as { unref?: () => void }).unref?.();
});

/**
 * Stable identity over the swappable client, so the Drizzle instance created
 * once below always reaches the CURRENT pool. Function calls and property
 * reads both delegate; `withQueryDeadline`'s own proxy already returns
 * methods bound to the live client, so no extra binding is needed here.
 */
const clientFacade = new Proxy((() => {}) as unknown as Sql, {
  apply(_target, thisArg, args) {
    return Reflect.apply(activeWrapped as unknown as (...a: unknown[]) => unknown, thisArg, args);
  },
  get(_target, property) {
    return Reflect.get(activeWrapped as object, property);
  },
  has(_target, property) {
    return property in (activeWrapped as object);
  },
});

/**
 * The app's server-side Drizzle client. It connects as a privileged role that
 * bypasses RLS, so every read of user content must apply its own visibility
 * filter (e.g. `publiclyVisible()` in `./games-visibility`). Every query runs
 * under the {@link withQueryDeadline} deadline — a deadlined SELECT may be
 * transparently retried, a write never is — and reaches whichever pool is
 * current, since the pool behind this instance can be rebuilt at runtime.
 */
export const db = drizzle(clientFacade, { schema });

/**
 * Check that the shared pool can reach the database, for the health endpoint.
 *
 * @design Why this does not go through `db`
 * A query issued via Drizzle travels `unsafe()` on the top-level client, which
 * is the path that carries both transparent retries. Neither suits a probe:
 *
 * - The pooler-at-capacity retry would wait out a full pooler for up to a
 *   few seconds and compete with real users for the slot that frees up —
 *   while "the pooler is full" is precisely the outage the probe exists to
 *   report. A health check should say so at once, not paper over it.
 * - The deadline retry rebuilds the pool and re-issues on it. Letting an
 *   unauthenticated, externally scheduled GET decide to tear down the pool
 *   every live request is using is not a probe's call to make.
 *
 * The tagged-template call on the deadline wrapper is the one path that never
 * retries (its fragments cannot be re-issued by value), yet it still counts as
 * an in-flight query for the pool-drain keepalive — so the probe's connection
 * is reaped before the instance suspends, like any other — and still gets the
 * wrapper's deadline and wedge detection if it hangs. It runs on the CURRENT
 * shared pool: the probe never opens a pool of its own, and at most borrows
 * one connection for one trivial statement.
 *
 * `timeoutMs` bounds what the caller waits; see {@link probeDatabase}.
 */
export function pingDatabase(timeoutMs: number): Promise<ProbeOutcome> {
  return probeDatabase(() => activeWrapped`select 1`, timeoutMs);
}

// Re-export schema for convenience
export * from './schema';
export * from './profile-select';
