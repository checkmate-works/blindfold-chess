import { NextResponse } from 'next/server';

import { isValidOrigin } from '@/lib/csrf';
import { createClient } from '@/lib/supabase/server';
import { recordActivityEvent } from '@/lib/users/activity-log';

/**
 * POST /auth/logout
 *
 * Records a logout activity event for the authenticated user.
 * The actual sign-out (clearing the session) is performed client-side
 * via `supabase.auth.signOut()`. This endpoint exists solely to
 * persist the logout event in `user_activity_log`.
 *
 * Fire-and-forget from the client perspective — a failure here must
 * never prevent the user from signing out.
 *
 * The insert is awaited (`recordActivityEvent`, not `logActivityEvent`):
 * returning a Response ends the request lifecycle and any pending Promises
 * may be discarded by the runtime. The app's counterpart is
 * `POST /api/mobile/v1/session-events`.
 */
export async function POST(request: Request) {
  if (!isValidOrigin(request)) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  await recordActivityEvent({ userId: user.id, action: 'logout' });

  return NextResponse.json({ ok: true });
}
