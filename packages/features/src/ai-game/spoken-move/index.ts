/**
 * Spoken moves (音声での指し手入力): reading a speech recognizer's
 * transcript as a move in a position, and a move as it is read aloud.
 * Pure; the recognizer and the voice are the app's
 * (`apps/mobile/src/features/voice-input`).
 */
export type { SpokenMoveMatch } from "./match";
export { matchSpokenMove, spokenAttemptText } from "./match";
export type { SpokenLexicon, SpokenToken } from "./lexicon";
export { SPOKEN_MOVE_VOCABULARY } from "./lexicon";
export { spokenMovePhrases } from "./phrases";
export { normalizeTranscript, tokenizeSpokenMove } from "./tokenize";
export { spokenMoveText } from "./speak";
