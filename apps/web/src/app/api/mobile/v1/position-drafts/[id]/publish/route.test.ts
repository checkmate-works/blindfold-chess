import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: {
    createPuzzle: { action: 'create_puzzle' },
    createPosition: { action: 'create_position' },
  },
}));

const publishPositionDraftForUser = vi.fn();
vi.mock('@/lib/position-drafts/publish', () => ({
  publishPositionDraftForUser: (...args: unknown[]) => publishPositionDraftForUser(...args),
}));

const resolvePositionDraftReferences = vi.fn();
vi.mock('@/lib/position-drafts/references', () => ({
  resolvePositionDraftReferences: (...args: unknown[]) => resolvePositionDraftReferences(...args),
}));

const ID = '11111111-1111-4111-8111-111111111111';
const POSITION_ID = '44444444-4444-4444-8444-444444444444';
const UPDATED_AT = new Date('2026-12-13T01:02:03.456Z');
const params = { params: Promise.resolve({ id: ID }) };
const request = (body: unknown) =>
  new Request(`http://localhost/api/mobile/v1/position-drafts/${ID}/publish`, {
    method: 'POST',
    headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/mobile/v1/position-drafts/[id]/publish', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    publishPositionDraftForUser.mockReset().mockResolvedValue({ success: true, id: POSITION_ID });
    resolvePositionDraftReferences.mockReset();
  });

  it('publishes the draft at the base revision and answers 201 with the new position', async () => {
    const response = await POST(request({ kind: 'puzzle', baseRevision: 2 }), params);

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ positionId: POSITION_ID, kind: 'puzzle' });
    expect(publishPositionDraftForUser).toHaveBeenCalledWith('u1', ID, {
      kind: 'puzzle',
      baseRevision: 2,
    });
  });

  it.each([
    ['puzzle', 'create_puzzle'],
    ['memory', 'create_position'],
  ])('spends the direct-create rate limit of a %s', async (kind, action) => {
    await POST(request({ kind, baseRevision: 2 }), params);

    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: { action },
    });
  });

  it('refuses an unknown kind with 400 before authenticating', async () => {
    const response = await POST(request({ kind: 'game', baseRevision: 2 }), params);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'draftInvalid' });
    expect(authorizeMobileRequest).not.toHaveBeenCalled();
    expect(publishPositionDraftForUser).not.toHaveBeenCalled();
  });

  it('answers a draft saved since the base revision with 409 and the current draft', async () => {
    const payload = { version: 99 };
    publishPositionDraftForUser.mockResolvedValue({
      error: 'draftConflict',
      current: {
        id: ID,
        kind: 'memory',
        revision: 3,
        payloadVersion: 99,
        payload,
        updatedAt: UPDATED_AT,
      },
    });

    const response = await POST(request({ kind: 'memory', baseRevision: 2 }), params);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'draftConflict',
      current: {
        id: ID,
        kind: 'memory',
        revision: 3,
        payloadVersion: 99,
        payload,
        updatedAt: UPDATED_AT.toISOString(),
        references: null,
      },
    });
  });

  it.each([
    ['notFound', 404],
    ['draftInvalid', 400],
    ['profileRequired', 403],
    [TERMS_ACCEPTANCE_REQUIRED_ERROR, 403],
    ['draftUnreadable', 422],
    ['draftTagsChanged', 422],
    ['fork_source_deleted', 422],
    ['validation.titleRequired', 422],
  ])('answers the publish refusal %s with %i and the error as is', async (error, status) => {
    publishPositionDraftForUser.mockResolvedValue({ error });

    const response = await POST(request({ kind: 'memory', baseRevision: 2 }), params);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
  });
});
