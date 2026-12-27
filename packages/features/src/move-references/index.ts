// Pure barrel — PGN-style move references ("8. Bd3 Bb7 9. O-O") found in text a
// member wrote, shared by web and mobile. No React, no DOM.
export type {
  CommentMoveReference,
  CommentTextSegment,
} from "./comment-move-references";
export { parseCommentMoveReferences } from "./comment-move-references";
export type { CandidateToken, LabelContext } from "./tokenizer";
export { collectCandidates } from "./tokenizer";
