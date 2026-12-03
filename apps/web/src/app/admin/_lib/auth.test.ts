import { describe, expect, it, vi } from 'vitest';

import { whereThenLimit } from '@/lib/db/__test-support__/query-chain';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { getUserMock as mockGetUser } from '@/lib/supabase/__mocks__/server';

import { requireAdmin, requireAdminPage } from './auth';

const mockSelectFromWhere = vi.fn();

vi.mock('@/lib/supabase/server');

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({
      from: () => ({
        where: whereThenLimit(mockSelectFromWhere),
      }),
    }),
  },
}));

const adminUserId = 'admin-00000000-0000-0000-0000-000000000001';

describe('requireAdmin', () => {
  it('should return error when user is not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const result = await requireAdmin();
    expect(result).toEqual({ error: 'unauthorized' });
  });

  it('should return error when no userRole record exists', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([]);

    const result = await requireAdmin();
    expect(result).toEqual({ error: 'unauthorized' });
  });

  it('should return error when user role is not admin', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'user' }]);

    const result = await requireAdmin();
    expect(result).toEqual({ error: 'unauthorized' });
  });

  it('should return userId when user is admin', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);

    const result = await requireAdmin();
    expect(result).toEqual({ userId: adminUserId });
  });

  it('should return error when role is "editor" (non-admin role)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'editor' }]);

    const result = await requireAdmin();
    expect(result).toEqual({ error: 'unauthorized' });
  });

  it('should return error when role is empty string', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: '' }]);

    const result = await requireAdmin();
    expect(result).toEqual({ error: 'unauthorized' });
  });

  it('should propagate error when db query throws', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockImplementation(() => {
      throw new Error('DB connection failed');
    });

    await expect(requireAdmin()).rejects.toThrow('DB connection failed');
  });

  it('should propagate error when auth getUser throws', async () => {
    mockGetUser.mockRejectedValue(new Error('Auth service unavailable'));

    await expect(requireAdmin()).rejects.toThrow('Auth service unavailable');
  });
});

describe('requireAdminPage', () => {
  /** What `notFound()` throws: Next.js recognises the error by this digest. */
  const notFoundError = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };

  it('answers 404 to a signed-out visitor', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    await expect(requireAdminPage()).rejects.toMatchObject(notFoundError);
  });

  it('answers 404 to a signed-in member who is not an admin', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([]);

    await expect(requireAdminPage()).rejects.toMatchObject(notFoundError);
  });

  it("returns the admin's id", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);

    await expect(requireAdminPage()).resolves.toBe(adminUserId);
  });
});
