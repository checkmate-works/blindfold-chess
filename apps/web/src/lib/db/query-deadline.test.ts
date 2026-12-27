import type { Sql } from 'postgres';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { IDLE_TIMEOUT_SECONDS } from './pooler-mode';
import {
  CAPACITY_RETRY_BACKOFF_MS,
  QueryDeadlineError,
  STALE_DEADLINE_OVERSHOOT_MS,
  isPoolerAtCapacity,
  resetInflightRegistryForTests,
  setCapacityRetry,
  setDeadlineRetry,
  setQueryActivityHandler,
  setWedgedQueryHandler,
  withQueryDeadline,
} from './query-deadline';

/**
 * Stand-in for postgres.js's `Query`: a Promise subclass that `values()` and
 * friends mutate and return `this` from, plus a `cancel()`.
 */
class FakeQuery extends Promise<unknown> {
  cancel = vi.fn();
  string = 'select 1';
  isRaw: string | boolean = false;

  values() {
    this.isRaw = 'values';
    return this;
  }

  raw() {
    this.isRaw = true;
    return this;
  }
}

function neverSettles(): FakeQuery {
  return new FakeQuery(() => {});
}

function resolvesWith(value: unknown): FakeQuery {
  return new FakeQuery((resolve) => resolve(value));
}

function fakeClient(overrides: Partial<Record<string, unknown>> = {}): Sql {
  const client = ((..._args: unknown[]) => neverSettles()) as unknown as Record<string, unknown>;
  client.unsafe = vi.fn(() => neverSettles());
  client.begin = vi.fn();
  client.end = vi.fn();
  Object.assign(client, overrides);
  return client as unknown as Sql;
}

beforeEach(() => {
  vi.useFakeTimers();
  resetInflightRegistryForTests();
  setWedgedQueryHandler(undefined);
  setQueryActivityHandler(undefined);
  setDeadlineRetry(undefined);
  setCapacityRetry(undefined);
});

/** The refusal Supavisor sends once its session-mode client budget is full. */
function poolerFullError(): Error {
  return new Error(
    '(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 30'
  );
}

function rejectsWith(error: Error): FakeQuery {
  const q = new FakeQuery((_resolve, rejectQuery) => rejectQuery(error));
  // The rejection is handled by the wrapper, not by this reference.
  q.catch(() => {});
  return q;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('withQueryDeadline', () => {
  it('rejects a query that never answers, naming the SQL', async () => {
    const db = withQueryDeadline(fakeClient());

    const pending = expect(db.unsafe('select * from profiles')).rejects.toBeInstanceOf(
      QueryDeadlineError
    );
    await vi.advanceTimersByTimeAsync(10_000);
    await pending;
  });

  it('attaches where-did-the-time-go diagnostics to the rejection', async () => {
    const db = withQueryDeadline(fakeClient());

    const settled = (db.unsafe('select 1') as Promise<unknown>).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(10_000);
    const error = (await settled) as QueryDeadlineError;

    expect(error).toBeInstanceOf(QueryDeadlineError);
    expect(error.message).toContain('timer overshoot');
    // Fake timers advance the clock without advancing performance.now(), so
    // the measured overshoot clamps to zero.
    expect(error.diagnostics.overshootMs).toBe(0);
    expect(error.diagnostics.inflightCount).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(error.diagnostics.inflightOldest)).toBe(true);
  });

  it('lists other unsettled queries in the diagnostics, oldest first', async () => {
    const wedged = neverSettles();
    wedged.string = 'select pg_sleep(3600)';
    const victim = neverSettles();
    victim.string = 'select 1';
    const queries = [wedged, victim];
    const db = withQueryDeadline(fakeClient({ unsafe: () => queries.shift() }));

    // The wedged query is subscribed first, times out, and its awaiter walks
    // away — but it never settles, so it must stay visible to later victims.
    const wedgedSettled = (db.unsafe('a') as Promise<unknown>).catch(() => {});
    const victimSettled = (db.unsafe('b') as Promise<unknown>).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(10_000);
    await wedgedSettled;
    const error = (await victimSettled) as QueryDeadlineError;

    expect(error).toBeInstanceOf(QueryDeadlineError);
    expect(error.diagnostics.inflightCount).toBe(1);
    expect(error.diagnostics.inflightOldest[0]).toMatchObject({
      sql: 'select pg_sleep(3600)',
      deadlined: true,
    });
  });

  it('cancels the query server-side when the deadline passes', async () => {
    const query = neverSettles();
    const db = withQueryDeadline(fakeClient({ unsafe: () => query }));

    const pending = db.unsafe('select 1').catch(() => {});
    await vi.advanceTimersByTimeAsync(10_000);
    await pending;

    expect(query.cancel).toHaveBeenCalledTimes(1);
  });

  it('passes a query that answers in time straight through', async () => {
    const db = withQueryDeadline(fakeClient({ unsafe: () => resolvesWith([{ id: 1 }]) }));

    await expect(db.unsafe('select 1')).resolves.toEqual([{ id: 1 }]);
  });

  it('keeps the deadline across `.values()`, which drizzle chains', async () => {
    const query = neverSettles();
    const db = withQueryDeadline(fakeClient({ unsafe: () => query }));

    const chained = db.unsafe('select 1').values();
    const pending = expect(chained).rejects.toBeInstanceOf(QueryDeadlineError);
    await vi.advanceTimersByTimeAsync(10_000);
    await pending;

    // The chained call still reached the underlying query.
    expect(query.isRaw).toBe('values');
  });

  it('arms exactly one timer however often the query is awaited', async () => {
    const query = neverSettles();
    const db = withQueryDeadline(fakeClient({ unsafe: () => query }));

    const wrapped = db.unsafe('select 1');
    const first = wrapped.catch(() => 'first');
    const second = wrapped.catch(() => 'second');
    await vi.advanceTimersByTimeAsync(10_000);
    await Promise.all([first, second]);

    expect(query.cancel).toHaveBeenCalledTimes(1);
  });

  it('declares a query wedged when it stays unsettled past the grace period', async () => {
    const handler = vi.fn();
    setWedgedQueryHandler(handler);
    const db = withQueryDeadline(fakeClient());

    const settled = (db.unsafe('select 1') as Promise<unknown>).catch(() => {});
    await vi.advanceTimersByTimeAsync(10_000);
    await settled;
    // The awaiter has its rejection, but the query itself never settled.
    expect(handler).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5_000);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0]).toMatchObject({ sql: 'select 1' });
  });

  it('reports activity on dispatch and again on settlement', async () => {
    const activity = vi.fn();
    setQueryActivityHandler(activity);
    const db = withQueryDeadline(fakeClient({ unsafe: () => resolvesWith([{ id: 1 }]) }));

    // A query only dispatches when first awaited — subscribe to trigger it.
    const pending = (db.unsafe('select 1') as Promise<unknown>).then((rows) => rows);
    expect(activity).toHaveBeenCalledTimes(1); // dispatch
    expect(activity).toHaveBeenLastCalledWith({ inflightCount: 1 });

    await pending;
    expect(activity).toHaveBeenCalledTimes(2); // settlement
    expect(activity).toHaveBeenLastCalledWith({ inflightCount: 0 });
  });

  it('counts every query still in flight at the moment of each event', async () => {
    const activity = vi.fn();
    setQueryActivityHandler(activity);
    const answers: Array<(value: unknown) => void> = [];
    const db = withQueryDeadline(
      fakeClient({ unsafe: () => new FakeQuery((resolve) => answers.push(resolve)) })
    );

    const a = (db.unsafe('select 1') as Promise<unknown>).then((rows) => rows);
    const b = (db.unsafe('select 2') as Promise<unknown>).then((rows) => rows);
    expect(activity).toHaveBeenNthCalledWith(1, { inflightCount: 1 });
    expect(activity).toHaveBeenNthCalledWith(2, { inflightCount: 2 });

    answers[0]!([]);
    await a;
    expect(activity).toHaveBeenNthCalledWith(3, { inflightCount: 1 }); // one still pending

    answers[1]!([]);
    await b;
    expect(activity).toHaveBeenNthCalledWith(4, { inflightCount: 0 }); // pool quiet
  });

  it('reports dispatch activity even for a query that never settles', async () => {
    const activity = vi.fn();
    setQueryActivityHandler(activity);
    const db = withQueryDeadline(fakeClient());

    const settled = (db.unsafe('select 1') as Promise<unknown>).catch(() => {});
    expect(activity).toHaveBeenCalledTimes(1); // dispatch, and never again:
    await vi.advanceTimersByTimeAsync(15_000);
    await settled;
    expect(activity).toHaveBeenCalledTimes(1); // the deadline rejection is not a settlement
  });

  it('does not flag a query whose late answer arrives within the grace period', async () => {
    const handler = vi.fn();
    setWedgedQueryHandler(handler);
    let answerLate!: (value: unknown) => void;
    const query = new FakeQuery((resolve) => {
      answerLate = resolve;
    });
    const db = withQueryDeadline(fakeClient({ unsafe: () => query }));

    const settled = (db.unsafe('select 1') as Promise<unknown>).catch(() => {});
    await vi.advanceTimersByTimeAsync(10_000);
    await settled;

    answerLate([{ id: 1 }]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(handler).not.toHaveBeenCalled();
  });

  describe('deadline retry', () => {
    it('rescues a deadlined select with the retry result, transparently', async () => {
      const retryQuery = resolvesWith([{ count: 42 }]);
      const dispatch = vi.fn(() => retryQuery);
      const report = vi.fn();
      setDeadlineRetry({ dispatch, report });
      const db = withQueryDeadline(fakeClient({ unsafe: () => neverSettles() }));

      const pending = db.unsafe('select count(*) from x', ['p1']) as Promise<unknown>;
      const result = pending.then((rows) => rows);
      await vi.advanceTimersByTimeAsync(10_000);

      await expect(result).resolves.toEqual([{ count: 42 }]);
      expect(dispatch).toHaveBeenCalledWith(['select count(*) from x', ['p1']]);
      expect(report).toHaveBeenCalledWith('rescued', 'select 1', expect.any(Number), {
        deadlineOvershootMs: 0,
        retryOvershootMs: 0,
      });
    });

    it('rejects with the ORIGINAL deadline error when the retry also never answers', async () => {
      const retryQuery = neverSettles();
      setDeadlineRetry({ dispatch: () => retryQuery, report: vi.fn() });
      const db = withQueryDeadline(fakeClient());

      const settled = expect(db.unsafe('select 1') as Promise<unknown>).rejects.toBeInstanceOf(
        QueryDeadlineError
      );
      await vi.advanceTimersByTimeAsync(20_000);
      await settled;

      expect(retryQuery.cancel).toHaveBeenCalledTimes(1);
    });

    it('rejects with the original deadline error when the retry itself rejects', async () => {
      const retryQuery = new FakeQuery((_resolve, reject) =>
        reject(new Error('CONNECTION_DESTROYED'))
      );
      // Mark handled: nothing subscribes until the deadline dispatches it.
      retryQuery.catch(() => {});
      const report = vi.fn();
      setDeadlineRetry({ dispatch: () => retryQuery, report });
      const db = withQueryDeadline(fakeClient());

      const settled = expect(db.unsafe('select 1') as Promise<unknown>).rejects.toBeInstanceOf(
        QueryDeadlineError
      );
      await vi.advanceTimersByTimeAsync(10_000);
      await settled;

      expect(report).toHaveBeenCalledWith(
        'failed',
        'select 1',
        expect.any(Number),
        expect.any(Object)
      );
    });

    it('reports a timed-out retry once, even when its socket is destroyed later', async () => {
      let destroyRetrySocket!: (error: Error) => void;
      const retryQuery = new FakeQuery((_resolve, reject) => {
        destroyRetrySocket = reject;
      });
      const report = vi.fn();
      setDeadlineRetry({ dispatch: () => retryQuery, report });
      const db = withQueryDeadline(fakeClient());

      const settled = expect(db.unsafe('select 1') as Promise<unknown>).rejects.toBeInstanceOf(
        QueryDeadlineError
      );
      await vi.advanceTimersByTimeAsync(20_000);
      await settled;
      // The next pool rebuild tears the wedged socket down, long after the
      // caller already got its error.
      destroyRetrySocket(new Error('CONNECTION_DESTROYED'));
      await vi.advanceTimersByTimeAsync(0);

      expect(report).toHaveBeenCalledTimes(1);
      expect(report).toHaveBeenCalledWith(
        'failed',
        'select 1',
        expect.any(Number),
        expect.any(Object)
      );
    });

    it('does not report a rescue for a retry that answered after it was abandoned', async () => {
      let answerLate!: (value: unknown) => void;
      const retryQuery = new FakeQuery((resolve) => {
        answerLate = resolve;
      });
      const report = vi.fn();
      setDeadlineRetry({ dispatch: () => retryQuery, report });
      const db = withQueryDeadline(fakeClient());

      const settled = expect(db.unsafe('select 1') as Promise<unknown>).rejects.toBeInstanceOf(
        QueryDeadlineError
      );
      await vi.advanceTimersByTimeAsync(20_000);
      await settled;
      answerLate([{ id: 1 }]);
      await vi.advanceTimersByTimeAsync(0);

      expect(report).toHaveBeenCalledTimes(1);
      expect(report).toHaveBeenCalledWith(
        'failed',
        'select 1',
        expect.any(Number),
        expect.any(Object)
      );
    });

    it('says how late the retry deadline fired when the process was suspended under it', async () => {
      // Fake timers do not advance performance.now(), so drive it by hand: the
      // original deadline fires on time, then the instance sleeps 5 minutes
      // with the retry's deadline pending and fires it on thaw.
      let now = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      const report = vi.fn();
      setDeadlineRetry({ dispatch: () => neverSettles(), report });
      const db = withQueryDeadline(fakeClient());

      const settled = expect(db.unsafe('select 1') as Promise<unknown>).rejects.toBeInstanceOf(
        QueryDeadlineError
      );
      now = 10_000;
      await vi.advanceTimersByTimeAsync(10_000);
      now = 320_000;
      await vi.advanceTimersByTimeAsync(10_000);
      await settled;

      expect(report).toHaveBeenCalledWith('failed', 'select 1', 310_000, {
        deadlineOvershootMs: 0,
        retryOvershootMs: 300_000,
      });
    });

    it('does not retry a deadline that fired on thaw, long after its caller left', async () => {
      // The instance was suspended with the query pending; its deadline fires
      // when a later request wakes it, well past the stale threshold.
      let now = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      const dispatch = vi.fn(() => neverSettles());
      const report = vi.fn();
      setDeadlineRetry({ dispatch, report });
      const db = withQueryDeadline(fakeClient());

      const settled = expect(db.unsafe('select 1') as Promise<unknown>).rejects.toSatisfy(
        (error) =>
          error instanceof QueryDeadlineError &&
          error.diagnostics.overshootMs === STALE_DEADLINE_OVERSHOOT_MS
      );
      now = 10_000 + STALE_DEADLINE_OVERSHOOT_MS;
      await vi.advanceTimersByTimeAsync(10_000);
      await settled;

      expect(dispatch).not.toHaveBeenCalled();
      expect(report).not.toHaveBeenCalled();
    });

    it('still retries a deadline that fired a few seconds late, with its caller waiting', async () => {
      let now = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      const dispatch = vi.fn(() => resolvesWith([{ ok: true }]));
      setDeadlineRetry({ dispatch, report: vi.fn() });
      const db = withQueryDeadline(fakeClient());

      const result = (db.unsafe('select 1') as Promise<unknown>).then((rows) => rows);
      now = 10_000 + STALE_DEADLINE_OVERSHOOT_MS - 1;
      await vi.advanceTimersByTimeAsync(10_000);

      await expect(result).resolves.toEqual([{ ok: true }]);
      expect(dispatch).toHaveBeenCalledTimes(1);
    });

    it('never retries a write', async () => {
      const dispatch = vi.fn();
      setDeadlineRetry({ dispatch, report: vi.fn() });
      const db = withQueryDeadline(fakeClient());

      const settled = expect(
        db.unsafe('insert into x values (1)') as Promise<unknown>
      ).rejects.toBeInstanceOf(QueryDeadlineError);
      await vi.advanceTimersByTimeAsync(10_000);
      await settled;

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('never retries inside a transaction', async () => {
      const dispatch = vi.fn();
      setDeadlineRetry({ dispatch, report: vi.fn() });
      let innerPromise!: Promise<unknown>;
      const begin = vi.fn((callback: (tx: Sql) => unknown) => {
        const inner = fakeClient();
        return Promise.resolve(callback(inner));
      });
      const db = withQueryDeadline(fakeClient({ begin }));

      await db.begin(async (tx) => {
        innerPromise = expect(tx.unsafe('select 1') as Promise<unknown>).rejects.toBeInstanceOf(
          QueryDeadlineError
        );
        await vi.advanceTimersByTimeAsync(10_000);
        await innerPromise;
      });

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('replays chained `.values()` onto the retry query', async () => {
      const retryQuery = resolvesWith([['a']]);
      setDeadlineRetry({ dispatch: () => retryQuery, report: vi.fn() });
      const db = withQueryDeadline(fakeClient({ unsafe: () => neverSettles() }));

      const wrapped = db.unsafe('select 1') as unknown as FakeQuery;
      const result = wrapped.values().then((rows: unknown) => rows);
      await vi.advanceTimersByTimeAsync(10_000);

      await expect(result).resolves.toEqual([['a']]);
      expect(retryQuery.isRaw).toBe('values');
    });

    it('still lets a genuinely late original answer win before the retry settles', async () => {
      let answerLate!: (value: unknown) => void;
      const original = new FakeQuery((resolve) => {
        answerLate = resolve;
      });
      const retryQuery = neverSettles();
      setDeadlineRetry({ dispatch: () => retryQuery, report: vi.fn() });
      const db = withQueryDeadline(fakeClient({ unsafe: () => original }));

      const result = (db.unsafe('select 1') as Promise<unknown>).then((rows) => rows);
      await vi.advanceTimersByTimeAsync(12_000);
      answerLate([{ id: 7 }]);

      await expect(result).resolves.toEqual([{ id: 7 }]);
    });
  });

  it('gives the transaction client a deadline too', async () => {
    const query = neverSettles();
    const transactionClient = fakeClient({ unsafe: () => query });
    const db = withQueryDeadline(
      fakeClient({
        begin: (callback: (sql: Sql) => unknown) => callback(transactionClient),
      })
    );

    const pending = (
      db.begin(async (tx) => tx.unsafe('insert into x values (1)')) as Promise<unknown>
    ).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(await pending).toBeInstanceOf(QueryDeadlineError);
  });

  it('leaves non-query members of the client alone', () => {
    const end = vi.fn();
    const db = withQueryDeadline(fakeClient({ end }));

    db.end();

    expect(end).toHaveBeenCalledTimes(1);
  });
});

describe('pooler-at-capacity retry', () => {
  it('recognises both pooler wordings and nothing else', () => {
    expect(isPoolerAtCapacity(poolerFullError())).toBe(true);
    expect(isPoolerAtCapacity(new Error('max client connections reached, limit: 200'))).toBe(true);
    expect(isPoolerAtCapacity(new Error('Tenant or user not found'))).toBe(false);
    expect(isPoolerAtCapacity(new Error('duplicate key value violates unique constraint'))).toBe(
      false
    );
    expect(isPoolerAtCapacity(undefined)).toBe(false);
  });

  it('keeps retrying for longer than an idle connection holds its slot, even without jitter', () => {
    const shortestTotalWaitMs = CAPACITY_RETRY_BACKOFF_MS.reduce((sum, step) => sum + step, 0);
    expect(shortestTotalWaitMs).toBeGreaterThan(IDLE_TIMEOUT_SECONDS * 1000);
  });

  it('waits out a full pooler and resolves the caller transparently', async () => {
    const queries = [rejectsWith(poolerFullError()), resolvesWith([{ id: 1 }])];
    const db = withQueryDeadline(fakeClient({ unsafe: () => queries.shift() }));
    const report = vi.fn();
    setCapacityRetry({ dispatch: () => queries.shift(), report, begin: vi.fn() });

    // Subscribing is what dispatches the query, so it must precede the clock.
    const settled = (db.unsafe('insert into likes values (1)') as Promise<unknown>).then((r) => r);
    await vi.advanceTimersByTimeAsync(400);

    await expect(settled).resolves.toEqual([{ id: 1 }]);
    expect(report).toHaveBeenCalledWith('rescued', expect.any(String), 1, expect.any(Number));
  });

  it('re-issues writes, which the deadline retry must never do', async () => {
    const queries = [rejectsWith(poolerFullError()), resolvesWith([])];
    const db = withQueryDeadline(fakeClient({ unsafe: () => queries.shift() }));
    const dispatch = vi.fn(() => queries.shift());
    setCapacityRetry({ dispatch, report: vi.fn(), begin: vi.fn() });

    const settled = (
      db.unsafe('update profiles set display_name = $1', ['x']) as Promise<unknown>
    ).then((r) => r);
    await vi.advanceTimersByTimeAsync(400);
    await settled;

    expect(dispatch).toHaveBeenCalledWith(['update profiles set display_name = $1', ['x']]);
  });

  it('gives up after the backoff list and reports the original refusal', async () => {
    const alwaysFull = () => rejectsWith(poolerFullError());
    const db = withQueryDeadline(fakeClient({ unsafe: alwaysFull }));
    const report = vi.fn();
    setCapacityRetry({ dispatch: alwaysFull, report, begin: vi.fn() });

    const settled = (db.unsafe('select 1') as Promise<unknown>).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(3_000);
    const error = (await settled) as Error;

    expect(error.message).toContain('EMAXCONNSESSION');
    expect(report).toHaveBeenCalledWith(
      'failed',
      expect.any(String),
      CAPACITY_RETRY_BACKOFF_MS.length,
      expect.any(Number)
    );
  });

  it('abandons a hung attempt: cancels it, fails the caller, never reports rescued', async () => {
    const hungAttempt = neverSettles();
    const queries = [rejectsWith(poolerFullError())];
    const db = withQueryDeadline(fakeClient({ unsafe: () => queries.shift() }));
    const report = vi.fn();
    setCapacityRetry({ dispatch: () => hungAttempt, report, begin: vi.fn() });

    const settled = (db.unsafe('select 1') as Promise<unknown>).catch((e: unknown) => e);
    // Backoff (≤300ms jittered) + the 2s attempt timeout, well before the 10s
    // deadline — the caller must be answered by the attempt timer, not by the
    // original query's deadline path.
    await vi.advanceTimersByTimeAsync(3_000);
    const error = (await settled) as Error;

    expect(error.message).toContain('EMAXCONNSESSION');
    expect(hungAttempt.cancel).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith('failed', expect.any(String), 1, expect.any(Number));
  });

  it('hands back a non-capacity error from a retry instead of masking it', async () => {
    const queries = [rejectsWith(poolerFullError()), rejectsWith(new Error('syntax error'))];
    const db = withQueryDeadline(fakeClient({ unsafe: () => queries.shift() }));
    setCapacityRetry({ dispatch: () => queries.shift(), report: vi.fn(), begin: vi.fn() });

    const settled = (db.unsafe('select bogus') as Promise<unknown>).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(400);

    expect((await settled) as Error).toHaveProperty('message', 'syntax error');
  });

  it('leaves ordinary query errors alone', async () => {
    const db = withQueryDeadline(fakeClient({ unsafe: () => rejectsWith(new Error('boom')) }));
    const dispatch = vi.fn();
    setCapacityRetry({ dispatch, report: vi.fn(), begin: vi.fn() });

    await expect(db.unsafe('select 1')).rejects.toThrow('boom');
    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe('pooler-at-capacity retry of a transaction begin', () => {
  type Callback = (tx: Sql) => unknown;

  /** A `begin` the pooler refuses before it ever reaches the callback. */
  function refusedBegin() {
    return vi.fn((_callback: Callback) => Promise.reject(poolerFullError()));
  }

  /** A `begin` that gets a connection and runs the callback to completion. */
  function workingBegin() {
    return vi.fn((callback: Callback) => Promise.resolve(callback(fakeClient())));
  }

  it('re-runs the whole begin(callback) through the retry and resolves transparently', async () => {
    const retryBegin = workingBegin();
    const report = vi.fn();
    setCapacityRetry({
      dispatch: vi.fn(),
      report,
      begin: (args) => retryBegin(args[0] as Callback),
    });
    const db = withQueryDeadline(fakeClient({ begin: refusedBegin() }));
    const callback = vi.fn(async () => 'committed');

    const settled = db.begin(callback) as Promise<unknown>;
    await vi.advanceTimersByTimeAsync(400);

    await expect(settled).resolves.toBe('committed');
    expect(retryBegin).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith('rescued', 'begin', 1, expect.any(Number));
  });

  it('passes the begin options through to the retry', async () => {
    const retryBegin = vi.fn((_options: unknown, callback: Callback) =>
      Promise.resolve(callback(fakeClient()))
    );
    setCapacityRetry({
      dispatch: vi.fn(),
      report: vi.fn(),
      begin: (args) => retryBegin(args[0], args[1] as Callback),
    });
    const db = withQueryDeadline(
      fakeClient({ begin: vi.fn(() => Promise.reject(poolerFullError())) })
    );

    const settled = (
      db.begin as unknown as (options: string, callback: Callback) => Promise<unknown>
    )('read write', async () => 'ok');
    await vi.advanceTimersByTimeAsync(400);

    await expect(settled).resolves.toBe('ok');
    expect(retryBegin).toHaveBeenCalledWith('read write', expect.any(Function));
  });

  it('never re-runs a callback that already started, whatever the error looks like', async () => {
    // Once the callback runs, statements may have reached Postgres: running it
    // again could apply the transaction's writes twice.
    const retryBegin = vi.fn();
    setCapacityRetry({ dispatch: vi.fn(), report: vi.fn(), begin: retryBegin });
    const begin = vi.fn(async (callback: Callback) => {
      await callback(fakeClient());
      throw poolerFullError();
    });
    const db = withQueryDeadline(fakeClient({ begin }));
    const callback = vi.fn(async () => {});

    const settled = (db.begin(callback) as Promise<unknown>).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(2_000);

    expect((await settled) as Error).toHaveProperty(
      'message',
      expect.stringContaining('EMAXCONNSESSION')
    );
    expect(callback).toHaveBeenCalledTimes(1);
    expect(retryBegin).not.toHaveBeenCalled();
  });

  it('stops retrying once a retried callback has started', async () => {
    const retryBegin = vi.fn(async (callback: Callback) => {
      await callback(fakeClient());
      throw poolerFullError();
    });
    const report = vi.fn();
    setCapacityRetry({
      dispatch: vi.fn(),
      report,
      begin: (args) => retryBegin(args[0] as Callback),
    });
    const db = withQueryDeadline(fakeClient({ begin: refusedBegin() }));
    const callback = vi.fn(async () => {});

    const settled = (db.begin(callback) as Promise<unknown>).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(2_000);
    await settled;

    expect(retryBegin).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledTimes(1);
    // The pooler did let the transaction in; how it ended is its own business.
    expect(report).toHaveBeenCalledWith('rescued', 'begin', 1, expect.any(Number));
  });

  it('gives up after the backoff list and rejects with the original refusal', async () => {
    const retryBegin = refusedBegin();
    const report = vi.fn();
    setCapacityRetry({
      dispatch: vi.fn(),
      report,
      begin: (args) => retryBegin(args[0] as Callback),
    });
    const db = withQueryDeadline(fakeClient({ begin: refusedBegin() }));
    const callback = vi.fn();

    const settled = (db.begin(callback) as Promise<unknown>).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(3_000);

    expect((await settled) as Error).toHaveProperty(
      'message',
      expect.stringContaining('EMAXCONNSESSION')
    );
    expect(retryBegin).toHaveBeenCalledTimes(CAPACITY_RETRY_BACKOFF_MS.length);
    expect(callback).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledWith(
      'failed',
      'begin',
      CAPACITY_RETRY_BACKOFF_MS.length,
      expect.any(Number)
    );
  });

  it('abandons a retry stuck acquiring a connection, and never runs its callback later', async () => {
    let connectionArrives: (() => Promise<unknown>) | undefined;
    const report = vi.fn();
    setCapacityRetry({
      dispatch: vi.fn(),
      report,
      // Stands in for postgres.js: once a connection is had, the callback runs
      // and its outcome settles the begin promise.
      begin: (args) =>
        new Promise((resolve, reject) => {
          connectionArrives = () =>
            Promise.resolve()
              .then(() => (args[0] as Callback)(fakeClient()))
              .then(resolve, reject);
        }),
    });
    const db = withQueryDeadline(fakeClient({ begin: refusedBegin() }));
    const callback = vi.fn(async () => 'committed');

    const settled = (db.begin(callback) as Promise<unknown>).catch((e: unknown) => e);
    // Backoff (≤300ms jittered) + the 2s attempt timeout.
    await vi.advanceTimersByTimeAsync(3_000);

    expect((await settled) as Error).toHaveProperty(
      'message',
      expect.stringContaining('EMAXCONNSESSION')
    );
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith('failed', 'begin', 1, expect.any(Number));

    // The caller already has its answer, so a connection arriving now must not
    // run the transaction behind its back.
    await connectionArrives!();
    expect(callback).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('does not cut short a retried transaction that outlasts the attempt timeout', async () => {
    setCapacityRetry({
      dispatch: vi.fn(),
      report: vi.fn(),
      // The connection takes a moment to arrive, as it would for postgres.js.
      begin: async (args) => {
        await new Promise((wake) => setTimeout(wake, 100));
        return (args[0] as Callback)(fakeClient());
      },
    });
    const db = withQueryDeadline(fakeClient({ begin: refusedBegin() }));

    const settled = (
      db.begin(async () => {
        await new Promise((wake) => setTimeout(wake, 5_000));
        return 'slow but fine';
      }) as Promise<unknown>
    ).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(6_000);

    expect(await settled).toBe('slow but fine');
  });

  it('hands back a non-capacity error from a retry instead of masking it', async () => {
    setCapacityRetry({
      dispatch: vi.fn(),
      report: vi.fn(),
      begin: () => Promise.reject(new Error('Tenant or user not found')),
    });
    const db = withQueryDeadline(fakeClient({ begin: refusedBegin() }));

    const settled = (db.begin(async () => {}) as Promise<unknown>).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(400);

    expect((await settled) as Error).toHaveProperty('message', 'Tenant or user not found');
  });

  it('leaves an ordinary begin error alone', async () => {
    const retryBegin = vi.fn();
    setCapacityRetry({ dispatch: vi.fn(), report: vi.fn(), begin: retryBegin });
    const db = withQueryDeadline(
      fakeClient({ begin: vi.fn(() => Promise.reject(new Error('boom'))) })
    );

    await expect(db.begin(async () => {})).rejects.toThrow('boom');
    expect(retryBegin).not.toHaveBeenCalled();
  });

  it('never retries a savepoint, which lives inside a transaction already under way', async () => {
    const retryBegin = vi.fn();
    setCapacityRetry({ dispatch: vi.fn(), report: vi.fn(), begin: retryBegin });
    const transactionClient = fakeClient({
      savepoint: vi.fn(() => Promise.reject(poolerFullError())),
    });
    const db = withQueryDeadline(
      fakeClient({ begin: (callback: Callback) => Promise.resolve(callback(transactionClient)) })
    );

    const settled = (
      db.begin(async (tx) =>
        (tx as unknown as { savepoint: (cb: Callback) => Promise<unknown> }).savepoint(
          async () => {}
        )
      ) as Promise<unknown>
    ).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(2_000);

    expect((await settled) as Error).toHaveProperty(
      'message',
      expect.stringContaining('EMAXCONNSESSION')
    );
    expect(retryBegin).not.toHaveBeenCalled();
  });

  it('rejects with the raw refusal when no capacity retry is registered', async () => {
    const db = withQueryDeadline(fakeClient({ begin: refusedBegin() }));

    await expect(db.begin(async () => {})).rejects.toThrow('EMAXCONNSESSION');
  });

  it('still gives the retried transaction client a deadline', async () => {
    const query = neverSettles();
    setCapacityRetry({
      dispatch: vi.fn(),
      report: vi.fn(),
      begin: (args) => Promise.resolve((args[0] as Callback)(fakeClient({ unsafe: () => query }))),
    });
    const db = withQueryDeadline(fakeClient({ begin: refusedBegin() }));

    const settled = (
      db.begin(async (tx) => tx.unsafe('insert into x values (1)')) as Promise<unknown>
    ).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(11_000);

    expect(await settled).toBeInstanceOf(QueryDeadlineError);
  });
});
