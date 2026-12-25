/**
 * Post Attachments for the App (アプリ向け投稿の添付)
 *
 * What of a post's attachments the app is sent: an attached position and an
 * attached game's moves, and for everything else only the fact that there is
 * more on the web.
 *
 * @design Only verified chess data leaves the server
 * The app shows another member's content only where something filters it.
 * No check reads an attachment, so what is sent is limited to values that
 * cannot carry a member's words:
 *
 * - **A position** is sent as its FEN, and only when `validateFen` parses it
 *   as a position here, at read time. The column's CHECK constraint already
 *   limits it to FEN's characters; parsing it again means the app is never
 *   handed a string it would have to trust.
 * - **A game** is sent as its starting position and its main line, rebuilt
 *   from the stored PGN by replaying it (`parsePgnWithFen`): each move comes
 *   out as the SAN the rules engine wrote for a legal move, not as the text
 *   the member pasted. Nothing else of the PGN is read into the answer.
 *
 * Not sent, because each is text a member typed that no check has judged:
 * a position's caption; a game's headers (player names, event, site), its
 * comments and its variations; a game's source URL and attribution. They are
 * left out without a word: the position and the moves are the attachment.
 * Images, videos and embedded games have no check at all and nothing of them
 * can be sent, so for those the answer carries `hasOther: true`, and nothing
 * about what the attachment is.
 *
 * A stored attachment that no longer parses (the rules library changed, a
 * row written before a constraint) is treated as one the app cannot show:
 * `hasOther`, never an error for the whole list.
 */
import { parsePgnWithFen, validateFen } from '@blindfold-chess/features/chess-core';
import type { MobilePostAttachments } from '@blindfold-chess/features/mobile-api';
import { inArray } from 'drizzle-orm';
import 'server-only';

import {
  db,
  postFenAttachments,
  postGameEmbedAttachments,
  postGamePgnAttachments,
  postImageAttachments,
  postVideoAttachments,
} from '@/lib/db';

/** Per post id; a post with no attachment has no entry. */
export type MobilePostAttachmentMap = ReadonlyMap<string, MobilePostAttachments>;

/** Everything one post has attached, as read from the five attachment tables. */
export type StoredPostAttachments = {
  /** The attached position's FEN. */
  fen?: string;
  /** The attached game's stored PGN. */
  pgn?: string;
  /** The post has an image, a video or an embedded game. */
  hasUnsendable: boolean;
};

/** The game of a stored PGN as the app may have it, or `null` when it does not replay. */
function toMobileGame(pgn: string): NonNullable<MobilePostAttachments['game']> | null {
  const parsed = parsePgnWithFen(pgn);
  if (!parsed.ok || parsed.value.moves.length === 0) return null;
  const { moves, startingFen } = parsed.value;
  if (startingFen !== undefined && !validateFen(startingFen)) return null;
  return { startingFen: startingFen ?? null, moves: [...moves] };
}

/**
 * What the app is sent of one post's attachments (the module TSDoc's rules),
 * or `undefined` when the post has none.
 */
export function toMobilePostAttachments(
  stored: StoredPostAttachments
): MobilePostAttachments | undefined {
  let hasOther = stored.hasUnsendable;
  const result: { position?: { fen: string }; game?: MobilePostAttachments['game'] } = {};

  if (stored.fen !== undefined) {
    if (validateFen(stored.fen)) result.position = { fen: stored.fen };
    else hasOther = true;
  }
  if (stored.pgn !== undefined) {
    const game = toMobileGame(stored.pgn);
    if (game) result.game = game;
    else hasOther = true;
  }

  if (!result.position && !result.game && !hasOther) return undefined;
  return { ...result, hasOther };
}

/**
 * What the app is sent of the attachments of the posts `postIds`. The caller
 * has already decided that each post may be shown to the viewer: this reads
 * by id and applies no rule about the post itself.
 */
export async function loadMobilePostAttachments(
  postIds: readonly string[]
): Promise<MobilePostAttachmentMap> {
  if (postIds.length === 0) return new Map();
  const ids = [...postIds];

  const [fenRows, pgnRows, imageRows, videoRows, embedRows] = await Promise.all([
    db
      .select({ postId: postFenAttachments.postId, fen: postFenAttachments.fen })
      .from(postFenAttachments)
      .where(inArray(postFenAttachments.postId, ids)),
    db
      .select({ postId: postGamePgnAttachments.postId, pgn: postGamePgnAttachments.pgn })
      .from(postGamePgnAttachments)
      .where(inArray(postGamePgnAttachments.postId, ids)),
    db
      .selectDistinct({ postId: postImageAttachments.postId })
      .from(postImageAttachments)
      .where(inArray(postImageAttachments.postId, ids)),
    db
      .selectDistinct({ postId: postVideoAttachments.postId })
      .from(postVideoAttachments)
      .where(inArray(postVideoAttachments.postId, ids)),
    db
      .selectDistinct({ postId: postGameEmbedAttachments.postId })
      .from(postGameEmbedAttachments)
      .where(inArray(postGameEmbedAttachments.postId, ids)),
  ]);

  const stored = new Map<string, StoredPostAttachments>();
  const of = (postId: string): StoredPostAttachments => {
    let entry = stored.get(postId);
    if (!entry) {
      entry = { hasUnsendable: false };
      stored.set(postId, entry);
    }
    return entry;
  };
  for (const row of fenRows) of(row.postId).fen = row.fen;
  for (const row of pgnRows) of(row.postId).pgn = row.pgn;
  for (const row of [...imageRows, ...videoRows, ...embedRows]) {
    of(row.postId).hasUnsendable = true;
  }

  const result = new Map<string, MobilePostAttachments>();
  for (const [postId, entry] of stored) {
    const sent = toMobilePostAttachments(entry);
    if (sent) result.set(postId, sent);
  }
  return result;
}
