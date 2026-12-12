import { vi } from 'vitest';

/**
 * Terms acceptance, defaulting to "the member has accepted the current
 * terms" — the state almost every write-path test wants.
 *
 * Opt in with a bare `vi.mock('@/lib/legal/terms-acceptance')`; drive the
 * refusal from a test with
 * `vi.mocked(requireCurrentTermsAcceptance).mockResolvedValue({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR })`.
 *
 * `requireCurrentTermsAcceptance` is mocked independently of
 * `hasAcceptedCurrentTerms`: replacing the module wholesale removes the real
 * composition, so driving the predicate alone would leave the gate the write
 * paths call still answering "allowed".
 */
export const hasAcceptedCurrentTerms = vi.fn(async (_userId: string) => true);
export const recordTermsAcceptance = vi.fn(
  async (..._args: unknown[]): Promise<'recorded' | 'versionMismatch'> => 'recorded'
);
export const recordDeemedTermsAcceptance = vi.fn(async (..._args: unknown[]) => undefined);
export const requireCurrentTermsAcceptance = vi.fn(
  async (_userId: string): Promise<{ error: 'moderation.termsAcceptanceRequired' } | null> => null
);
