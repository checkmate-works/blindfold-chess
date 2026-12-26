import { MOBILE_REPLY_PERMISSIONS } from '@blindfold-chess/features/mobile-api';

/** Who may reply in a post's thread; the app offers the same choice. */
export const VALID_REPLY_PERMISSIONS = MOBILE_REPLY_PERMISSIONS;

/**
 * Topic types supported by `topic_posts.topicType`. The polymorphic
 * discriminator keys discussion threads to their underlying catalog row:
 *   - 'square'          → boards (squares topic)
 *   - 'opening'         → opening master entries
 *   - 'chunk'           → memorization chunks (catalog stays in `chunks`,
 *                         discussion lives here — see `chunks` table TSDoc)
 *   - 'position_memory' → user-generated memory positions (catalog in
 *                         `positions` with `type='memory'`; `topic_key` is
 *                         the `positions.id` UUID)
 *   - 'position_puzzle' → user-generated puzzle positions (catalog in
 *                         `positions` with `type='puzzle'`; `topic_key` is
 *                         the `positions.id` UUID). The puzzle variant is
 *                         the only topic type whose UI exposes the
 *                         spoiler-flag toggle today.
 *
 *   - 'announcement'    → operator announcements (catalog in `announcements`;
 *                         `topic_key` is the slug, one thread for every
 *                         locale — see `ANNOUNCEMENT_COMMENT_TOPIC`)
 *
 * `position_memory` and `position_puzzle` are kept as two distinct values
 * (rather than a single `'position'`) so the `topic_type` column alone
 * remains sufficient to recover the `positions.type` discriminator without
 * a JOIN — keeping URL/route mapping (see `deletePost`) and per-type UI
 * branching (e.g. spoiler toggle) trivially `switch`-able.
 */
export type TopicType =
  | 'square'
  | 'opening'
  | 'chunk'
  | 'position_memory'
  | 'position_puzzle'
  | 'repertoire'
  | 'repertoire_move'
  | 'announcement';

/**
 * The topics under which a member writes posts in their own right: each has
 * a page, and a profile lists them with the posts the member liked. Under
 * every other type a post is a comment on the thing the topic is about.
 */
export const POST_TOPIC_TYPES = ['square', 'opening'] as const satisfies readonly TopicType[];
