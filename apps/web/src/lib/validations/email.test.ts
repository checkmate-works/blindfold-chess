import { describe, expect, it } from 'vitest';

import { isValidEmail } from './email';

const DOMAIN = '@example.com';
const addressOfLength = (length: number) => 'a'.repeat(length - DOMAIN.length) + DOMAIN;

describe('isValidEmail', () => {
  it.each(['alice@example.com', 'A.b+tag@mail.example.com'])('accepts %s', (email) => {
    expect(isValidEmail(email)).toBe(true);
  });

  it.each(['', ' ', 'alice', 'alice@example', 'a..b@example.com', ' alice@example.com '])(
    'rejects "%s"',
    (email) => {
      expect(isValidEmail(email)).toBe(false);
    }
  );

  it('accepts 254 characters and rejects 255', () => {
    expect(isValidEmail(addressOfLength(254))).toBe(true);
    expect(isValidEmail(addressOfLength(255))).toBe(false);
  });
});
