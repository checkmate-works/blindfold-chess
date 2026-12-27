import { createClient } from '@supabase/supabase-js';
import 'server-only';

import { fetchWithTimeout } from './fetch-with-timeout';

/**
 * Anonymous-key Supabase client that keeps no session: for a request that
 * carries its credentials itself (the mobile API's bearer token, a sign-up)
 * and must not read or write the web's cookies. Create one per request.
 */
export function createStatelessClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
      // Every signed-in mobile request waits for one of these calls, so a hung
      // connection must fail instead of holding the request open. The abort
      // surfaces as AuthRetryableFetchError, i.e. "Auth unavailable, retry",
      // never as a rejected token.
      global: { fetch: fetchWithTimeout },
    }
  );
}
