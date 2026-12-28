import { POSITION_DRAFT_PAYLOAD_VERSION } from '@blindfold-chess/features/position-draft';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { DELETE, GET, PUT } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: {
    savePositionDraft: { action: 'save_position_draft' },
    deletePositionDraft: { action: 'delete_position_draft' },
  },
}));

const getPositionDraftForUser = vi.fn();
const savePositionDraftForUser = vi.fn();
const deletePositionDraftForUser = vi.fn();
vi.mock('@/lib/position-drafts/store', () => ({
  getPositionDraftForUser: (...args: unknown[]) => getPositionDraftForUser(...args),
  savePositionDraftForUser: (...args: unknown[]) => savePositionDraftForUser(...args),
  deletePositionDraftForUser: (...args: unknown[]) => deletePositionDraftForUser(...args),
}));

const resolvePositionDraftReferences = vi.fn();
vi.mock('@/lib/position-drafts/references', () => ({
  resolvePositionDraftReferences: (...args: unknown[]) => resolvePositionDraftReferences(...args),
}));

const ID = '11111111-1111-4111-8111-111111111111';
const LIVE_THEME = '22222222-2222-4222-8222-222222222222';
const DELETED_THEME = '33333333-3333-4333-8333-333333333333';
const UPDATED_AT = new Date('2026-12-13T01:02:03.456Z');

const storedPayload = {
  version: 1,
  fen: '8/8/8/8/8/8/8/K6k w - - 0 1',
  title: 'Kings',
  description: '',
  themeIds: [LIVE_THEME, DELETED_THEME],
  chunkIds: [],
  forkedFromId: null,
  solution: [],
};
const row = (overrides: Record<string, unknown> = {}) => ({
  id: ID,
  kind: 'memory',
  revision: 3,
  payloadVersion: 1,
  payload: storedPayload,
  updatedAt: UPDATED_AT,
  ...overrides,
});
const report = { droppedThemeIds: [DELETED_THEME], droppedChunkIds: [], forkSource: 'none' };
const resolvedPayload = { ...storedPayload, themeIds: [LIVE_THEME] };

const paramsFor = (id: string) => ({ params: Promise.resolve({ id }) });
const request = (method: string, body?: unknown) =>
  new Request(`http://localhost/api/mobile/v1/position-drafts/${ID}`, {
    method,
    headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe('/api/mobile/v1/position-drafts/[id]', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    getPositionDraftForUser.mockReset().mockResolvedValue(row());
    savePositionDraftForUser.mockReset().mockResolvedValue({
      ok: true,
      revision: 4,
      updatedAt: UPDATED_AT,
    });
    deletePositionDraftForUser.mockReset().mockResolvedValue({ ok: true });
    resolvePositionDraftReferences
      .mockReset()
      .mockResolvedValue({ payload: resolvedPayload, report });
  });

  describe('GET', () => {
    it('answers a readable draft with dead tags removed and the reference report', async () => {
      const response = await GET(request('GET'), paramsFor(ID));

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        id: ID,
        kind: 'memory',
        revision: 3,
        payloadVersion: POSITION_DRAFT_PAYLOAD_VERSION,
        payload: resolvedPayload,
        updatedAt: UPDATED_AT.toISOString(),
        references: report,
      });
      expect(getPositionDraftForUser).toHaveBeenCalledWith('u1', ID);
      expect(resolvePositionDraftReferences).toHaveBeenCalledWith('u1', 'memory', storedPayload);
    });

    it('answers a draft a newer app wrote as stored, with no references, instead of 404', async () => {
      const newer = { version: 99, somethingNew: true };
      getPositionDraftForUser.mockResolvedValue(row({ payloadVersion: 99, payload: newer }));

      const response = await GET(request('GET'), paramsFor(ID));

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        id: ID,
        kind: 'memory',
        revision: 3,
        payloadVersion: 99,
        payload: newer,
        updatedAt: UPDATED_AT.toISOString(),
        references: null,
      });
      expect(resolvePositionDraftReferences).not.toHaveBeenCalled();
    });

    it.each([
      ["another member's draft", ID],
      ['an id that is not a UUID', 'not-a-uuid'],
    ])('answers 404 notFound for %s, as for a missing one', async (_label, id) => {
      getPositionDraftForUser.mockResolvedValue(null);

      const response = await GET(request('GET'), paramsFor(id));

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'notFound' });
      expect(getPositionDraftForUser).toHaveBeenCalledWith('u1', id);
    });
  });

  describe('PUT', () => {
    it('saves on top of the base revision and answers the new revision', async () => {
      const response = await PUT(
        request('PUT', { baseRevision: 3, payload: storedPayload }),
        paramsFor(ID)
      );

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        id: ID,
        revision: 4,
        updatedAt: UPDATED_AT.toISOString(),
      });
      expect(savePositionDraftForUser).toHaveBeenCalledWith('u1', ID, {
        baseRevision: 3,
        payload: storedPayload,
      });
      expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
        rateLimit: { action: 'save_position_draft' },
      });
    });

    it('answers a stale base revision with 409 and the current draft, shaped as GET shapes it', async () => {
      savePositionDraftForUser.mockResolvedValue({
        ok: false,
        error: 'draftConflict',
        current: row({ revision: 5 }),
      });

      const response = await PUT(
        request('PUT', { baseRevision: 3, payload: storedPayload }),
        paramsFor(ID)
      );

      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: 'draftConflict',
        current: {
          id: ID,
          kind: 'memory',
          revision: 5,
          payloadVersion: POSITION_DRAFT_PAYLOAD_VERSION,
          payload: resolvedPayload,
          updatedAt: UPDATED_AT.toISOString(),
          references: report,
        },
      });
    });

    it.each([
      ['notFound', 404],
      ['draftNewerVersion', 409],
      ['draftInvalid', 400],
      ['draftVersionUnsupported', 400],
      ['draftTooLarge', 413],
    ])('answers the store refusal %s with %i', async (error, status) => {
      savePositionDraftForUser.mockResolvedValue({ ok: false, error });

      const response = await PUT(request('PUT', { baseRevision: 3, payload: {} }), paramsFor(ID));

      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error });
    });
  });

  describe('DELETE', () => {
    it("discards the token user's draft", async () => {
      const response = await DELETE(request('DELETE'), paramsFor(ID));

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ success: true });
      expect(deletePositionDraftForUser).toHaveBeenCalledWith('u1', ID, undefined);
      expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
        rateLimit: { action: 'delete_position_draft' },
      });
    });

    it('passes on the only revision to delete', async () => {
      const url = 'https://example.com/api/mobile/v1/position-drafts/x?revision=1';
      await DELETE(new Request(url, { method: 'DELETE' }), paramsFor(ID));
      expect(deletePositionDraftForUser).toHaveBeenCalledWith('u1', ID, 1);
    });

    it("answers 404 for a draft that is not the token user's", async () => {
      deletePositionDraftForUser.mockResolvedValue({ ok: false, error: 'notFound' });

      const response = await DELETE(request('DELETE'), paramsFor(ID));

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'notFound' });
    });
  });
});
