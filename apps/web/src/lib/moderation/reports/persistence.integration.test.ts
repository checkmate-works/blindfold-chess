import { redactReportEvidence } from '@/app/admin/reports/_actions/redactReportEvidence';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Sql } from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { contentReports, db } from '@/lib/db';

import { deliverReportDigest } from './notification-delivery';
import { getReportedTargetDetail, listReportedTargets } from './queue';
import { withReportResolutionClaim } from './resolution-claim';
import { recordReportResolution } from './resolve';
import { submitContentReport } from './submit';

const harness = vi.hoisted(() => ({ client: undefined as Sql | undefined, send: vi.fn() }));
// eslint-disable-next-line turbo/no-undeclared-env-vars -- Dedicated disposable database only; no application credentials.
const testUrl = process.env.UGC_MODERATION_TEST_DATABASE_URL;
vi.mock('@/lib/db', async () => {
  const schema = await import('@/lib/db/schema');
  // eslint-disable-next-line turbo/no-undeclared-env-vars -- Explicit opt-in, never fall back to the shared database.
  const url = process.env.UGC_MODERATION_TEST_DATABASE_URL;
  if (!url) return { ...schema, db: undefined };
  const parsed = new URL(url);
  if (
    parsed.hostname !== '127.0.0.1' ||
    parsed.pathname !== '/ugc_review_test' ||
    parsed.port === '54322'
  ) {
    throw new Error('Use only the disposable ugc_review_test database');
  }
  const { default: postgres } = await import('postgres');
  const { drizzle } = await import('drizzle-orm/postgres-js');
  harness.client = postgres(url, { max: 10 });
  return { ...schema, db: drizzle(harness.client, { schema }) };
});
vi.mock('./targets', () => ({
  loadReportTarget: async () => ({
    authorId: null,
    authorUsername: null,
    snapshot: { title: null, body: 'text', context: {}, attachments: [] },
    contentHash: 'a'.repeat(64),
  }),
}));
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { submitContentReportRequest: {} },
  checkRateLimit: async () => ({ success: true }),
}));
vi.mock('@/app/admin/_lib/auth', () => ({ requireAdmin: async () => ({ userId: actorId }) }));
vi.mock('@/lib/security/client-ip', () => ({ getClientIp: async () => null }));
vi.mock('resend', () => ({
  Resend: vi.fn(function () {
    return { emails: { send: harness.send } };
  }),
}));

const reporterId = randomUUID();
const actorId = randomUUID();
const snapshot = { title: null, body: 'text', context: {}, attachments: [] };
const input = (targetId = randomUUID()) => ({
  reporterId,
  targetType: 'topic_post',
  targetId,
  reason: 'spam',
  details: null,
});
const email = { subject: 'Reports', html: '<p>Counts only</p>' };
const digest = {
  from: 'from@example.com',
  to: 'to@example.com',
  reminderReportIds: [],
  buildEmail: () => email,
};

describe.skipIf(!testUrl)('moderation persistence in disposable PostgreSQL', () => {
  beforeAll(async () => {
    const sql = harness.client!;
    await sql.unsafe(
      "DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF; IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF; END $$; DROP SCHEMA public CASCADE; CREATE SCHEMA public; DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);"
    );
    const initial = readFileSync('drizzle/20260314212541_create_tables.sql', 'utf8');
    await sql.unsafe(initial.match(/CREATE TABLE "moderation_actions" \([\s\S]*?\n\);/)![0]);
    await sql.unsafe(
      'CREATE TABLE profiles(id uuid PRIMARY KEY, username text, banned_at timestamptz, deleted_at timestamptz); CREATE TABLE game_tokens(id uuid PRIMARY KEY); INSERT INTO game_tokens(id) VALUES (gen_random_uuid()); CREATE TABLE user_blocks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), blocker_id uuid NOT NULL, blocked_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());'
    );
    for (const file of [
      '20261206001448_create_content_reports_and_terms_acceptances.sql',
      '20261206110340_anonymous_game_terms_consent.sql',
      '20261206110646_report_resolution_claims.sql',
      '20261206110941_report_notification_batches.sql',
    ]) {
      await sql.begin(async (tx) => {
        await tx.unsafe(readFileSync(`drizzle/${file}`, 'utf8'));
      });
    }
    const grants = readFileSync('drizzle/supabase/foreign_keys_and_grants.sql', 'utf8');
    await sql.unsafe(
      grants.match(/CREATE OR REPLACE FUNCTION public.ensure_auth_users_fk[\s\S]*?\$fn\$;/)![0]
    );
    for (const line of grants
      .split('\n')
      .filter((line) =>
        /^(SELECT public.ensure_auth_users_fk|REVOKE ALL).*\b(content_reports|terms_acceptances)\b/.test(
          line
        )
      ))
      await sql.unsafe(line);
    const policies = readFileSync('drizzle/supabase/rls_policies.sql', 'utf8');
    for (const line of policies
      .split('\n')
      .filter((line) => /^ALTER TABLE "(content_reports|terms_acceptances)"/.test(line)))
      await sql.unsafe(line);
    await sql`INSERT INTO auth.users(id) VALUES (${reporterId}), (${actorId})`;
  });
  beforeEach(async () => {
    await harness.client!.unsafe(
      'TRUNCATE content_reports, moderation_actions, report_resolution_claims, report_notification_batches, terms_acceptances'
    );
    harness.send.mockReset().mockResolvedValue({ error: null, data: { id: 'email' } });
  });
  afterAll(async () => {
    await harness.client?.end();
  });

  it('keeps the daily total at 20 with parallel requests from 19 existing reports', async () => {
    await db.insert(contentReports).values(
      Array.from({ length: 19 }, () => ({
        reporterId,
        targetType: 'topic_post' as const,
        targetId: randomUUID(),
        reason: 'spam' as const,
        contentHash: 'a'.repeat(64),
        contentSnapshot: snapshot,
      }))
    );
    const outcomes = await Promise.all(
      Array.from({ length: 8 }, () => submitContentReport(input()))
    );
    expect(outcomes.filter((result) => 'success' in result)).toHaveLength(1);
    expect(await harness.client!`SELECT count(*)::int AS n FROM content_reports`).toEqual([
      { n: 20 },
    ]);
  });
  it('deduplicates parallel submissions of the same content', async () => {
    const report = input();
    const outcomes = await Promise.all(
      Array.from({ length: 5 }, () => submitContentReport(report))
    );
    expect(outcomes.every((result) => 'success' in result)).toBe(true);
    expect(await harness.client!`SELECT count(*)::int AS n FROM content_reports`).toEqual([
      { n: 1 },
    ]);
  });
  it('executes queue aggregation and closes only the reviewed report IDs with an audit row', async () => {
    const targetId = randomUUID();
    const [first] = await db
      .insert(contentReports)
      .values({
        reporterId,
        targetType: 'topic_post',
        targetId,
        reason: 'spam',
        contentHash: 'a'.repeat(64),
        contentSnapshot: snapshot,
      })
      .returning();
    await db.insert(contentReports).values({
      reporterId,
      targetType: 'topic_post',
      targetId,
      reason: 'harassment',
      contentHash: 'b'.repeat(64),
      contentSnapshot: { ...snapshot, body: 'changed' },
      createdAt: new Date(Date.now() + 1000),
    });
    const queue = await listReportedTargets({ status: 'open', page: 1, pageSize: 20 });
    expect(queue.totalCount).toBe(1);
    expect(queue.rows[0]).toMatchObject({
      reportCount: 2,
      latestSnapshot: { body: 'changed' },
      reasonCounts: { spam: 1, harassment: 1 },
    });
    expect(queue.rows[0].firstReportedAt).toBeInstanceOf(Date);
    await recordReportResolution({
      reportIds: [first.id],
      targetType: 'topic_post',
      targetId,
      resolution: 'dismiss',
      actorId,
      reason: 'Reviewed',
      ipAddress: null,
    });
    const detail = await getReportedTargetDetail('topic_post', targetId);
    expect(detail?.reports.map((report) => report.status)).toEqual(['dismissed', 'open']);
    expect(await harness.client!`SELECT count(*)::int AS n FROM moderation_actions`).toEqual([
      { n: 1 },
    ]);
  });
  it('allows only one simultaneous moderator to own a target', async () => {
    const entered = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const first = withReportResolutionClaim('topic_post:one', async () => {
      entered.resolve();
      await finish.promise;
      return true;
    });
    await entered.promise;
    try {
      expect(await withReportResolutionClaim('topic_post:one', async () => false)).toEqual({
        error: 'reportResolutionBusy',
      });
    } finally {
      finish.resolve();
    }
    expect(await first).toBe(true);
  });
  it('reuses a notification payload across concurrent sends and after a completion rollback', async () => {
    const [report] = await db
      .insert(contentReports)
      .values({
        reporterId,
        targetType: 'topic_post',
        targetId: randomUUID(),
        reason: 'spam',
        contentHash: 'a'.repeat(64),
        contentSnapshot: snapshot,
      })
      .returning();
    const batch = { ...digest, newReportIds: [report.id] };
    const now = new Date();
    await harness.client!.unsafe(
      "CREATE FUNCTION fail_notification_stamp() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'stamp failed'; END $$; CREATE TRIGGER fail_stamp BEFORE UPDATE ON report_notification_batches FOR EACH ROW EXECUTE FUNCTION fail_notification_stamp();"
    );
    const outcomes = await Promise.allSettled([
      deliverReportDigest(batch, 'test', now),
      deliverReportDigest(batch, 'test', now),
    ]);
    expect(outcomes.every((result) => result.status === 'rejected')).toBe(true);
    const firstSend = harness.send.mock.calls[0];
    expect(
      harness.send.mock.calls.every((call) => JSON.stringify(call) === JSON.stringify(firstSend))
    ).toBe(true);
    await harness.client!.unsafe(
      'DROP TRIGGER fail_stamp ON report_notification_batches; DROP FUNCTION fail_notification_stamp();'
    );
    await deliverReportDigest(
      { ...batch, buildEmail: () => ({ ...email, subject: 'Different input' }) },
      'test',
      new Date(now.getTime() + 1000)
    );
    expect(harness.send.mock.calls.at(-1)).toEqual(firstSend);
    expect(
      await harness.client!`SELECT count(*)::int AS n FROM report_notification_batches WHERE sent_at IS NOT NULL`
    ).toEqual([{ n: 1 }]);
  });
  it('erases only reviewed evidence and rolls back erasure if its audit cannot be written', async () => {
    const targetId = randomUUID();
    const values = {
      reporterId,
      targetType: 'user' as const,
      targetId,
      reason: 'privacy' as const,
      contentSnapshot: { ...snapshot, title: 'private-name' },
      details: 'personal details',
      contentHash: 'a'.repeat(64),
    };
    const [first] = await db.insert(contentReports).values(values).returning();
    const [later] = await db
      .insert(contentReports)
      .values({ ...values, contentHash: 'b'.repeat(64) })
      .returning();
    const decision = {
      targetType: 'user',
      targetId,
      reportIds: [first.id],
      reason: 'Retention review',
    };
    await harness.client!.unsafe(
      "CREATE FUNCTION fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit failed'; END $$; CREATE TRIGGER fail_audit BEFORE INSERT ON moderation_actions FOR EACH ROW EXECUTE FUNCTION fail_audit();"
    );
    expect(await redactReportEvidence(decision)).toEqual({ error: 'failedToRedactEvidence' });
    const [before] =
      await harness.client!`SELECT content_snapshot FROM content_reports WHERE id = ${first.id}`;
    expect(before.content_snapshot.title).toBe('private-name');
    await harness.client!.unsafe(
      'DROP TRIGGER fail_audit ON moderation_actions; DROP FUNCTION fail_audit();'
    );
    expect(await redactReportEvidence(decision)).toEqual({ success: true });
    const [erased] =
      await harness.client!`SELECT content_snapshot, details, content_hash FROM content_reports WHERE id = ${first.id}`;
    expect(erased).toMatchObject({
      details: null,
      content_snapshot: { title: null, body: null, attachments: [] },
      content_hash: values.contentHash,
    });
    const [untouched] =
      await harness.client!`SELECT content_snapshot FROM content_reports WHERE id = ${later.id}`;
    expect(untouched.content_snapshot.title).toBe('private-name');
    const [audit] = await harness.client!`SELECT action, metadata FROM moderation_actions`;
    expect(audit).toEqual({ action: 'redact_report', metadata: { reportIds: [first.id] } });
  });
  it('adds nullable consent metadata without changing legacy guest tokens', async () => {
    expect(await harness.client!`SELECT terms_version, terms_accepted_at FROM game_tokens`).toEqual(
      [{ terms_version: null, terms_accepted_at: null }]
    );
  });
  it('keeps client roles out of the private tables and applies account deletion FKs', async () => {
    for (const table of [
      'content_reports',
      'terms_acceptances',
      'report_resolution_claims',
      'report_notification_batches',
    ]) {
      const [row] =
        await harness.client!`SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE oid = ${table}::regclass`;
      expect(row).toMatchObject({ relrowsecurity: true, relforcerowsecurity: true });
      for (const role of ['anon', 'authenticated']) {
        const [grant] =
          await harness.client!`SELECT has_table_privilege(${role}, ${table}, 'SELECT, INSERT, UPDATE, DELETE') AS allowed`;
        expect(grant.allowed).toBe(false);
      }
    }
    const user = randomUUID();
    await harness.client!`INSERT INTO auth.users(id) VALUES (${user})`;
    await harness.client!`INSERT INTO terms_acceptances(user_id, terms_version) VALUES (${user}, '2026-12-06')`;
    await db.insert(contentReports).values({
      reporterId: user,
      targetAuthorId: user,
      resolvedBy: user,
      targetType: 'user',
      targetId: user,
      reason: 'spam',
      contentHash: 'a'.repeat(64),
      contentSnapshot: snapshot,
      status: 'dismissed',
      resolvedAt: new Date(),
    });
    await harness.client!`DELETE FROM auth.users WHERE id = ${user}`;
    expect(
      await harness.client!`SELECT reporter_id, target_author_id, resolved_by FROM content_reports`
    ).toEqual([{ reporter_id: null, target_author_id: null, resolved_by: null }]);
    expect(await harness.client!`SELECT * FROM terms_acceptances`).toHaveLength(0);
  });
});
