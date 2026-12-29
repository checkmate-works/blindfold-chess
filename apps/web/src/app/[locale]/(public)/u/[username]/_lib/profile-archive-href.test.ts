import { describe, expect, it } from 'vitest';

import { profileArchiveHref, profileProblemsHref } from './profile-archive-href';

describe('profileArchiveHref', () => {
  it.each([
    ['topics', '/u/alice/posts'],
    ['problems', '/u/alice/problems/puzzles'],
    ['games', '/u/alice/games'],
    ['articles', '/u/alice/articles'],
  ] as const)('opens the %s archive', (archive, href) => {
    expect(profileArchiveHref('alice', archive)).toBe(href);
  });
});

describe('profileProblemsHref', () => {
  it.each([
    ['puzzle', '/u/alice/problems/puzzles'],
    ['memory', '/u/alice/problems/position-memory'],
  ] as const)("opens the member's %s list", (kind, href) => {
    expect(profileProblemsHref('alice', kind)).toBe(href);
  });
});
