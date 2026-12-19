import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { TEXT_CHECK_REQUIRED_ENV } from '@/lib/content/text-check';
import { AVATAR_CHECK_REQUIRED_ENV } from '@/lib/users/avatar-check';

import { checkConfiguration } from './configuration';

// The check modules are imported for their variable lists only; nothing here
// reaches AWS, the database or Sentry.
vi.mock('@sentry/nextjs');
vi.mock('@/lib/db', () => ({ db: {}, rateLimitEvents: {}, textCheckUsage: {} }));

/** `apps/web`, which the check modules' paths below are relative to. */
const WEB_ROOT = join(__dirname, '../../../../..');

function production(): void {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('VERCEL_ENV', 'production');
}

describe('checkConfiguration', () => {
  it('reports the stub outside production, with presence still listed', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv('A_VAR', 'set');
    vi.stubEnv('B_VAR', '');

    expect(checkConfiguration(['A_VAR', 'B_VAR'])).toEqual({
      mode: 'stub',
      status: 'stub',
      env: [
        { name: 'A_VAR', present: true },
        { name: 'B_VAR', present: false },
      ],
    });
  });

  it('is unconfigured in production when a variable is missing or empty', () => {
    production();
    vi.stubEnv('A_VAR', 'arn:aws:iam::000000000000:role/secret-looking');
    vi.stubEnv('B_VAR', '');

    const result = checkConfiguration(['A_VAR', 'B_VAR']);
    expect(result.status).toBe('unconfigured');
    // Presence only: no value is carried anywhere in the result.
    expect(JSON.stringify(result)).not.toContain('arn:aws');
  });

  it('is configured in production when every variable is set', () => {
    production();
    vi.stubEnv('A_VAR', 'x');
    vi.stubEnv('B_VAR', 'y');
    expect(checkConfiguration(['A_VAR', 'B_VAR'])).toMatchObject({
      mode: 'service',
      status: 'configured',
    });
  });
});

describe.each([
  ['src/lib/users/avatar-check.ts', 'AVATAR_CHECK_', AVATAR_CHECK_REQUIRED_ENV],
  ['src/lib/content/text-check.ts', 'TEXT_CHECK_', TEXT_CHECK_REQUIRED_ENV],
])('%s', (file, prefix, listed) => {
  it('lists every variable the check reads against the service, so the panel shows them all', () => {
    const source = readFileSync(join(WEB_ROOT, file), 'utf8');
    const read = new Set(
      [...source.matchAll(new RegExp(`process\\.env\\.(${prefix}\\w+)`, 'g'))]
        .map(([, name]) => name)
        // The stub's choice is read only outside production.
        .filter((name) => !name.endsWith('_STUB'))
    );
    expect(read.size).toBeGreaterThan(0);
    expect([...read].sort()).toEqual([...listed].sort());
  });
});
