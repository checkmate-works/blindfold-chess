import { beforeEach, describe, expect, it, vi } from 'vitest';

import { expireLeaderboards, expireProfileCache } from '@/lib/cache-expire';
import { whereThenReturning } from '@/lib/db/__test-support__/query-chain';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';
import { logActivityEvent } from '@/lib/users/activity-log';
import { AvatarCheckBudgetExhaustedError, checkAvatarImage } from '@/lib/users/avatar-check';

import { clearAvatar, replaceAvatar } from './avatar-update';

const USER_ID = 'user-00000000-0000-0000-0000-000000000001';
const PUBLIC_URL = `https://storage.example.com/avatars/${USER_ID}/avatar.webp`;
const AVATAR_URL = `${PUBLIC_URL}?t=1709700000000`;
const WEBP = Buffer.from('webp-bytes');
const JPEG = Buffer.from('jpeg-bytes');

const mockUpload = vi.fn();
const mockList = vi.fn();
const mockRemove = vi.fn();
const mockSet = vi.fn();
const mockWhere = vi.fn<() => unknown[]>();

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    storage: {
      from: () => ({
        upload: mockUpload,
        getPublicUrl: () => ({ data: { publicUrl: PUBLIC_URL } }),
        list: mockList,
        remove: mockRemove,
      }),
    },
  }),
}));

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    update: () => ({
      set: (values: unknown) => {
        mockSet(values);
        return { where: whereThenReturning(mockWhere) };
      },
    }),
  },
}));

vi.mock('@/lib/cache-expire', () => ({
  expireProfileCache: vi.fn(),
  expireLeaderboards: vi.fn(),
}));
vi.mock('@/lib/users/activity-log');
vi.mock('@/lib/sentry/capture-error');
vi.mock('@/lib/users/avatar-check', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/users/avatar-check')>()),
  checkAvatarImage: vi.fn(),
}));
// avatar-check is mocked above but its real module is loaded for the error
// class, and that pulls in the rate limiter and so the database.
vi.mock('@/lib/security/rate-limit');

// libvips is not run on test bytes: the first pipeline (decode, orient, crop
// to raw pixels) yields placeholder pixels, and each encode of those pixels
// yields the bytes of its format.
const mockDecode = vi.fn();
vi.mock('sharp', () => ({
  default: vi.fn(() => {
    let format: 'webp' | 'jpeg' | undefined;
    const pipeline = {
      rotate: () => pipeline,
      resize: () => pipeline,
      raw: () => pipeline,
      flatten: () => pipeline,
      webp: () => ((format = 'webp'), pipeline),
      jpeg: () => ((format = 'jpeg'), pipeline),
      toBuffer: async (options?: { resolveWithObject?: boolean }) => {
        if (options?.resolveWithObject) return mockDecode();
        return format === 'webp' ? WEBP : JPEG;
      },
    };
    return pipeline;
  }),
}));

const INPUT = new Uint8Array([0xff, 0xd8, 0xff]).buffer;

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(1709700000000);
  mockDecode.mockResolvedValue({
    data: Buffer.alloc(4),
    info: { width: 256, height: 256, channels: 3 },
  });
  mockUpload.mockResolvedValue({ error: null });
  mockList.mockResolvedValue({ data: [{ name: 'avatar.webp' }] });
  mockRemove.mockResolvedValue({ data: [] });
  mockWhere.mockReturnValue([{ username: 'tester' }]);
  vi.mocked(checkAvatarImage).mockResolvedValue({ verdict: 'passed' });
});

function expectNothingStored() {
  expect(mockUpload).not.toHaveBeenCalled();
  expect(mockRemove).not.toHaveBeenCalled();
  expect(mockSet).not.toHaveBeenCalled();
}

describe('replaceAvatar', () => {
  it('checks the JPEG encoding of the processed avatar, spending the member allowance', async () => {
    await replaceAvatar(USER_ID, INPUT);

    expect(checkAvatarImage).toHaveBeenCalledWith(JPEG, { userId: USER_ID });
  });

  describe('when the check passes', () => {
    it('stores the WebP and records the pass against the new URL in the same update', async () => {
      const result = await replaceAvatar(USER_ID, INPUT);

      expect(result).toEqual({ avatarUrl: AVATAR_URL });
      expect(mockUpload).toHaveBeenCalledWith(`${USER_ID}/avatar.webp`, WEBP, {
        contentType: 'image/webp',
        upsert: true,
      });
      expect(mockSet).toHaveBeenCalledTimes(1);
      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          avatarUrl: AVATAR_URL,
          avatarCheckUrl: AVATAR_URL,
          avatarCheckVerdict: 'passed',
          avatarCheckLabels: null,
        })
      );
      expect(expireProfileCache).toHaveBeenCalledWith('tester');
    });

    it('expires the leaderboards, whose cached rows carry the avatar', async () => {
      await replaceAvatar(USER_ID, INPUT);

      expect(expireLeaderboards).toHaveBeenCalledTimes(1);
    });

    it('checks before clearing the folder and uploading', async () => {
      await replaceAvatar(USER_ID, INPUT);

      const checkedAt = vi.mocked(checkAvatarImage).mock.invocationCallOrder[0];
      expect(checkedAt).toBeLessThan(mockList.mock.invocationCallOrder[0]);
      expect(checkedAt).toBeLessThan(mockUpload.mock.invocationCallOrder[0]);
    });
  });

  describe('when the check flags the image', () => {
    beforeEach(() => {
      vi.mocked(checkAvatarImage).mockResolvedValue({
        verdict: 'flagged',
        labels: ['Explicit Nudity'],
      });
    });

    it('refuses with image_rejected, storing nothing and leaving the current avatar in place', async () => {
      await expect(replaceAvatar(USER_ID, INPUT)).resolves.toEqual({ error: 'image_rejected' });
      expectNothingStored();
    });

    it('logs the rejection with the label names only', async () => {
      await replaceAvatar(USER_ID, INPUT);

      expect(logActivityEvent).toHaveBeenCalledWith({
        userId: USER_ID,
        action: 'reject_avatar',
        targetType: 'user',
        targetId: USER_ID,
        metadata: { labels: ['Explicit Nudity'] },
      });
    });
  });

  describe('when the check cannot run', () => {
    it('refuses with check_unavailable on a service failure, storing nothing and reporting it', async () => {
      const failure = new Error('network down');
      vi.mocked(checkAvatarImage).mockRejectedValue(failure);

      await expect(replaceAvatar(USER_ID, INPUT)).resolves.toEqual({ error: 'check_unavailable' });
      expectNothingStored();
      expect(captureError).toHaveBeenCalledWith(failure, expect.any(String));
    });

    it('refuses with check_unavailable once the site-wide budget is spent, without reporting an exception', async () => {
      vi.mocked(checkAvatarImage).mockRejectedValue(new AvatarCheckBudgetExhaustedError());

      await expect(replaceAvatar(USER_ID, INPUT)).resolves.toEqual({ error: 'check_unavailable' });
      expectNothingStored();
      expect(captureError).not.toHaveBeenCalled();
    });

    it('refuses with rateLimited once the member has spent the daily allowance, storing nothing', async () => {
      vi.mocked(checkAvatarImage).mockResolvedValue({ verdict: 'rate_limited' });

      await expect(replaceAvatar(USER_ID, INPUT)).resolves.toEqual({ error: 'rateLimited' });
      expectNothingStored();
    });
  });

  describe('when production is missing the check configuration (unconfigured)', () => {
    it('stores the avatar unchecked, with every check column null', async () => {
      vi.mocked(checkAvatarImage).mockResolvedValue({ verdict: 'unconfigured' });

      await expect(replaceAvatar(USER_ID, INPUT)).resolves.toEqual({ avatarUrl: AVATAR_URL });
      expect(mockUpload).toHaveBeenCalled();
      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          avatarUrl: AVATAR_URL,
          avatarCheckUrl: null,
          avatarCheckVerdict: null,
          avatarCheckLabels: null,
        })
      );
    });
  });

  it('refuses an undecodable image before checking it', async () => {
    mockDecode.mockRejectedValue(new Error('VipsJpeg: Premature end of input file'));

    await expect(replaceAvatar(USER_ID, INPUT)).resolves.toEqual({ error: 'invalid_file_type' });
    expect(checkAvatarImage).not.toHaveBeenCalled();
    expectNothingStored();
  });

  it('records no verdict when the Storage write fails', async () => {
    mockUpload.mockResolvedValue({ error: { message: 'boom' } });

    await expect(replaceAvatar(USER_ID, INPUT)).resolves.toEqual({ error: 'upload_failed' });
    expect(mockSet).not.toHaveBeenCalled();
  });
});

describe('clearAvatar', () => {
  it('clears the URL and every check column together', async () => {
    await clearAvatar(USER_ID);

    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({
        avatarUrl: null,
        avatarCheckUrl: null,
        avatarCheckVerdict: null,
        avatarCheckLabels: null,
      })
    );
  });

  it('expires the leaderboards, whose cached rows carry the avatar', async () => {
    await clearAvatar(USER_ID);

    expect(expireLeaderboards).toHaveBeenCalledTimes(1);
  });
});
