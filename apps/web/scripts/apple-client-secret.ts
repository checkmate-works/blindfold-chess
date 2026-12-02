/**
 * Prints the "Secret Key (for OAuth)" the Supabase Dashboard's Apple provider
 * asks for: a client secret JWT for the web's Services ID, signed with the
 * Sign in with Apple key and valid for 180 days.
 *
 *   pnpm apple:client-secret --team <TEAM_ID> --key-id <KEY_ID> \
 *     --services-id <SERVICES_ID> --p8 <path to AuthKey_XXXX.p8>
 *
 * Apple caps a client secret at six months, so the Dashboard's value stops
 * working on the printed expiry date and Apple sign-in on the web (and on
 * Android) fails until a new one is pasted. Run this again before then.
 * The iOS app's native sheet does not use this secret.
 *
 * Signing here rather than in a browser tool keeps the private key on this
 * machine. Nothing is sent anywhere; the secret is only printed.
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { signAppleClientSecret } from '../src/lib/apple/client-secret';

const TTL_DAYS = 180;

const { values } = parseArgs({
  // `pnpm run x -- --flag` passes the `--` through; drop it.
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: {
    team: { type: 'string' },
    'key-id': { type: 'string' },
    'services-id': { type: 'string' },
    p8: { type: 'string' },
  },
});

const team = values.team;
const keyId = values['key-id'];
const servicesId = values['services-id'];
const p8 = values.p8;
if (!team || !keyId || !servicesId || !p8) {
  console.error(
    'Usage: pnpm apple:client-secret --team <TEAM_ID> --key-id <KEY_ID> --services-id <SERVICES_ID> --p8 <AuthKey.p8>'
  );
  process.exit(1);
}

const now = new Date();
const secret = signAppleClientSecret(
  { teamId: team, keyId, privateKey: readFileSync(p8, 'utf8') },
  servicesId,
  { now, ttlSeconds: TTL_DAYS * 24 * 60 * 60 }
);
const expires = new Date(now.getTime() + TTL_DAYS * 24 * 60 * 60 * 1000);

console.log(secret);
console.error(`\nExpires ${expires.toISOString()} — generate a new one before then.`);
