import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

import { RotationError, rotateSupabaseAppleSecret } from './secret-rotation';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const key = {
  teamId: 'TEAM123456',
  keyId: 'KEY1234567',
  privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
};

const SERVICES_ID = 'online.blindfoldchess.web';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** A fetch that answers Supabase's config read, Apple's probe and the PATCH. */
function fakeFetch({
  clientIds = `${SERVICES_ID},online.blindfoldchess.app`,
  enabled = true,
  appleError = 'invalid_grant',
  patchStatus = 200,
}: {
  clientIds?: string;
  enabled?: boolean;
  appleError?: string;
  patchStatus?: number;
} = {}) {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url);
    if (href.startsWith('https://appleid.apple.com/')) return json(400, { error: appleError });
    if (init?.method === 'PATCH') return json(patchStatus, {});
    return json(200, { external_apple_enabled: enabled, external_apple_client_id: clientIds });
  });
}

function rotate(fetchImpl: ReturnType<typeof fakeFetch>) {
  return rotateSupabaseAppleSecret({
    key,
    servicesId: SERVICES_ID,
    projectRef: 'ref123',
    accessToken: 'sbp_token',
    now: new Date('2026-12-02T00:00:00Z'),
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
}

function patchCall(fetchImpl: ReturnType<typeof fakeFetch>) {
  return fetchImpl.mock.calls.find(([, init]) => init?.method === 'PATCH');
}

describe('rotateSupabaseAppleSecret', () => {
  it('stores a secret Apple accepts and reports when it expires', async () => {
    const fetchImpl = fakeFetch();

    const { expiresAt } = await rotate(fetchImpl);

    expect(expiresAt.toISOString()).toBe('2027-05-31T00:00:00.000Z');
    const patch = patchCall(fetchImpl);
    expect(String(patch?.[0])).toBe('https://api.supabase.com/v1/projects/ref123/config/auth');
    const body = JSON.parse(String(patch?.[1]?.body)) as Record<string, string>;
    expect(Object.keys(body)).toEqual(['external_apple_secret']);
    expect(body.external_apple_secret?.split('.')).toHaveLength(3);
  });

  it('leaves Supabase alone when Apple rejects the secret', async () => {
    const fetchImpl = fakeFetch({ appleError: 'invalid_client' });

    await expect(rotate(fetchImpl)).rejects.toThrow(RotationError);
    expect(patchCall(fetchImpl)).toBeUndefined();
  });

  it('leaves Supabase alone when its first client ID is not the Services ID', async () => {
    const fetchImpl = fakeFetch({ clientIds: `online.blindfoldchess.app,${SERVICES_ID}` });

    await expect(rotate(fetchImpl)).rejects.toThrow(/first client ID/);
    expect(patchCall(fetchImpl)).toBeUndefined();
  });

  it('leaves Supabase alone when the Apple provider is off', async () => {
    const fetchImpl = fakeFetch({ enabled: false });

    await expect(rotate(fetchImpl)).rejects.toThrow(RotationError);
    expect(patchCall(fetchImpl)).toBeUndefined();
  });

  it('fails when Supabase refuses the update', async () => {
    await expect(rotate(fakeFetch({ patchStatus: 403 }))).rejects.toThrow(/refused/);
  });
});
