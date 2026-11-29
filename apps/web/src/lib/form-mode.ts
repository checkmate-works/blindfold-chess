/**
 * Whether a form writes a new record or changes an existing one. The chunk
 * form, the puzzle solution form and the admin ad-creative forms share
 * their fields between the two and switch only labels, defaults and the
 * submit action on it.
 */
export type FormMode = 'create' | 'edit';
