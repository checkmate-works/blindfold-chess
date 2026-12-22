import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type MemberProfileRow,
  findMobileMemberId,
  loadMobileMemberProfile,
  toMobileMemberProfile,
} from './member-profile';

const state = vi.hoisted(() => ({ rows: [] as unknown[], blockedIds: [] as string[] }));
vi.mock('@/lib/db', () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => state.rows }) }) }),
  },
  profiles: {},
  profileBioPassedSql: () => undefined,
}));
vi.mock('@/lib/db/profile-select', () => ({ checkedAvatarUrlOrNull: () => undefined }));
vi.mock('@/lib/dojo/rank-queries', () => ({ getAchievedSlugsForUser: async () => new Set() }));
vi.mock('@/lib/moderation/block', () => ({ getBlockedUserIds: async () => state.blockedIds }));
const isFollowing = vi.hoisted(() => vi.fn());
vi.mock('@/lib/social/follows', () => ({ isFollowing }));
vi.mock('@/lib/users/flair-allow-list', () => ({ isAllowedFlair: () => true }));

const ROW: MemberProfileRow = {
  userId: 'm1',
  username: 'member',
  displayName: 'Member',
  avatarUrl: 'https://example.test/avatar.webp?t=2',
  checkedAvatarUrl: null,
  bio: 'Club player.',
  bioPassed: true,
  flair: '🔥',
  country: 'JP',
  deleted: false,
  private: false,
  banned: false,
};

const allowAll = () => true;

describe('toMobileMemberProfile', () => {
  it('sends only the checked value of each field, and the rank', () => {
    expect(toMobileMemberProfile(ROW, 'viewer', [], '3kyu', allowAll)).toEqual({
      member: {
        userId: 'm1',
        username: 'member',
        displayName: 'Member',
        avatarUrl: null,
        bio: 'Club player.',
        flair: '🔥',
        country: 'JP',
        rankSlug: '3kyu',
      },
      self: false,
    });
  });

  it('leaves out a bio the text check has not passed (never checked, flagged or edited since)', () => {
    for (const bioPassed of [false, null]) {
      expect(
        toMobileMemberProfile({ ...ROW, bioPassed }, 'viewer', [], null, allowAll)?.member.bio
      ).toBeNull();
    }
  });

  it('leaves out a flair outside the allow-list', () => {
    const profile = toMobileMemberProfile(ROW, 'viewer', [], null, (f) => f !== '🔥');
    expect(profile?.member.flair).toBeNull();
  });

  it('carries no field it was not built from', () => {
    const profile = toMobileMemberProfile(
      { ...ROW, supporterBadgeShape: 'star', bio: 'x' } as MemberProfileRow,
      'viewer',
      [],
      null,
      allowAll
    );
    expect(Object.keys(profile!.member).sort()).toEqual(
      [
        'avatarUrl',
        'bio',
        'country',
        'displayName',
        'flair',
        'rankSlug',
        'userId',
        'username',
      ].sort()
    );
  });

  it.each([
    ['a deleted account', { deleted: true }],
    ['a private profile', { private: true }],
    ['a suspended member', { banned: true }],
  ])('shows nothing of %s', (_label, overrides) => {
    expect(toMobileMemberProfile({ ...ROW, ...overrides }, 'viewer', [], null, allowAll)).toBe(
      undefined
    );
  });

  it('shows nothing of a member in a block relationship with the viewer', () => {
    expect(toMobileMemberProfile(ROW, 'viewer', ['m1'], null, allowAll)).toBeUndefined();
  });

  it("sends the viewer's own profile as stored, private included", () => {
    const profile = toMobileMemberProfile(
      { ...ROW, private: true, bioPassed: false, flair: '🖕' },
      'm1',
      [],
      null,
      () => false
    );
    expect(profile).toMatchObject({
      self: true,
      member: {
        avatarUrl: ROW.avatarUrl,
        bio: 'Club player.',
        flair: '🖕',
      },
    });
  });
});

const STORED = {
  userId: 'm1',
  username: 'member',
  displayName: null,
  avatarUrl: null,
  checkedAvatarUrl: null,
  bio: null,
  bioPassed: null,
  flair: null,
  country: null,
  deletedAt: null,
  profileVisibility: 'public',
  bannedAt: null,
};

describe('loadMobileMemberProfile', () => {
  beforeEach(() => {
    state.rows = [STORED];
    state.blockedIds = [];
    isFollowing.mockReset().mockResolvedValue(false);
  });

  it.each([true, false])(
    'says whether the viewer follows the member (%s), beside the member and not in it',
    async (follows) => {
      isFollowing.mockResolvedValue(follows);

      const profile = await loadMobileMemberProfile('viewer', 'member');

      expect(profile).toMatchObject({ self: false, following: follows });
      expect(profile?.member).not.toHaveProperty('following');
      expect(isFollowing).toHaveBeenCalledExactlyOnceWith('viewer', 'm1');
    }
  );

  it("sends following false on the viewer's own profile", async () => {
    expect(await loadMobileMemberProfile('m1', 'member')).toMatchObject({
      self: true,
      following: false,
    });
  });

  it('does not read the follow for a member the viewer may not be shown', async () => {
    state.blockedIds = ['m1'];

    expect(await loadMobileMemberProfile('viewer', 'member')).toBeUndefined();
    expect(isFollowing).not.toHaveBeenCalled();
  });
});

describe('findMobileMemberId', () => {
  beforeEach(() => {
    state.rows = [STORED];
    state.blockedIds = [];
  });

  it('names a member whose profile the viewer may open', async () => {
    expect(await findMobileMemberId('viewer', 'member')).toBe('m1');
    expect((await loadMobileMemberProfile('viewer', 'member'))?.member.userId).toBe('m1');
  });

  it.each([
    ['an unknown username', [], []],
    ['a deleted account', [{ ...STORED, deletedAt: new Date() }], []],
    ['a private profile', [{ ...STORED, profileVisibility: 'private' }], []],
    ['a suspended member', [{ ...STORED, bannedAt: new Date() }], []],
    ['a block either way', [STORED], ['m1']],
  ])('is null, as the profile is not found, for %s', async (_label, rows, blockedIds) => {
    state.rows = rows;
    state.blockedIds = blockedIds;

    expect(await findMobileMemberId('viewer', 'member')).toBeNull();
    expect(await loadMobileMemberProfile('viewer', 'member')).toBeUndefined();
  });

  it('names the viewer themselves, their profile private or not', async () => {
    state.rows = [{ ...STORED, profileVisibility: 'private' }];

    expect(await findMobileMemberId('m1', 'member')).toBe('m1');
  });
});
