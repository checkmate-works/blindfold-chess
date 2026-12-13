import { emptyPositionDraftPayload } from '@blindfold-chess/features/position-draft';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { loadPositionDraftSeed } from './load-for-page';

const mockGetPositionDraftForUser = vi.fn();
const mockResolvePositionDraftReferences = vi.fn();

vi.mock('./store', () => ({
  getPositionDraftForUser: (...args: unknown[]) => mockGetPositionDraftForUser(...args),
}));

vi.mock('./references', () => ({
  resolvePositionDraftReferences: (...args: unknown[]) =>
    mockResolvePositionDraftReferences(...args),
}));

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DRAFT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const UPDATED_AT = new Date('2026-12-13T01:02:03.456Z');
const PAYLOAD = { ...emptyPositionDraftPayload(), title: 'Stored' };

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: DRAFT_ID,
    kind: 'puzzle',
    revision: 2,
    payloadVersion: 1,
    payload: PAYLOAD,
    updatedAt: UPDATED_AT,
    ...overrides,
  };
}

describe('loadPositionDraftSeed', () => {
  beforeEach(() => {
    mockResolvePositionDraftReferences.mockImplementation(async (_u, _k, payload) => ({
      payload,
      report: { droppedThemeIds: [], droppedChunkIds: [], forkSource: 'none' },
    }));
  });

  it('answers notFound when the member has no such draft', async () => {
    mockGetPositionDraftForUser.mockResolvedValue(null);
    expect(await loadPositionDraftSeed(USER_ID, 'puzzle', DRAFT_ID)).toEqual({
      status: 'notFound',
    });
  });

  it('answers notFound for a draft of the other kind', async () => {
    mockGetPositionDraftForUser.mockResolvedValue(row({ kind: 'memory' }));
    expect(await loadPositionDraftSeed(USER_ID, 'puzzle', DRAFT_ID)).toEqual({
      status: 'notFound',
    });
  });

  it('answers unreadable with the reason for a draft this build cannot read', async () => {
    mockGetPositionDraftForUser.mockResolvedValue(row({ payload: { version: 99 } }));
    expect(await loadPositionDraftSeed(USER_ID, 'puzzle', DRAFT_ID)).toEqual({
      status: 'unreadable',
      id: DRAFT_ID,
      reason: 'newerVersion',
    });
    expect(mockResolvePositionDraftReferences).not.toHaveBeenCalled();
  });

  it('seeds the editor from the payload with its references resolved', async () => {
    const report = { droppedThemeIds: ['gone'], droppedChunkIds: [], forkSource: 'none' };
    const resolved = { ...PAYLOAD, themeIds: [] };
    mockGetPositionDraftForUser.mockResolvedValue(row());
    mockResolvePositionDraftReferences.mockResolvedValue({ payload: resolved, report });

    expect(await loadPositionDraftSeed(USER_ID, 'puzzle', DRAFT_ID)).toEqual({
      status: 'ok',
      seed: {
        id: DRAFT_ID,
        revision: 2,
        updatedAt: '2026-12-13T01:02:03.456Z',
        payload: resolved,
        references: report,
      },
    });
    expect(mockResolvePositionDraftReferences).toHaveBeenCalledWith(USER_ID, 'puzzle', PAYLOAD);
  });
});
