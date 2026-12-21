/**
 * The flair rule against the full emoji set, for the server: what
 * `./flair` describes, with `@emoji-mart/data` loaded. Server-only so the
 * set (about 400 KB of JSON) never enters a client bundle; the picker loads
 * its own copy lazily when it opens.
 */
import emojiMartData from '@emoji-mart/data';
import 'server-only';

import { type FlairEmojiData, allowedFlairsOf } from './flair';

let allowed: ReadonlySet<string> | undefined;

/**
 * Whether `flair` is one emoji the picker offers (see `./flair`). Built on
 * first use and kept for the life of the process.
 */
export function isAllowedFlair(flair: string): boolean {
  allowed ??= allowedFlairsOf(emojiMartData as FlairEmojiData);
  return allowed.has(flair);
}
