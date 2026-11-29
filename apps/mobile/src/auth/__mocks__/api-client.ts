import { vi } from "vitest";

/**
 * The API client with the network call stubbed. Opt in with a bare
 * `vi.mock("../../auth/api-client")`.
 *
 * The feature API modules' tests only want to script what `callMobileApi`
 * resolves to (`vi.mocked(callMobileApi).mockResolvedValueOnce(...)`); the
 * real module would reach for Supabase and the backend config. Tests that
 * also need `errorCodeOf` (likes, the challenge finish) keep their own
 * factory, because what it should read out of a body is per test.
 */
export const callMobileApi = vi.fn();
