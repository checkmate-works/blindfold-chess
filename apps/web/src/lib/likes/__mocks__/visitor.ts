import { createHash } from 'node:crypto';
import { vi } from 'vitest';

/**
 * The visitor-cookie reader, stubbed so a suite need not run inside a Next.js
 * request (the real module calls `cookies()`, which throws outside one).
 *
 * Opt in with a bare `vi.mock('@/lib/likes/visitor')`. By default the browser
 * carries no visitor cookie: the readers answer `null`, so "did I like this"
 * is false for a signed-out viewer exactly as before visitor likes existed.
 * A test about visitors drives the spies through this file's exports
 * (`import { getAnonymousViewerHash as mockGetAnonymousViewerHash } from
 * '@/lib/likes/__mocks__/visitor'`).
 *
 * `ensureVisitorHash` answers {@link MOCK_VISITOR_HASH}; `hashVisitorToken`
 * and the constants are the real ones.
 */
export const VISITOR_COOKIE_NAME = 'bfc_visitor';
export const VISITOR_COOKIE_MAX_AGE_SEC = 365 * 24 * 60 * 60;

export function hashVisitorToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** What the stubbed `ensureVisitorHash` returns: a 64-char hex, like the real hash. */
export const MOCK_VISITOR_HASH = 'a'.repeat(64);

export const readVisitorHash = vi.fn(async (): Promise<string | null> => null);
export const getAnonymousViewerHash = vi.fn(async (): Promise<string | null> => null);
export const ensureVisitorHash = vi.fn(async (): Promise<string> => MOCK_VISITOR_HASH);
