import { afterEach, describe, expect, it, vi } from 'vitest';

import { MEMBER_ARTICLES_ALLOWED_USER_IDS_ENV, canWriteMemberArticles } from './access';

const USER_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

function setAllowed(value: string | undefined) {
  vi.stubEnv(MEMBER_ARTICLES_ALLOWED_USER_IDS_ENV, value);
}

describe('canWriteMemberArticles', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('lets nobody write when the variable is unset', () => {
    setAllowed(undefined);
    expect(canWriteMemberArticles(USER_A)).toBe(false);
  });

  it('lets nobody write when the variable is empty or only whitespace and commas', () => {
    setAllowed('');
    expect(canWriteMemberArticles(USER_A)).toBe(false);
    setAllowed('  ,  , ');
    expect(canWriteMemberArticles(USER_A)).toBe(false);
  });

  it('lets a listed user write', () => {
    setAllowed(`${USER_A},${USER_B}`);
    expect(canWriteMemberArticles(USER_A)).toBe(true);
    expect(canWriteMemberArticles(USER_B)).toBe(true);
  });

  it('refuses a user who is not listed, including a prefix of a listed ID', () => {
    setAllowed(USER_A);
    expect(canWriteMemberArticles(USER_B)).toBe(false);
    expect(canWriteMemberArticles(USER_A.slice(0, 8))).toBe(false);
  });

  it('lets every member write when an item is *', () => {
    setAllowed('*');
    expect(canWriteMemberArticles(USER_A)).toBe(true);
    setAllowed(`${USER_A}, *`);
    expect(canWriteMemberArticles(USER_B)).toBe(true);
  });

  it('ignores whitespace around the value and around each ID', () => {
    setAllowed(`  ${USER_A} ,\t${USER_B}  `);
    expect(canWriteMemberArticles(USER_A)).toBe(true);
    expect(canWriteMemberArticles(USER_B)).toBe(true);
  });

  it('reads the variable on every call', () => {
    setAllowed(undefined);
    expect(canWriteMemberArticles(USER_A)).toBe(false);
    setAllowed(USER_A);
    expect(canWriteMemberArticles(USER_A)).toBe(true);
  });
});
