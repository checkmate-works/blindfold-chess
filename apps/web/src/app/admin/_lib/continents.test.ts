import { COUNTRY_CODES } from '@blindfold-chess/types';
import { describe, expect, it } from 'vitest';

import { CONTINENTS, continentOf } from './continents';

describe('continentOf', () => {
  it('places every country, and leaves no continent empty', () => {
    const used = new Set(COUNTRY_CODES.map(continentOf));
    expect([...used].sort()).toEqual([...CONTINENTS].sort());
  });

  it('follows UN M49 for countries on two continents', () => {
    expect(continentOf('RU')).toBe('europe');
    expect(continentOf('TR')).toBe('asia');
    expect(continentOf('EG')).toBe('africa');
    expect(continentOf('PA')).toBe('northAmerica');
  });

  it('places island states in the Pacific in Oceania', () => {
    for (const code of ['FJ', 'WS', 'TO', 'KI', 'TV'] as const) {
      expect(continentOf(code)).toBe('oceania');
    }
  });
});
