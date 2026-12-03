/**
 * Whether a form writes a new record or changes an existing one. The chunk
 * form and the puzzle solution form share
 * their fields between the two and switch only labels, defaults and the
 * submit action on it.
 */
export type FormMode = 'create' | 'edit';
