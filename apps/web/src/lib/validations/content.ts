import { COMMENT_MAX_LENGTH } from '@blindfold-chess/features/mobile-api';

import { containsObjectionableText } from '@/lib/content/objectionable-text';

export const MAX_CONTENT_LENGTH = COMMENT_MAX_LENGTH;

/**
 * Returned when a body contains a word from the conversation block list.
 * The value is a dotted key so the post forms resolve it straight from the
 * shared `moderation` messages; surfaces outside that scope (shared-game
 * comments) map it to their own key.
 */
export const OBJECTIONABLE_CONTENT_ERROR = 'moderation.inappropriateContent';

export type ContentValidationError =
  'contentRequired' | 'contentTooLong' | typeof OBJECTIONABLE_CONTENT_ERROR;

export type ContentValidationResult = { error: ContentValidationError } | { content: string };

/**
 * The single "body is required, at most `MAX_CONTENT_LENGTH` characters"
 * rule for every user-authored body: topic posts and replies, opening posts,
 * and comments on shared games.
 *
 * The length is measured on the trimmed value, because the trimmed value is
 * what every caller stores. Measuring the raw input instead rejects a body
 * that would have fit — `"a".repeat(1998) + "     "` is 2003 characters as
 * typed and 1998 once trimmed — and did so on some surfaces but not others
 * while each of them carried its own copy of this check.
 *
 * Because every conversation body (posts, replies, shared-game comments,
 * on create and on edit) goes through here, this is also where the block
 * list is applied: a body containing a blocked word is refused with
 * `OBJECTIONABLE_CONTENT_ERROR` before anything is stored. It runs after
 * the length checks so an empty or oversized body keeps its own error.
 */
export function validateContentValue(value: unknown): ContentValidationResult {
  const trimmed = typeof value === 'string' ? value.trim() : '';

  if (trimmed.length === 0) {
    return { error: 'contentRequired' };
  }

  if (trimmed.length > MAX_CONTENT_LENGTH) {
    return { error: 'contentTooLong' };
  }

  if (containsObjectionableText(trimmed)) {
    return { error: OBJECTIONABLE_CONTENT_ERROR };
  }

  return { content: trimmed };
}

/**
 * Validate post/reply content from FormData.
 * Returns the trimmed content string on success, or an error key on failure.
 */
export function validateContent(formData: FormData): ContentValidationResult {
  return validateContentValue(formData.get('content'));
}
