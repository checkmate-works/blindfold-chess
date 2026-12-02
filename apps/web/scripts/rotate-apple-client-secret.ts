/**
 * Renews the client secret of the Supabase Apple provider: signs a new one
 * (valid 180 days), checks that Apple accepts it, and stores it through the
 * Supabase Management API. Run weekly by
 * `.github/workflows/rotate-apple-client-secret.yml`; Apple caps a client
 * secret at six months, and an expired one stops Sign in with Apple on the
 * web and on Android.
 *
 * Reads APPLE_TEAM_ID, APPLE_SIGN_IN_KEY_ID, APPLE_SIGN_IN_PRIVATE_KEY,
 * APPLE_SERVICES_ID, SUPABASE_PROJECT_REF and SUPABASE_ACCESS_TOKEN. Prints
 * only the expiry, never the secret. Nothing changes in Supabase unless every
 * check passes (`rotateSupabaseAppleSecret`).
 */
import { rotateSupabaseAppleSecret } from '../src/lib/apple/secret-rotation';

const REQUIRED = [
  'APPLE_TEAM_ID',
  'APPLE_SIGN_IN_KEY_ID',
  'APPLE_SIGN_IN_PRIVATE_KEY',
  'APPLE_SERVICES_ID',
  'SUPABASE_PROJECT_REF',
  'SUPABASE_ACCESS_TOKEN',
] as const;

const env = Object.fromEntries(REQUIRED.map((name) => [name, process.env[name]?.trim() ?? '']));
const missing = REQUIRED.filter((name) => !env[name]);
if (missing.length > 0) {
  console.error(`Missing: ${missing.join(', ')}`);
  process.exit(1);
}

rotateSupabaseAppleSecret({
  key: {
    teamId: env.APPLE_TEAM_ID!,
    keyId: env.APPLE_SIGN_IN_KEY_ID!,
    privateKey: env.APPLE_SIGN_IN_PRIVATE_KEY!.replace(/\\n/g, '\n'),
  },
  servicesId: env.APPLE_SERVICES_ID!,
  projectRef: env.SUPABASE_PROJECT_REF!,
  accessToken: env.SUPABASE_ACCESS_TOKEN!,
}).then(
  ({ expiresAt }) => {
    console.log(
      `Rotated the Supabase Apple client secret. New one expires ${expiresAt.toISOString()}.`
    );
  },
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
);
