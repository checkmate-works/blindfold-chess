import { vi } from 'vitest';

const actual = await vi.importActual<typeof import('../auth')>('../auth');

/**
 * The mobile API's bearer-token guard, stubbed so a test decides who is
 * signed in.
 *
 * Opt in with a bare `vi.mock('@/lib/mobile-api/auth')` and drive the spy
 * through this file's export (`import { authorizeMobileRequest } from
 * '@/lib/mobile-api/__mocks__/auth'`, or `vi.mocked` on the real import).
 * Twelve route suites each wrote the same factory forwarding to a local spy.
 *
 * `authorizeMobileRequest` has no default: what "signed in" means is the
 * subject of every test that mocks it, so each one sets it.
 * `readBearerToken` is the real parser, so a route that reads the token
 * before (or instead of) authorising sees the header the test sent.
 */
export const authorizeMobileRequest = vi.fn();
export const readBearerToken = actual.readBearerToken;
