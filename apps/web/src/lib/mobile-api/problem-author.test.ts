import { describe, expect, it } from 'vitest';

import { type ProblemAuthorRow, toMobileProblemAuthor } from './problem-author';

const VIEWER = 'viewer-id';

function row(overrides: Partial<ProblemAuthorRow> = {}): ProblemAuthorRow {
  return {
    userId: 'author-id',
    username: 'author',
    displayName: 'The Author',
    checkedAvatarUrl: 'https://storage.test/checked.webp?t=1',
    banned: false,
    ...overrides,
  };
}

const NOBODY = { author: null, self: false };

describe('toMobileProblemAuthor', () => {
  it('names another member by id, the two names and the checked avatar only', () => {
    const extra = { ...row(), flair: 'flair text', avatarUrl: 'https://cdn.test/unchecked.webp' };

    expect(toMobileProblemAuthor(extra, VIEWER, [])).toEqual({
      author: {
        userId: 'author-id',
        username: 'author',
        displayName: 'The Author',
        avatarUrl: 'https://storage.test/checked.webp?t=1',
      },
      self: false,
    });
  });

  it('sends no avatar for one that did not pass the check', () => {
    const result = toMobileProblemAuthor(row({ checkedAvatarUrl: null }), VIEWER, []);

    expect(result.author?.avatarUrl).toBeNull();
  });

  it('marks the viewer as the author without sending a player', () => {
    expect(toMobileProblemAuthor(row({ userId: VIEWER }), VIEWER, [])).toEqual({
      author: null,
      self: true,
    });
  });

  it.each([
    ['a deleted account', row({ userId: null, username: null, displayName: null })],
    ['a private profile', row({ username: null, displayName: null, checkedAvatarUrl: null })],
    ['a suspended author', row({ banned: true })],
  ])('names nobody for %s', (_label, authorRow) => {
    expect(toMobileProblemAuthor(authorRow, VIEWER, [])).toEqual(NOBODY);
  });

  it('names nobody when the viewer and the author are in a block relationship', () => {
    expect(toMobileProblemAuthor(row(), VIEWER, ['someone-else', 'author-id'])).toEqual(NOBODY);
  });
});
