import type { User } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';
import {
  getUserMock as mockGetUser,
  signOutMock as mockSignOut,
} from '@/lib/supabase/__mocks__/server';

vi.mock('@/lib/sentry/capture-error');

vi.mock('@/lib/supabase/server');

const mockWriteAdsHiddenCookieForUser = vi.fn();
vi.mock('@/lib/ads/ads-hidden-cookie-writer', () => ({
  writeAdsHiddenCookieForUser: (...args: unknown[]) => mockWriteAdsHiddenCookieForUser(...args),
}));

// The profiles lookup that decides `hasProfile`. Returns whatever
// `mockProfileRows()` yields (a row → has profile, [] → provisional).
const mockProfileRows = vi.fn<() => unknown[]>();
// The viewer's open reports, read from `content_reports` on the same trip.
const mockOpenReportRows = vi.fn<() => unknown[]>();
vi.mock('@/lib/db', async () => {
  const schema = await actualDbSchema();
  return {
    ...schema,
    db: {
      select: () => ({
        from: (table: unknown) => ({
          where: () =>
            table === schema.contentReports
              ? { orderBy: () => ({ limit: async () => mockOpenReportRows() }) }
              : {
                  // `async` so a `mockProfileRows` that throws surfaces as a
                  // rejected query (what a failing DB round-trip looks like)
                  // rather than as a synchronous throw at builder-call time.
                  limit: async () => mockProfileRows(),
                },
        }),
      }),
    },
  };
});

vi.mock('@/lib/legal/terms-acceptance');

// The unread-notification count that now rides along on the same round-trip.
const mockUnreadCount = vi.fn<(userId: string) => Promise<number>>();
vi.mock('@/app/[locale]/(protected)/mypage/(confirmed)/notifications/_lib/queries', () => ({
  getUnreadCount: (userId: string) => mockUnreadCount(userId),
}));

const { hasAcceptedCurrentTerms } = await import('@/lib/legal/terms-acceptance');
const { getSessionUser } = await import('./getSessionUser');

const mockUser = { id: 'user-123', email: 'u@example.com' } as unknown as User;

describe('getSessionUser', () => {
  beforeEach(() => {
    mockWriteAdsHiddenCookieForUser.mockResolvedValue(undefined);
    // Default: the user has a profile (confirmed member).
    mockProfileRows.mockReturnValue([
      { id: 'user-123', avatarUrl: 'https://example.com/a.png', displayName: 'Tester' },
    ]);
    mockUnreadCount.mockResolvedValue(3);
    mockOpenReportRows.mockReturnValue([]);
    vi.mocked(hasAcceptedCurrentTerms).mockResolvedValue(true);
  });

  describe('authenticated user', () => {
    it('returns the user (hasProfile + header profile) and refreshes the ads-hidden cookie with the user object', async () => {
      mockGetUser.mockResolvedValue({ data: { user: mockUser } });

      const result = await getSessionUser();

      expect(result).toEqual({
        user: mockUser,
        hasProfile: true,
        profile: { avatarUrl: 'https://example.com/a.png', displayName: 'Tester' },
        unreadNotificationCount: 3,
        termsAcceptanceRequired: false,
        openReportKeys: [],
      });
      expect(mockWriteAdsHiddenCookieForUser).toHaveBeenCalledTimes(1);
      expect(mockWriteAdsHiddenCookieForUser).toHaveBeenCalledWith(mockUser);
    });

    it('reports hasProfile=false for a provisional user (no profile row)', async () => {
      mockGetUser.mockResolvedValue({ data: { user: mockUser } });
      mockProfileRows.mockReturnValue([]);

      const result = await getSessionUser();

      // The unread count is not gated on registration, matching the Server
      // Action the header badge used to call (it authenticated with
      // `getOptionalUser`, not with a profile guard).
      expect(result).toEqual({
        user: mockUser,
        hasProfile: false,
        profile: null,
        unreadNotificationCount: 3,
        termsAcceptanceRequired: false,
        openReportKeys: [],
      });
    });

    it('still resolves the profile when the unread count query fails', async () => {
      mockGetUser.mockResolvedValue({ data: { user: mockUser } });
      mockUnreadCount.mockRejectedValue(new Error('count timed out'));

      const result = await getSessionUser();

      expect(result).toEqual({
        user: mockUser,
        hasProfile: true,
        profile: { avatarUrl: 'https://example.com/a.png', displayName: 'Tester' },
        // No badge is the honest rendering of an unknown count.
        unreadNotificationCount: 0,
        termsAcceptanceRequired: false,
        openReportKeys: [],
      });
    });

    it('still resolves the unread count when the profile lookup fails', async () => {
      mockGetUser.mockResolvedValue({ data: { user: mockUser } });
      mockProfileRows.mockImplementation(() => {
        throw new Error('profiles lookup failed');
      });

      const result = await getSessionUser();

      expect(result).toEqual({
        user: mockUser,
        hasProfile: false,
        profile: null,
        unreadNotificationCount: 3,
        termsAcceptanceRequired: false,
        openReportKeys: [],
      });
    });
  });

  describe('terms acceptance', () => {
    beforeEach(() => {
      mockGetUser.mockResolvedValue({ data: { user: mockUser } });
    });

    it('requires acceptance from a registered member who has not accepted the current terms', async () => {
      vi.mocked(hasAcceptedCurrentTerms).mockResolvedValue(false);

      const result = await getSessionUser();

      expect(result.termsAcceptanceRequired).toBe(true);
      expect(hasAcceptedCurrentTerms).toHaveBeenCalledWith('user-123');
    });

    it('does not require acceptance from a member who has accepted', async () => {
      const result = await getSessionUser();
      expect(result.termsAcceptanceRequired).toBe(false);
    });

    it('does not require acceptance from a provisional user, who accepts on registration', async () => {
      mockProfileRows.mockReturnValue([]);
      vi.mocked(hasAcceptedCurrentTerms).mockResolvedValue(false);

      const result = await getSessionUser();

      expect(result.termsAcceptanceRequired).toBe(false);
    });

    it('does not show the prompt when the acceptance read fails', async () => {
      vi.mocked(hasAcceptedCurrentTerms).mockRejectedValue(new Error('read failed'));

      const result = await getSessionUser();

      expect(result.termsAcceptanceRequired).toBe(false);
      expect(result.hasProfile).toBe(true);
    });
  });

  describe('open reports', () => {
    beforeEach(() => {
      mockGetUser.mockResolvedValue({ data: { user: mockUser } });
    });

    it("returns the keys of the member's own open reports in the order read", async () => {
      mockOpenReportRows.mockReturnValue([
        { targetType: 'topic_post', targetId: 'post-1' },
        { targetType: 'game_comment', targetId: 'comment-1' },
      ]);

      const result = await getSessionUser();

      expect(result.openReportKeys).toEqual(['topic_post:post-1', 'game_comment:comment-1']);
    });

    it('is empty when the read fails, and the session still resolves', async () => {
      mockOpenReportRows.mockImplementation(() => {
        throw new Error('reports read failed');
      });

      const result = await getSessionUser();

      expect(result.openReportKeys).toEqual([]);
      expect(result.user).toBe(mockUser);
    });

    it('is empty for a provisional user', async () => {
      mockProfileRows.mockReturnValue([]);
      mockOpenReportRows.mockReturnValue([{ targetType: 'user', targetId: 'u-1' }]);

      const result = await getSessionUser();

      expect(result.openReportKeys).toEqual([]);
    });
  });

  describe('session cookie of a user that no longer exists', () => {
    // The JWT still verifies, so the proxy keeps reading the visitor as
    // signed in; only removing the cookie brings it back in line with the
    // pages, which already treat them as anonymous.
    it('removes the local session and resolves as anonymous', async () => {
      mockGetUser.mockResolvedValue({
        data: { user: null },
        error: { code: 'user_not_found', status: 403 },
      });

      const result = await getSessionUser();

      expect(result.user).toBeNull();
      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
    });

    it('still resolves as anonymous when removing the session fails', async () => {
      mockGetUser.mockResolvedValue({
        data: { user: null },
        error: { code: 'user_not_found', status: 403 },
      });
      mockSignOut.mockRejectedValueOnce(new Error('cookie store unavailable'));

      const result = await getSessionUser();

      expect(result.user).toBeNull();
      expect(vi.mocked(captureError)).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['no session cookie at all', { name: 'AuthSessionMissingError', status: 400 }],
      ['a transient Auth failure', { code: 'unexpected_failure', status: 500 }],
    ])('keeps the session on %s', async (_label, error) => {
      mockGetUser.mockResolvedValue({ data: { user: null }, error });

      await getSessionUser();

      expect(mockSignOut).not.toHaveBeenCalled();
    });

    it('keeps the session of a signed-in user', async () => {
      mockGetUser.mockResolvedValue({ data: { user: mockUser }, error: null });

      await getSessionUser();

      expect(mockSignOut).not.toHaveBeenCalled();
    });
  });

  describe('anonymous visitor', () => {
    it('returns null user and still invokes the cookie writer with null so stale values get cleared', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      const result = await getSessionUser();

      expect(result).toEqual({
        user: null,
        hasProfile: false,
        profile: null,
        unreadNotificationCount: 0,
        termsAcceptanceRequired: false,
        openReportKeys: [],
      });
      // Nobody to count notifications for — the query must not be issued.
      expect(mockUnreadCount).not.toHaveBeenCalled();
      // Passing null deletes the cookie inside the writer. Critical for
      // sign-out flows: a user who was previously an ad-free subscriber
      // must not keep seeing no-ads after logging out.
      expect(mockWriteAdsHiddenCookieForUser).toHaveBeenCalledTimes(1);
      expect(mockWriteAdsHiddenCookieForUser).toHaveBeenCalledWith(null);
    });
  });

  describe('supabase.auth.getUser throws', () => {
    it('returns null, does NOT touch the cookie, and reports the error to Sentry', async () => {
      const authError = new Error('supabase down');
      mockGetUser.mockRejectedValue(authError);

      const result = await getSessionUser();

      expect(result).toEqual({
        user: null,
        hasProfile: false,
        profile: null,
        unreadNotificationCount: 0,
        termsAcceptanceRequired: false,
        openReportKeys: [],
      });
      // When we cannot determine the auth state at all, leaving the
      // cookie in its previous state is the safe choice — flipping it
      // in either direction on an unknown user would be wrong.
      expect(mockWriteAdsHiddenCookieForUser).not.toHaveBeenCalled();
      // An auth-resolution failure means a real signed-in user may
      // silently appear as anonymous; that regression must be visible in
      // operations, so the error is reported to Sentry.
      expect(vi.mocked(captureError)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(captureError)).toHaveBeenCalledWith(authError, expect.any(String));
    });
  });

  describe('cookie writer throws', () => {
    it('returns the user anyway so AuthProvider stays correct on transient DB errors', async () => {
      mockGetUser.mockResolvedValue({ data: { user: mockUser } });
      mockWriteAdsHiddenCookieForUser.mockRejectedValue(new Error('db hiccup'));

      // Design choice: on cookie-writer failure we leave the cookie alone
      // (prior state preserved) rather than force-deleting it. The cookie's
      // 7-day TTL bounds worst-case staleness; the next successful
      // `getSessionUser()` call self-corrects.
      const result = await getSessionUser();

      expect(result).toEqual({
        user: mockUser,
        hasProfile: true,
        profile: { avatarUrl: 'https://example.com/a.png', displayName: 'Tester' },
        unreadNotificationCount: 3,
        termsAcceptanceRequired: false,
        openReportKeys: [],
      });
      expect(mockWriteAdsHiddenCookieForUser).toHaveBeenCalledTimes(1);
      // Cookie-writer failures are cosmetic (entitlement queries already
      // log via `console.warn` at a lower layer); only auth-getUser
      // failures should wake up Sentry.
      expect(vi.mocked(captureError)).not.toHaveBeenCalled();
    });
  });
});
