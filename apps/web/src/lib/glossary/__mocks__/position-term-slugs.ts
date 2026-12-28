import { vi } from 'vitest';

/** A problem no glossary term lists, for tests that are not about the glossary. */
export const listTermSlugsOfPosition = vi.fn(async (): Promise<string[]> => []);
