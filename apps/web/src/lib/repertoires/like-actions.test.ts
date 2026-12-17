import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toggleRepertoireLike } from './like-actions';

const mockGetOptionalUser = vi.fn();
vi.mock('@/lib/auth', () => ({
  getOptionalUser: () => mockGetOptionalUser(),
}));

const mockGetVisible = vi.fn();
vi.mock('./queries', () => ({
  getRepertoireVisibleTo: (...args: unknown[]) => mockGetVisible(...args),
}));

const mockToggle = vi.fn();
vi.mock('@/lib/db/like-actions', () => ({
  performEntityToggleLike: (...args: unknown[]) => mockToggle(...args),
}));

const REPERTOIRE_ID = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('toggleRepertoireLike', () => {
  it('asks the factory to refuse a repertoire the viewer cannot see', async () => {
    mockGetOptionalUser.mockResolvedValue({ id: 'viewer-1' });
    mockGetVisible.mockResolvedValue(null);
    mockToggle.mockResolvedValue({ error: 'notFound' });

    expect(await toggleRepertoireLike(REPERTOIRE_ID, 'en')).toEqual({ error: 'notFound' });
    const params = mockToggle.mock.calls[0][0];
    expect(params.missingTarget).toBe('reject');
    expect(await params.fetchOwner(REPERTOIRE_ID)).toBeNull();
    expect(mockGetVisible).toHaveBeenCalledWith(REPERTOIRE_ID, 'viewer-1');
  });

  it('checks visibility as a signed-out viewer when nobody is signed in', async () => {
    mockGetOptionalUser.mockResolvedValue(null);
    mockGetVisible.mockResolvedValue(null);
    mockToggle.mockResolvedValue({ error: 'notFound' });

    await toggleRepertoireLike(REPERTOIRE_ID, 'en');
    const params = mockToggle.mock.calls[0][0];
    await params.fetchOwner(REPERTOIRE_ID);
    expect(mockGetVisible).toHaveBeenCalledWith(REPERTOIRE_ID, null);
  });

  it('likes a visible repertoire and names its owner for the notification', async () => {
    mockGetOptionalUser.mockResolvedValue({ id: 'viewer-1' });
    mockGetVisible.mockResolvedValue({ userId: 'owner-1' });
    mockToggle.mockResolvedValue({ liked: true, likeCount: 1 });

    expect(await toggleRepertoireLike(REPERTOIRE_ID, 'en')).toEqual({ liked: true, likeCount: 1 });
    const params = mockToggle.mock.calls[0][0];
    expect(params).toMatchObject({ id: REPERTOIRE_ID, targetType: 'repertoire' });
    expect(await params.fetchOwner(REPERTOIRE_ID)).toEqual({ userId: 'owner-1', extra: {} });
    expect(params.notificationMeta(REPERTOIRE_ID, {})).toEqual({ repertoireId: REPERTOIRE_ID });
  });
});
