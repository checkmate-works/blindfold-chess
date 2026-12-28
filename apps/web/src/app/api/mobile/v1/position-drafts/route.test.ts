import { NextResponse } from 'next/server';

import { POSITION_DRAFTS_MAX_PER_USER } from '@blindfold-chess/features/position-draft';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { GET, POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { createPositionDraft: { action: 'create_position_draft' } },
}));
vi.mock('@/lib/position-drafts/references', () => ({
  resolvePositionDraftReferences: vi.fn(),
}));

const listPositionDraftsForUser = vi.fn();
const createPositionDraftForUser = vi.fn();
vi.mock('@/lib/position-drafts/store', () => ({
  listPositionDraftsForUser: (...args: unknown[]) => listPositionDraftsForUser(...args),
  createPositionDraftForUser: (...args: unknown[]) => createPositionDraftForUser(...args),
}));

const ID = '11111111-1111-4111-8111-111111111111';
const DRAFTS_URL = 'http://localhost/api/mobile/v1/position-drafts';
const UPDATED_AT = new Date('2026-12-13T01:02:03.456Z');

const postRequest = (body: string) =>
  new Request(DRAFTS_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
    body,
  });

describe('/api/mobile/v1/position-drafts', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    listPositionDraftsForUser.mockReset().mockResolvedValue([]);
    createPositionDraftForUser.mockReset().mockResolvedValue({
      ok: true,
      draft: {
        id: ID,
        kind: 'puzzle',
        revision: 1,
        payloadVersion: 1,
        payload: {},
        updatedAt: UPDATED_AT,
      },
    });
  });

  describe('GET', () => {
    it("lists the token user's draft summaries with the per-member cap", async () => {
      const summary = {
        id: ID,
        kind: 'memory',
        title: 'T',
        fen: '8/8/8/8/8/8/8/8 w - - 0 1',
        revision: 2,
        updatedAt: UPDATED_AT.toISOString(),
        readable: true,
        unreadableReason: null,
      };
      listPositionDraftsForUser.mockResolvedValue([summary]);

      const response = await GET(
        new Request(DRAFTS_URL, { headers: { Authorization: 'Bearer t' } })
      );

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        drafts: [summary],
        limit: POSITION_DRAFTS_MAX_PER_USER,
      });
      expect(listPositionDraftsForUser).toHaveBeenCalledWith('u1');
    });

    it('answers the auth refusal and reads nothing without a valid token', async () => {
      authorizeMobileRequest.mockResolvedValue({
        ok: false,
        response: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
      });

      const response = await GET(new Request(DRAFTS_URL));

      expect(response.status).toBe(401);
      expect(listPositionDraftsForUser).not.toHaveBeenCalled();
    });
  });

  describe('POST', () => {
    it('creates the draft for the token user and answers 201 with its id and revision', async () => {
      const payload = { version: 1, title: 'x' };
      const response = await POST(postRequest(JSON.stringify({ id: ID, kind: 'puzzle', payload })));

      expect(response.status).toBe(201);
      expect(await response.json()).toEqual({
        id: ID,
        revision: 1,
        updatedAt: UPDATED_AT.toISOString(),
      });
      expect(createPositionDraftForUser).toHaveBeenCalledWith('u1', {
        id: ID,
        kind: 'puzzle',
        payload,
      });
    });

    it('spends the draft-create rate limit', async () => {
      await POST(postRequest(JSON.stringify({ kind: 'memory', payload: {} })));

      expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
        rateLimit: { action: 'create_position_draft' },
      });
    });

    it('leaves a body that is not JSON to the store to refuse', async () => {
      createPositionDraftForUser.mockResolvedValue({ ok: false, error: 'draftInvalid' });

      const response = await POST(postRequest('not json'));

      expect(createPositionDraftForUser).toHaveBeenCalledWith('u1', {
        id: undefined,
        kind: undefined,
        payload: undefined,
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'draftInvalid' });
    });

    it.each([
      ['draftInvalid', 400],
      ['draftVersionUnsupported', 400],
      ['draftTooLarge', 413],
      ['draftLimitReached', 409],
      ['draftExists', 409],
      ['profileRequired', 403],
    ])('answers the store refusal %s with %i', async (error, status) => {
      createPositionDraftForUser.mockResolvedValue({ ok: false, error });

      const response = await POST(postRequest(JSON.stringify({ kind: 'memory', payload: {} })));

      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error });
    });
  });
});
