import { type AddressInfo, type Server, type Socket, createServer } from 'node:net';
import postgres from 'postgres';
import { afterEach, describe, expect, it } from 'vitest';

/**
 * Behaviour of the installed postgres.js when a pool is torn down while one of
 * its connections is still being set up — the moment `rebuildPool` in
 * `./index.ts` creates whenever it retires a pool that had just opened a
 * connection to replace an idle-reaped one.
 *
 * Every new postgres.js connection, before it runs the query that opened it,
 * issues its own catalogue query for array types. That query is awaited inside
 * an async function whose promise the driver drops, so a rejection of it —
 * `CONNECTION_DESTROYED` when `end({ timeout })` gives up and terminates the
 * connection — reached nobody and surfaced as an unhandled rejection. The
 * query that opened the connection is rejected with the same error in the same
 * step, so that error is still delivered to the code that is actually waiting.
 *
 * The server here is an in-process stand-in that speaks just enough of the
 * wire protocol to finish the startup handshake and then never answers
 * anything — the silent pooler connection this app has seen in production.
 */

/** Minimal backend message: type byte, int32 length (including itself), body. */
function message(type: string, body: Buffer = Buffer.alloc(0)): Buffer {
  const header = Buffer.alloc(5);
  header.write(type, 0, 'ascii');
  header.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([header, body]);
}

const AUTHENTICATION_OK = message('R', Buffer.from([0, 0, 0, 0]));
const BACKEND_KEY_DATA = message('K', Buffer.from([0, 0, 0, 1, 0, 0, 0, 2]));
const READY_FOR_QUERY_IDLE = message('Z', Buffer.from('I', 'ascii'));

type SilentServer = { port: number; queriesReceived: () => number; close: () => Promise<void> };

/** Completes startup on every connection, then swallows every query. */
async function startSilentServer(): Promise<SilentServer> {
  const sockets = new Set<Socket>();
  let queries = 0;
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    let started = false;
    socket.on('data', () => {
      if (started) {
        queries += 1;
        return;
      }
      started = true;
      socket.write(Buffer.concat([AUTHENTICATION_OK, BACKEND_KEY_DATA, READY_FOR_QUERY_IDLE]));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as AddressInfo).port,
    queriesReceived: () => queries,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

async function waitFor(condition: () => boolean, timeoutMs = 2_000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > until) throw new Error('condition not met in time');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('postgres.js connection setup during a pool teardown', () => {
  const cleanups: Array<() => Promise<void> | void> = [];
  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  });

  it('delivers CONNECTION_DESTROYED to the waiting query and leaves no unhandled rejection', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    cleanups.push(() => {
      process.off('unhandledRejection', onUnhandled);
    });

    const server = await startSilentServer();
    cleanups.push(() => server.close());

    // Same options as the app's pool where they bear on connection setup;
    // `fetch_types` is left at its default, which is what issues the
    // catalogue query this test is about.
    const sql = postgres({
      host: '127.0.0.1',
      port: server.port,
      user: 'test',
      database: 'test',
      ssl: false,
      prepare: false,
      max: 1,
      connect_timeout: 5,
    });

    const waiting = sql.unsafe('select 1');
    const settled = Promise.resolve(waiting).then(
      () => ({ ok: true as const }),
      (error: unknown) => ({ ok: false as const, error })
    );

    // The handshake is done and the array-type query is on the wire, unanswered.
    await waitFor(() => server.queriesReceived() > 0);

    // What `rebuildPool` does to a retired pool, with a shorter grace period.
    await sql.end({ timeout: 0.05 });

    const outcome = await settled;
    expect(outcome.ok).toBe(false);
    expect((outcome as { error: { code?: string } }).error.code).toBe('CONNECTION_DESTROYED');

    // Unhandled rejections are reported after the microtask queue drains.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(unhandled).toEqual([]);
  });
});
