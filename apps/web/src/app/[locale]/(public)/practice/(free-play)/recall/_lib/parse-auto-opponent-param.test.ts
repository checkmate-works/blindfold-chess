import { describe, expect, it } from 'vitest';

import { parseAutoOpponentParam } from './parse-auto-opponent-param';

describe('parseAutoOpponentParam', () => {
  it.each(['true', '1'])('turns auto-opponent on for %j', (value) => {
    expect(parseAutoOpponentParam(value)).toBe(true);
  });

  it.each(['false', '0'])('turns auto-opponent off for %j', (value) => {
    expect(parseAutoOpponentParam(value)).toBe(false);
  });

  it('defaults to off when the param is absent', () => {
    expect(parseAutoOpponentParam(undefined)).toBe(false);
  });

  it.each(['', 'yes', 'TRUE', 'on', ' true'])('ignores the unrecognised value %j', (value) => {
    expect(parseAutoOpponentParam(value)).toBe(false);
  });

  it('ignores a repeated param rather than picking one of its values', () => {
    expect(parseAutoOpponentParam(['true', 'true'])).toBe(false);
  });
});
