/** The control a validation error belongs to. */
export type PositionFormField = 'fen' | 'title';

/** Translation keys under `practice.positionMemory.create`. */
export type PositionFormErrorKey = 'fenRequired' | 'positionInvalid' | 'titleRequired';

export type PositionFormError = { field: PositionFormField; key: PositionFormErrorKey };

/**
 * Whether the position can go on: the create flow's gate for its first step,
 * which asks for nothing else.
 *
 * Empty and malformed positions are distinguished because the fix differs:
 * one means "place some pieces", the other "that FEN is wrong".
 */
export function validatePositionFen(input: {
  trimmedFen: string;
  isFenValid: boolean;
}): (PositionFormError & { field: 'fen' }) | null {
  if (input.trimmedFen === '') return { field: 'fen', key: 'fenRequired' };
  if (!input.isFenValid) return { field: 'fen', key: 'positionInvalid' };
  return null;
}

/**
 * Submit gate of the edit form, which has the position and the title on one
 * page. Returns the first failing rule as a `{ field, key }` pair — the field
 * is what lets the message be rendered against the control at fault instead
 * of in a strip the author has to scroll back up to find — or null when
 * the form is submittable.
 */
export function validatePositionForm(input: {
  trimmedFen: string;
  isFenValid: boolean;
  title: string;
}): PositionFormError | null {
  const invalidFen = validatePositionFen(input);
  if (invalidFen) return invalidFen;
  if (input.title.trim() === '') return { field: 'title', key: 'titleRequired' };
  return null;
}
