import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from '@/config';
import { describe, expect, it } from 'vitest';

import { localeFromPathname, supportedLocaleFromPathname } from './locale-from-pathname';

describe('localeFromPathname', () => {
  it.each([...SUPPORTED_LOCALES])('reads %s off the first segment', (locale) => {
    expect(localeFromPathname(`/${locale}/practice/legal-moves`)).toBe(locale);
    expect(localeFromPathname(`/${locale}`)).toBe(locale);
  });

  it('accepts a mis-cased pt-BR segment and returns the canonical form', () => {
    expect(localeFromPathname('/pt-br/practice')).toBe('pt-BR');
    expect(localeFromPathname('/PT-BR/practice')).toBe('pt-BR');
  });

  it.each([
    // No locale prefix at all — what the boundary sees on a route outside the
    // `[locale]` tree, and during SSR, where the pathname is empty.
    ['', 'empty pathname (SSR)'],
    ['/', 'the landing page'],
    ['/admin/users', 'a non-localized route tree'],
    // A segment that merely starts with a locale. `startsWith('/ja')` used to
    // hand this one Japanese copy.
    ['/japanese-openings', 'a segment beginning with a locale'],
    // `pt` is a language tag we negotiate from `Accept-Language`, but never a
    // route segment we serve.
    ['/pt/practice', 'a primary subtag that is not a route'],
    ['/fr/practice', 'an unsupported locale'],
  ])('falls back to the default locale for %s (%s)', (pathname) => {
    expect(localeFromPathname(pathname)).toBe(DEFAULT_LOCALE);
  });
});

describe('supportedLocaleFromPathname', () => {
  it('returns undefined instead of the default when the segment is no locale', () => {
    expect(supportedLocaleFromPathname('/ja/practice')).toBe('ja');
    expect(supportedLocaleFromPathname('/fr/practice')).toBeUndefined();
    expect(supportedLocaleFromPathname('')).toBeUndefined();
  });
});
