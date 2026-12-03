import { PRACTICE_ICON_NAMES } from '@blindfold-chess/icons/data';
import { describe, expect, it } from 'vitest';

import { PRACTICE_MENU_TYPES } from '@/lib/practice/registry';

describe('practice module icons', () => {
  // The icons package lists its names itself so that it does not depend on
  // the features package; this is what keeps the two lists the same.
  it('has one icon for every registered practice module, and no others', () => {
    expect([...PRACTICE_ICON_NAMES].sort()).toEqual([...PRACTICE_MENU_TYPES].sort());
  });
});
