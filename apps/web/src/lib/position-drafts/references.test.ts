import { emptyPositionDraftPayload } from '@blindfold-chess/features/position-draft';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { resolvePositionDraftReferences } from './references';

const mockFilterLiveTagIds = vi.fn();
const mockValidateForkSource = vi.fn();

vi.mock('@/lib/positions/tag-validation', () => ({
  filterLiveTagIds: (...args: unknown[]) => mockFilterLiveTagIds(...args),
}));

vi.mock('@/lib/positions/fork', () => ({
  validateForkSource: (...args: unknown[]) => mockValidateForkSource(...args),
  PUZZLE_FORK_SOURCE_TYPES: ['puzzle', 'memory'],
  POSITION_FORK_SOURCE_TYPES: ['memory'],
}));

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const T1 = '11111111-1111-4111-8111-111111111111';
const T2 = '22222222-2222-4222-8222-222222222222';
const C1 = '33333333-3333-4333-8333-333333333333';
const FORK_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

describe('resolvePositionDraftReferences', () => {
  beforeEach(() => {
    mockFilterLiveTagIds.mockImplementation(async (input) => input);
  });

  it('removes tags that are no longer live and reports which ones', async () => {
    mockFilterLiveTagIds.mockResolvedValue({ themeIds: [T2], chunkIds: [] });
    const payload = { ...emptyPositionDraftPayload(), themeIds: [T1, T2], chunkIds: [C1] };

    const result = await resolvePositionDraftReferences(USER_ID, 'memory', payload);

    expect(result.payload).toEqual({ ...payload, themeIds: [T2], chunkIds: [] });
    expect(result.report).toEqual({
      droppedThemeIds: [T1],
      droppedChunkIds: [C1],
      forkSource: 'none',
    });
    expect(mockValidateForkSource).not.toHaveBeenCalled();
  });

  it('reports a usable fork source as ok, checking the source types of the kind', async () => {
    mockValidateForkSource.mockResolvedValue({ ok: true, source: { id: FORK_ID } });
    const payload = { ...emptyPositionDraftPayload(), forkedFromId: FORK_ID };

    const result = await resolvePositionDraftReferences(USER_ID, 'puzzle', payload);

    expect(result.report.forkSource).toBe('ok');
    expect(mockValidateForkSource).toHaveBeenCalledWith({
      forkedFromId: FORK_ID,
      currentUserId: USER_ID,
      sourceTypes: ['puzzle', 'memory'],
    });
  });

  it.each(['not_found', 'forks_disabled', 'invalid_uuid'])(
    'reports a fork source failing with %s as unavailable but keeps it in the payload',
    async (reason) => {
      mockValidateForkSource.mockResolvedValue({ ok: false, reason });
      const payload = { ...emptyPositionDraftPayload(), forkedFromId: FORK_ID };

      const result = await resolvePositionDraftReferences(USER_ID, 'memory', payload);

      expect(result.report.forkSource).toBe('unavailable');
      expect(result.payload.forkedFromId).toBe(FORK_ID);
      expect(mockValidateForkSource).toHaveBeenCalledWith(
        expect.objectContaining({ sourceTypes: ['memory'] })
      );
    }
  );
});
