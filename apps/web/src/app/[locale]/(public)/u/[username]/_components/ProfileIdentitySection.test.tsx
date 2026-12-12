import type { ComponentProps, ReactNode } from 'react';

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ProfileIdentitySection } from './ProfileIdentitySection';

vi.mock('@/i18n/routing');

vi.mock('@/app/[locale]/_components', () => ({
  LinkedText: ({ text }: { text: string }) => <>{text}</>,
}));

vi.mock('./ProfileHeader', () => ({
  ProfileHeader: ({ action }: { action: ReactNode }) => <header>{action}</header>,
}));
vi.mock('./FollowButton', () => ({ FollowButton: () => <button>follow</button> }));
vi.mock('./SocialLinks', () => ({ SocialLinks: () => null }));

afterEach(() => {
  cleanup();
});

const REPORT_HREF = '/en/report?type=user&id=p-1&next=%2Fen%2Fu%2Falice';

function renderSection(overrides: Partial<ComponentProps<typeof ProfileIdentitySection>> = {}) {
  return render(
    <ProfileIdentitySection
      profile={{
        username: 'alice',
        displayName: 'Alice',
        avatarUrl: null,
        flair: null,
        country: null,
        bio: null,
        fideId: null,
        chesscomUsername: null,
        lichessUsername: null,
        xUsername: null,
        instagramUsername: null,
        youtubeHandle: null,
        supporterBadgeShape: null,
        supporterBadgeColor: null,
      }}
      locale="en"
      isOwnProfile={false}
      isAuthenticated
      initialFollowing={false}
      followedByProfile={false}
      viewerHasBlocked={false}
      followerCount={0}
      followingCount={0}
      report={{ label: 'Report', href: REPORT_HREF }}
      labels={{
        editProfile: 'Edit profile',
        visibilitySettings: 'Visibility settings',
        followsYou: 'Follows you',
        followingCount: 'following',
        followers: 'followers',
        bio: 'Bio',
        moreActions: 'More actions',
        block: 'Block',
        unblock: 'Unblock',
        blockedBadge: 'Blocked',
      }}
      {...overrides}
    />
  );
}

function menuItem(name: string) {
  return screen
    .queryAllByRole('menuitem', { hidden: true })
    .find((item) => item.textContent === name);
}

describe('ProfileIdentitySection', () => {
  it("offers block and report on someone else's profile to a signed-in viewer", () => {
    renderSection();

    expect(menuItem('Block')?.getAttribute('href')).toBe('/en/u/alice/block');
    expect(menuItem('Report')?.getAttribute('href')).toBe(REPORT_HREF);
  });

  it('offers only the report entry to a signed-out visitor', () => {
    renderSection({ isAuthenticated: false });

    expect(menuItem('Block')).toBeUndefined();
    expect(menuItem('Report')?.getAttribute('href')).toBe(REPORT_HREF);
  });

  it('keeps the report entry when the profile is restricted by a block', () => {
    renderSection({ restricted: true, viewerHasBlocked: true });

    expect(menuItem('Unblock')).toBeDefined();
    expect(menuItem('Report')).toBeDefined();
  });

  it("does not offer to report the viewer's own profile", () => {
    renderSection({ isOwnProfile: true });

    expect(menuItem('Report')).toBeUndefined();
    expect(menuItem('Edit profile')).toBeDefined();
  });
});
