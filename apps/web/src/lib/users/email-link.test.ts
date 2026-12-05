import { describe, expect, it } from 'vitest';

import {
  type ParkedEmailLink,
  emailLinkHref,
  parseEmailLink,
  readEmailLink,
  serializeEmailLink,
} from './email-link';

function query(search: string): URLSearchParams {
  return new URLSearchParams(search);
}

describe('readEmailLink', () => {
  it.each(['signup', 'recovery', 'email_change'])('reads a token_hash link of type %s', (type) => {
    expect(readEmailLink(query(`token_hash=abc&type=${type}`))).toEqual({
      type,
      next: null,
      tokenHash: 'abc',
    });
  });

  it('keeps the next of a sign-up confirmation', () => {
    expect(readEmailLink(query('token_hash=abc&type=signup&next=/en/games/play'))).toEqual({
      type: 'signup',
      next: '/en/games/play',
      tokenHash: 'abc',
    });
  });

  it('reads the PKCE return of a recovery email', () => {
    expect(readEmailLink(query('code=xyz&type=recovery'))).toEqual({
      type: 'recovery',
      next: null,
      code: 'xyz',
    });
  });

  it.each([
    ['an OAuth sign-in', 'code=xyz'],
    ['an OAuth sign-in with another type', 'code=xyz&type=signup'],
    ['an identity-link return', 'code=xyz&link=google'],
    ['an unknown type', 'token_hash=abc&type=magiclink'],
    ['a type without a credential', 'type=recovery'],
  ])('ignores %s', (_case, search) => {
    expect(readEmailLink(query(search))).toBeNull();
  });
});

describe('parseEmailLink', () => {
  it.each<ParkedEmailLink>([
    { type: 'signup', next: '/en/games/play', tokenHash: 'abc' },
    { type: 'email_change', next: null, tokenHash: 'abc' },
    { type: 'recovery', next: null, code: 'xyz' },
  ])('reads back what was parked: %o', (link) => {
    expect(parseEmailLink(serializeEmailLink(link))).toEqual(link);
  });

  it.each([
    ['no cookie', undefined],
    ['an empty value', ''],
    ['something that is not JSON', 'not json'],
    ['JSON that is not an object', '"abc"'],
    ['an unknown type', '{"type":"magiclink","tokenHash":"abc"}'],
    ['no credential', '{"type":"recovery"}'],
    ['an empty token', '{"type":"recovery","tokenHash":""}'],
    ['a code for a link that never returns one', '{"type":"signup","code":"xyz"}'],
  ])('refuses %s', (_case, value) => {
    expect(parseEmailLink(value)).toBeNull();
  });
});

describe('emailLinkHref', () => {
  it('builds the landing page URL for the locale and type', () => {
    expect(emailLinkHref('ja', 'recovery')).toBe('/ja/email-link?type=recovery');
  });

  it('selects the invalid state when asked', () => {
    expect(emailLinkHref('en', 'signup', { invalid: true })).toBe(
      '/en/email-link?type=signup&error=invalid'
    );
  });
});
