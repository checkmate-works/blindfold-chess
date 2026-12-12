import { describe, expect, it } from 'vitest';

import { toSupporterBadge } from './supporter-badge';

describe('toSupporterBadge', () => {
  it('reads a known shape and colour as a badge', () => {
    expect(toSupporterBadge({ supporterBadgeShape: 'gem', supporterBadgeColor: 'purple' })).toEqual(
      { shape: 'gem', color: 'purple' }
    );
  });

  it.each([
    ['no badge', null, null],
    ['a shape no longer offered', 'dragon', 'gold'],
    ['a colour no longer offered', 'heart', 'teal'],
    ['half a pair', 'heart', null],
  ])('reads %s as no badge', (_label, shape, color) => {
    expect(toSupporterBadge({ supporterBadgeShape: shape, supporterBadgeColor: color })).toBeNull();
  });
});
