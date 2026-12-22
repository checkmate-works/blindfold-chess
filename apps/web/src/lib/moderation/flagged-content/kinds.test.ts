import { describe, expect, it } from 'vitest';

import { FLAGGED_CONTENT_KINDS, flaggedContentHref } from './kinds';

describe('flaggedContentHref', () => {
  it('opens the queue on its default tab without a kind', () => {
    expect(flaggedContentHref()).toBe('/admin/flagged-content');
  });

  it.each(FLAGGED_CONTENT_KINDS)('opens the %s tab', (kind) => {
    expect(flaggedContentHref(kind)).toBe(`/admin/flagged-content?kind=${kind}`);
  });
});
