import { describe, expect, it } from 'vitest';

import { BIO_MAX_LENGTH, DISPLAY_NAME_MAX_LENGTH } from '@/lib/users/profile-limits';

import { checkDisplayName, readBio, readCountry } from './profile-text-rules';

const neverLame = { isLameName: () => false };

describe('checkDisplayName', () => {
  it('accepts a name exactly at the length limit', () => {
    expect(checkDisplayName('a'.repeat(DISPLAY_NAME_MAX_LENGTH), neverLame)).toBeNull();
  });

  it('rejects a name one character over the limit as display_name_too_long', () => {
    expect(checkDisplayName('a'.repeat(DISPLAY_NAME_MAX_LENGTH + 1), neverLame)).toBe(
      'display_name_too_long'
    );
  });

  it('reports the length before the profanity check, so an over-long lame name is too_long', () => {
    const isLameName = () => true;
    expect(checkDisplayName('a'.repeat(DISPLAY_NAME_MAX_LENGTH + 1), { isLameName })).toBe(
      'display_name_too_long'
    );
  });

  it('rejects a name the injected isLameName flags as display_name_inappropriate', () => {
    const isLameName = (name: string) => name === 'badword';
    expect(checkDisplayName('badword', { isLameName })).toBe('display_name_inappropriate');
  });

  it('falls through to the homoglyph checks once the plain checks pass', () => {
    // Cyrillic "а" in place of the Latin "a" — passes the plain check but
    // imitates a reserved name once folded to its Latin skeleton.
    expect(checkDisplayName('аdmin', neverLame)).toBe('display_name_impersonation');
  });

  it('accepts an ordinary name', () => {
    expect(checkDisplayName('Magnus', neverLame)).toBeNull();
  });
});

describe('readBio', () => {
  it('trims and keeps a bio exactly at the length limit', () => {
    const bio = 'a'.repeat(BIO_MAX_LENGTH);
    expect(readBio(`  ${bio}  `)).toEqual({ ok: true, bio });
  });

  it('rejects a bio one character over the length limit', () => {
    expect(readBio('a'.repeat(BIO_MAX_LENGTH + 1))).toEqual({ ok: false, error: 'too_long' });
  });

  it('rejects a bio holding a term of the conversation block list', () => {
    expect(readBio('Ask me anything, slut')).toEqual({ ok: false, error: 'inappropriate' });
  });

  it('lets an ordinary bio through, words that merely contain a blocked one included', () => {
    expect(readBio('Club player from Scunthorpe.')).toEqual({
      ok: true,
      bio: 'Club player from Scunthorpe.',
    });
  });

  it('measures the limit after trimming, so surrounding whitespace does not count', () => {
    const bio = 'a'.repeat(BIO_MAX_LENGTH);
    expect(readBio(`\n${bio}\n`)).toEqual({ ok: true, bio });
  });

  it.each([[''], ['   '], [undefined], [null]])('stores %j as null', (raw) => {
    expect(readBio(raw)).toEqual({ ok: true, bio: null });
  });
});

describe('readCountry', () => {
  it('accepts a real ISO 3166-1 alpha-2 code', () => {
    expect(readCountry('JP')).toEqual({ ok: true, country: 'JP' });
  });

  it('uppercases a lowercase real code before checking it', () => {
    expect(readCountry(' jp ')).toEqual({ ok: true, country: 'JP' });
  });

  it('rejects a two-letter code that is not an assigned country, such as ZZ', () => {
    expect(readCountry('ZZ')).toEqual({ ok: false });
  });

  it('rejects a code that is not two letters', () => {
    expect(readCountry('USA')).toEqual({ ok: false });
  });

  it.each([[''], ['   '], [undefined], [null]])('stores %j as null', (raw) => {
    expect(readCountry(raw)).toEqual({ ok: true, country: null });
  });
});
