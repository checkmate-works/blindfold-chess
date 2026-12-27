import { isLoopbackHostname } from '../loopback-host';

/**
 * How the app's connection string reaches Postgres. Derived from the URL so
 * every Sentry event can carry it as a tag (`db.pooler_mode`): connection-level
 * failures differ sharply between modes (see `USE_SESSION_POOLER` in
 * `./index.ts`), and a tag derived at the pool module beats reconstructing
 * which deploy used which URL.
 *
 * - `transaction` — Supavisor transaction mode (port 6543): a backend is
 *   assigned per statement. The mode under which queries were being swallowed.
 * - `session` — Supavisor session mode (pooler host, port 5432): a backend is
 *   pinned to the client connection for its lifetime, bypassing per-statement
 *   backend assignment.
 * - `direct` — no pooler in the path (db.<ref>.supabase.co or any non-pooler
 *   remote host).
 * - `local` — loopback development database.
 * - `unknown` — the URL did not parse; the pool will fail on its own terms.
 */
export type PoolerMode = 'transaction' | 'session' | 'direct' | 'local' | 'unknown';

export function derivePoolerMode(connectionString: string): PoolerMode {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return 'unknown';
  }
  if (isLoopbackHostname(url.hostname)) return 'local';
  if (url.port === '6543') return 'transaction';
  if (url.hostname.includes('pooler.')) return 'session';
  return 'direct';
}

/**
 * Whether a connection string authenticates through Supavisor, which wants
 * the user name qualified with its tenant (`postgres.<tenant>`: the local
 * stack's is `postgres.pooler-dev`, production's is `postgres.<project ref>`).
 * Postgres itself is reached as plain `postgres`. `derivePoolerMode` tags any
 * loopback host `'local'` before looking further, so this is what tells the
 * local pooler from the local direct connection. It is read from the user
 * name rather than the port so that moving the local stack's ports in
 * `apps/web/supabase/config.toml` cannot change the answer.
 */
export function usesSupavisorUser(connectionString: string): boolean {
  try {
    return decodeURIComponent(new URL(connectionString).username).includes('.');
  } catch {
    return false;
  }
}

/**
 * Seconds a pooled connection may sit idle before postgres.js closes it.
 *
 * Two costs grow with this value, and one shrinks:
 *
 * - **Pooler budget.** In session mode an open connection holds one of the
 *   pooler's Pool Size slots whether or not it is running anything, and a
 *   connection over the budget is refused. A render needs its connections for
 *   roughly 0.1 s, so this wait is most of the time a slot is taken. At 3 s,
 *   the pooler's log of three saturations on 2026-12-27 showed most
 *   connections closing 3.0-3.3 s after they opened. Replaying those logs with
 *   a 1 s wait cut the estimated peak demand from 29 to 21, 47 to 31 and 61 to
 *   34 connections, against a Pool Size of 30.
 * - **Billed memory.** The pool-drain keepalive in `./index.ts` must outlast
 *   this wait, so each second here holds an otherwise idle instance awake for
 *   a second after each request. At 20 s that multiplied provisioned-memory
 *   usage roughly twentyfold compared with no hold.
 * - **Reconnects.** A request arriving after a longer gap than this opens a
 *   fresh connection (a TLS handshake and an auth round-trip against the
 *   pooler, in the same region). Queries inside a single render are
 *   milliseconds apart and always reuse one.
 *
 * `CAPACITY_RETRY_BACKOFF_MS` in `./query-deadline` must wait longer than
 * this in total, so that a refused query outlasts connections that were
 * already idle when it was refused; a test holds the two together.
 */
export const IDLE_TIMEOUT_SECONDS = 1;

/**
 * Per-process connection cap for the postgres.js pool.
 *
 * ## Runtime (`isBuildPhase: false`)
 *
 * Session mode halves the cap because each connection pins a Postgres backend
 * for its lifetime and the pooler's "Pool Size" is shared across ALL
 * concurrently-warm Fluid Compute instances — raise the dashboard budget
 * before raising the 5. This axis scales with traffic (more concurrent
 * requests → more warm instances × max each) and is a capacity-planning
 * problem, not a code one.
 *
 * `'local'` gets the same 5 when the connection goes through the local
 * Supavisor pooler (`throughSupavisor`, see `usesSupavisorUser`): since
 * 2026-08-08 local development runs through that pooler in session mode too,
 * and sizing it like production lets local reproduce production's budget
 * arithmetic instead of silently running twice the per-instance connection
 * pressure. A `'local'` connection straight to Postgres still gets 10 —
 * no pooler is in the path there, so nothing to mirror. `derivePoolerMode`'s
 * return value and the `db.pooler_mode` Sentry tag are unaffected; this is a
 * sizing-only distinction.
 *
 * ## Build (`isBuildPhase: true`) — clamp to 2
 *
 * `next build` is a different, traffic-independent axis: static export runs
 * in (CPU cores − 1) worker processes, each of which instantiates this module
 * and therefore its own pool. Nothing bounds (workers × max) against the
 * shared connection ceiling, and the demand only materialises when the
 * persisted Data Cache (`.next/cache/fetch-cache`) is empty — then every
 * `unstable_cache`-backed page misses at once across all workers.
 *
 * Reproduced locally on 2026-08-11 (8 cores → 7 workers, local Supabase,
 * direct 127.0.0.1:54322): a Data-Cache-cold build's pools grew to exactly
 * the available headroom — `max_connections 100` − `superuser_reserved 3` −
 * ~51 baseline connections (25 of them the local Supavisor's own tenant
 * pool) = 46 — then failed the export with SQLSTATE 53300. The same build
 * with a warm Data Cache exported all 1241 pages holding 3 connections.
 * Unclamped worst case is workers × 10, i.e. it grows with core count.
 *
 * The clamp also protects production: Vercel build workers hit the SAME
 * session-pooler Pool Size that live traffic is using, shielded only by the
 * Data Cache surviving across deploys. On a cache-cold deploy, an unclamped
 * build stampede would compete with real users for backends. 2 per worker
 * keeps even a 16-core builder at ≤30 connections while costing only
 * intra-worker queueing of millisecond-scale queries.
 *
 * (Distinct from the 2026-07 "connection black hole" incident — that was the
 * transaction pooler swallowing queries, a mode problem, not exhaustion.)
 */
export function resolvePoolMax(
  poolerMode: PoolerMode,
  isBuildPhase: boolean,
  throughSupavisor = false
): number {
  if (isBuildPhase) return 2;
  if (poolerMode === 'session') return 5;
  if (poolerMode === 'local' && throughSupavisor) return 5;
  return 10;
}
