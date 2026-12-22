import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { profileBioPassedSql, profiles } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { checkUncheckedBios } from './check-unchecked-bios';

// Runs only through `pnpm --filter web test:db`, against the local Supabase,
// in a schema of its own whose `profiles` copies the real table (columns,
// defaults and CHECK constraints): the run's queue then holds only the rows
// this file writes, and the shared `public.profiles` is never touched.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));
// The verdicts are this file's to choose; the check itself has its own tests.
vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@sentry/nextjs');
vi.mock('@/lib/sentry/capture-error');

const check = vi.mocked(checkText);

const schemaName = `bio_check_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

async function insertProfile(bio: string | null, createdAt: string): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO profiles (id, username, bio, created_at)
    VALUES (${id}, ${`u${id.slice(0, 8)}`}, ${bio}, ${createdAt})
  `;
  return id;
}

async function readProfile(id: string) {
  const [row] = await client`
    SELECT bio_check_hash, bio_check_verdict, bio_check_categories, bio_check_failed_at,
           encode(sha256(convert_to(bio, 'UTF8')), 'hex') AS current_hash
    FROM profiles WHERE id = ${id}
  `;
  return row!;
}

async function passed(id: string): Promise<boolean | null> {
  const db = state.db as ReturnType<typeof drizzle>;
  const [row] = await db
    .select({ passed: profileBioPassedSql() })
    .from(profiles)
    .where(eq(profiles.id, id));
  return row!.passed;
}

describe('bio text check cron in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE profiles (LIKE public.profiles INCLUDING ALL)`;
    await client`CREATE TABLE admin_notifications (LIKE public.admin_notifications INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    check.mockReset();
    await client`TRUNCATE profiles`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('takes the bios of live, unbanned members oldest profile first, and records the hash of the judged text', async () => {
    const newer = await insertProfile('newer bio', '2030-01-01T00:00:02Z');
    const older = await insertProfile('older bio — 日本語も', '2030-01-01T00:00:01Z');
    const noBio = await insertProfile(null, '2030-01-01T00:00:00Z');
    const banned = await insertProfile('banned bio', '2030-01-01T00:00:00Z');
    await client`UPDATE profiles SET banned_at = now() WHERE id = ${banned}`;
    const deleted = await insertProfile('deleted bio', '2030-01-01T00:00:00Z');
    await client`UPDATE profiles SET deleted_at = now() WHERE id = ${deleted}`;
    check.mockImplementation(async (text) =>
      text === 'newer bio' ? { verdict: 'flagged', categories: ['INSULTS'] } : { verdict: 'passed' }
    );

    expect(await checkUncheckedBios()).toEqual({ checked: 2, passed: 1, flagged: 1, failed: 0 });

    expect(check.mock.calls.map(([text]) => text)).toEqual(['older bio — 日本語も', 'newer bio']);
    const olderRow = await readProfile(older);
    expect(olderRow.bio_check_verdict).toBe('passed');
    expect(olderRow.bio_check_hash).toBe(olderRow.current_hash);
    expect((await readProfile(newer)).bio_check_verdict).toBe('flagged');
    // The flagged verdict brought one notification for the admin inbox, with
    // nothing on it that points at the member.
    expect(
      await client`SELECT kind, urgency, target_id, dedupe_key FROM admin_notifications`
    ).toEqual([{ kind: 'bio_flagged', urgency: 'action', target_id: null, dedupe_key: null }]);
    for (const id of [noBio, banned, deleted]) {
      expect((await readProfile(id)).bio_check_verdict).toBeNull();
    }
    expect(await passed(older)).toBe(true);
    expect(await passed(newer)).toBe(false);
    // No bio: the predicate is SQL NULL, which a WHERE clause excludes.
    expect(await passed(noBio)).toBeNull();
  });

  it('stores the categories a bio was flagged for, and clears them when the edited bio passes', async () => {
    const id = await insertProfile('rude', '2030-01-01T00:00:00Z');
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS', 'HATE'] });
    await checkUncheckedBios();
    expect((await readProfile(id)).bio_check_categories).toEqual(['INSULTS', 'HATE']);

    await client`UPDATE profiles SET bio = 'polite' WHERE id = ${id}`;
    check.mockResolvedValue({ verdict: 'passed' });
    await checkUncheckedBios();
    expect(await readProfile(id)).toMatchObject({
      bio_check_verdict: 'passed',
      bio_check_categories: null,
    });
  });

  it('puts an edited bio back in the queue, and its earlier pass no longer counts', async () => {
    const id = await insertProfile('original bio', '2030-01-01T00:00:00Z');
    check.mockResolvedValue({ verdict: 'passed' });
    await checkUncheckedBios();
    expect(await passed(id)).toBe(true);

    check.mockClear();
    expect(await checkUncheckedBios()).toMatchObject({ checked: 0 });
    expect(check).not.toHaveBeenCalled();

    await client`UPDATE profiles SET bio = 'edited bio' WHERE id = ${id}`;
    expect(await passed(id)).toBe(false);

    check.mockResolvedValue({ verdict: 'flagged', categories: ['HATE'] });
    expect(await checkUncheckedBios()).toMatchObject({ checked: 1, flagged: 1 });
    expect(check).toHaveBeenCalledWith('edited bio');
  });

  it('writes nothing to a bio that changed while it was being judged', async () => {
    const id = await insertProfile('before', '2030-01-01T00:00:00Z');
    check.mockImplementation(async () => {
      await client`UPDATE profiles SET bio = 'after' WHERE id = ${id}`;
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedBios()).toEqual({ checked: 1, passed: 0, flagged: 0, failed: 0 });
    const row = await readProfile(id);
    expect(row.bio_check_hash).toBeNull();
    expect(row.bio_check_verdict).toBeNull();
  });

  it('marks a bio the check failed on and keeps it out of the queue for six hours', async () => {
    const id = await insertProfile('rejected every time', '2030-01-01T00:00:00Z');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedBios()).toMatchObject({ checked: 1, failed: 1 });
    const row = await readProfile(id);
    expect(row.bio_check_failed_at).not.toBeNull();
    expect(row.bio_check_verdict).toBeNull();

    check.mockClear();
    expect(await checkUncheckedBios()).toMatchObject({ checked: 0 });
    expect(check).not.toHaveBeenCalled();

    await client`
      UPDATE profiles SET bio_check_failed_at = now() - make_interval(hours => 7) WHERE id = ${id}
    `;
    check.mockResolvedValue({ verdict: 'passed' });
    expect(await checkUncheckedBios()).toMatchObject({ checked: 1, passed: 1 });
    expect((await readProfile(id)).bio_check_failed_at).toBeNull();
  });
});
