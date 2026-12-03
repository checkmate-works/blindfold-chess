import { cache } from 'react';

import { notFound } from 'next/navigation';
import { NextResponse } from 'next/server';

import { eq } from 'drizzle-orm';

import { getOptionalUser } from '@/lib/auth';
import { db, userRoles } from '@/lib/db';

type AuthSuccess = { userId: string };
type AuthFailure = { error: 'unauthorized' };
type AuthResult = AuthSuccess | AuthFailure;

export async function requireAdmin(): Promise<AuthResult> {
  const user = await getOptionalUser();

  if (!user) {
    return { error: 'unauthorized' };
  }

  const [userRole] = await db
    .select()
    .from(userRoles)
    .where(eq(userRoles.userId, user.id))
    .limit(1);

  if (!userRole || userRole.role !== 'admin') {
    return { error: 'unauthorized' };
  }

  return { userId: user.id };
}

/**
 * {@link requireAdmin} for an admin `page.tsx` (and the admin layout): a 404
 * for anyone who is not an admin, so the panel's existence is not something a
 * signed-out or non-admin visitor is told about. Returns the admin's id.
 *
 * Every admin page calls this itself, first thing, even though the layout
 * above it makes the same call. A layout is not an access check for the pages
 * under it: Next.js renders only the segments a navigation changes, and the
 * request names the layouts the client claims to hold already, so a signed-in
 * non-admin can ask for a page's segment without the admin layout rendering
 * at all. The page is what reads the data, so the page is what checks.
 * `admin-pages-require-admin.test.ts` fails when a page omits the call.
 *
 * Wrapped in `cache` so the layout and the page share one `user_roles` read
 * per request.
 */
export const requireAdminPage = cache(async (): Promise<string> => {
  const auth = await requireAdmin();
  if ('error' in auth) {
    notFound();
  }
  return auth.userId;
});

/**
 * {@link requireAdmin} for a route handler: either the admin's id, or the 401
 * to return.
 *
 * ```ts
 * const auth = await adminApiGuard();
 * if ('response' in auth) return auth.response;
 * ```
 *
 * The admin image routes had this wrapper byte-for-byte in each file. Sharing
 * it matters less for the four lines than for the response body: it keeps
 * every admin API route answering the same `{ error: 'unauthorized' }` for an
 * expired admin session, instead of each route hand-rolling its own casing.
 *
 * Server Actions do not use this; they propagate `requireAdmin`'s
 * `{ error: 'unauthorized' }` to the client component instead.
 */
export async function adminApiGuard(): Promise<AuthSuccess | { response: NextResponse }> {
  const auth = await requireAdmin();
  if ('error' in auth) {
    return { response: NextResponse.json({ error: auth.error }, { status: 401 }) };
  }
  return auth;
}
