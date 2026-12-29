import type { TextCheckCategory } from '@/lib/content/text-check';
import type { FlaggedContentKind } from '@/lib/moderation/flagged-content/kinds';

/** Tab names, in the plural of what each tab lists. */
export const KIND_LABELS: Record<FlaggedContentKind, string> = {
  avatar: 'Avatars',
  bio: 'Bios',
  post: 'Posts',
  game: 'Games',
  game_comment: 'Game comments',
  chunk: 'Chunks',
  chunk_edit_request: 'Chunk edit requests',
  problem: 'Problems',
  problem_revision: 'Problem edit history',
  position_edit_request: 'Problem edit requests',
  article: 'Member articles',
};

const TEXT_CATEGORY_LABELS: Record<TextCheckCategory, string> = {
  HATE: 'Hate',
  INSULTS: 'Insults',
  SEXUAL: 'Sexual',
  VIOLENCE: 'Violence',
  MISCONDUCT: 'Misconduct',
};

/**
 * One stored reason as shown. An avatar's labels are the image service's own
 * readable names and are shown as they are, and so is a text category this
 * deployment does not know.
 */
export function flaggedReasonLabel(kind: FlaggedContentKind, reason: string): string {
  if (kind === 'avatar' || !Object.hasOwn(TEXT_CATEGORY_LABELS, reason)) return reason;
  return TEXT_CATEGORY_LABELS[reason as TextCheckCategory];
}

const LONG_TEXT_CHARACTERS = 300;
const LONG_TEXT_LINES = 6;

/** Whether a text would make its table row too tall and is folded at first. */
export function isLongText(text: string): boolean {
  return text.length > LONG_TEXT_CHARACTERS || text.split('\n').length > LONG_TEXT_LINES;
}
