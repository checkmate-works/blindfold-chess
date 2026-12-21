import { describe, expect, it, vi } from 'vitest';

import { type MemberProfileRow, toMobileMemberProfile } from './member-profile';

vi.mock('@/lib/db', () => ({}));
vi.mock('@/lib/db/profile-select', () => ({}));
vi.mock('@/lib/dojo/rank-queries', () => ({}));
vi.mock('@/lib/moderation/block', () => ({}));
vi.mock('@/lib/users/flair-allow-list', () => ({}));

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
