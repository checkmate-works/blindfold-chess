import { describe, expect, it } from 'vitest';

import { flaggedReasonLabel, isLongText } from './display';

describe('flaggedReasonLabel', () => {
  it('names a text check category in words', () => {
    expect(flaggedReasonLabel('post', 'INSULTS')).toBe('Insults');
  });

  it("shows an avatar's label as the image service named it", () => {
    expect(flaggedReasonLabel('avatar', 'Explicit Nudity')).toBe('Explicit Nudity');
  });

  it('shows a category it does not know as stored', () => {
    expect(flaggedReasonLabel('bio', 'NEW_CATEGORY')).toBe('NEW_CATEGORY');
    expect(flaggedReasonLabel('bio', 'toString')).toBe('toString');
  });
});

describe('isLongText', () => {
  it('folds a text with many characters or many lines, and no other', () => {
    expect(isLongText('a short post\non two lines')).toBe(false);
    expect(isLongText('x'.repeat(301))).toBe(true);
    expect(isLongText('x\n'.repeat(10))).toBe(true);
  });
});
