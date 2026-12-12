import { describe, expect, it } from 'vitest';

import { formDataOf } from '@/lib/__test-support__/form-data';
import { MAX_CONTENT_LENGTH, OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';

import { parseRating, validateOpeningPostContent } from './opening-post-input';

describe('parseRating', () => {
  it('returns the integer for a value in 1-5', () => {
    expect(parseRating('1')).toBe(1);
    expect(parseRating('5')).toBe(5);
  });

  it('returns null for a missing, non-numeric, or out-of-range value', () => {
    expect(parseRating(null)).toBeNull();
    expect(parseRating('')).toBeNull();
    expect(parseRating('abc')).toBeNull();
    expect(parseRating('0')).toBeNull();
    expect(parseRating('6')).toBeNull();
    expect(parseRating('2.5')).toBeNull();
  });
});

describe('validateOpeningPostContent', () => {
  it('returns the trimmed content', () => {
    expect(validateOpeningPostContent(formDataOf({ content: '  hello  ' }), 'attachment')).toEqual({
      content: 'hello',
    });
  });

  it('returns contentOrRatingRequired when there is no content, rating, or attachment', () => {
    expect(validateOpeningPostContent(formDataOf({ content: '   ' }), 'attachment')).toEqual({
      error: 'contentOrRatingRequired',
    });
  });

  it('accepts an empty content when a rating is provided', () => {
    expect(
      validateOpeningPostContent(formDataOf({ content: '', preferenceRating: '3' }), 'attachment')
    ).toEqual({ content: '' });
  });

  it('accepts an empty content when the attachment field is provided', () => {
    expect(
      validateOpeningPostContent(
        formDataOf({ attachmentFen: '8/8/8/8/8/8/8/8 w - - 0 1' }),
        'attachmentFen'
      )
    ).toEqual({ content: '' });
  });

  it('accepts content at exactly MAX_CONTENT_LENGTH', () => {
    const body = 'a'.repeat(MAX_CONTENT_LENGTH);
    expect(validateOpeningPostContent(formDataOf({ content: body }), 'attachment')).toEqual({
      content: body,
    });
  });

  // Same rule as every other body surface: the limit is measured after
  // trimming, because the trimmed value is what gets stored.
  it('accepts 1998 characters followed by five spaces', () => {
    const body = 'a'.repeat(1998);
    expect(
      validateOpeningPostContent(formDataOf({ content: `${body}     ` }), 'attachment')
    ).toEqual({ content: body });
  });

  it('returns contentTooLong when the trimmed content exceeds MAX_CONTENT_LENGTH', () => {
    expect(
      validateOpeningPostContent(
        formDataOf({ content: 'a'.repeat(MAX_CONTENT_LENGTH + 1) }),
        'attachment'
      )
    ).toEqual({ error: 'contentTooLong' });
  });

  it('returns contentTooLong even when a rating is also provided', () => {
    expect(
      validateOpeningPostContent(
        formDataOf({ content: 'a'.repeat(MAX_CONTENT_LENGTH + 1), preferenceRating: '3' }),
        'attachment'
      )
    ).toEqual({ error: 'contentTooLong' });
  });

  // A rating or an attachment only stands in for an empty body; it must not
  // turn a refused body into an accepted empty one.
  it('refuses a body with a blocked word even when a rating is provided', () => {
    expect(
      validateOpeningPostContent(
        formDataOf({ content: 'what a retard', preferenceRating: '3' }),
        'attachment'
      )
    ).toEqual({ error: OBJECTIONABLE_CONTENT_ERROR });
  });

  it('refuses a body with a blocked word even when an attachment is provided', () => {
    expect(
      validateOpeningPostContent(
        formDataOf({ content: 'what a retard', attachmentFen: '8/8/8/8/8/8/8/8 w - - 0 1' }),
        'attachmentFen'
      )
    ).toEqual({ error: OBJECTIONABLE_CONTENT_ERROR });
  });
});
